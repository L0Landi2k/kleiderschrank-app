import { t } from '@/i18n';
import { loadMlAssets } from './mlAssets';

/**
 * Steuerung des Freisteller-Workers. Der Worker (WebView bzw. iframe) wird von
 * <BackgroundRemoverHost/> bereitgestellt und meldet sich hier an.
 */

export interface CutoutResult {
  /** Transparentes PNG als Data-URI, eng auf das Kleidungsstück beschnitten. */
  png: string;
  width: number;
  height: number;
  /** Dominante Farben des freigestellten Teils. */
  colors: { hex: string; share: number }[];
  /** Flächenanteil des Teils im Ausgangsbild (0..1). */
  coverage: number;
}

export interface CutoutOptions {
  /** Normierter Rahmen [x0, y0, x1, y1], auf den vorab zugeschnitten wird. */
  bbox?: [number, number, number, number];
  timeoutMs?: number;
}

type Send = (message: string) => void;

const CHUNK = 512 * 1024; // Base64-Zeichen; durch 4 teilbar
let send: Send | null = null;
let ready = false;
let readyWaiters: (() => void)[] = [];
let assetsPromise: Promise<void> | null = null;
let assetsOk: (() => void) | null = null;
let jobCounter = 0;
const jobs = new Map<string, { resolve: (r: CutoutResult) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
const fitJobs = new Map<string, { resolve: (r: FitResult) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();

/** Laufende Bild-Aufträge für die Studio-Bühne (Freistellen, Zusammenlegen). */
const imageJobs = new Map<string, { resolve: (r: ImageResult) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
/** Basisbild, das der Worker gerade im Speicher hat (nach einem Neustart keins). */
let stageKey: string | null = null;

export interface ImageResult {
  /** Transparentes PNG (Data-URI) in voller Bildgröße. */
  png: string;
  /** Lage der Person, normiert (nur beim Freistellen). */
  box?: [number, number, number, number];
  reliable: boolean;
}

export interface FitResult {
  /** Transparentes PNG (Data-URI), eng beschnitten. */
  png: string;
  /** Lage im Basisbild, normiert [x0, y0, x1, y1]. */
  box: [number, number, number, number];
  /** Hosen/Röcke: Oberkante des Bunds, normiert. */
  waist?: number;
  /** Hosen/Röcke: Breite des Bunds, normiert [x0, x1]. */
  waistSpan?: [number, number];
  /** Jacken/Sakkos: Saum neben dem Umriss (siehe `outerwearHalo`). */
  halo?: { png: string; box: [number, number, number, number] };
  /** Anteil des Teils an der Körperfläche. */
  coverage: number;
  /** false: Maske passt nicht zum Bild, Ebene besser nicht zeigen. */
  reliable: boolean;
}

/** Vom Host aufgerufen, sobald der Worker gemountet ist (oder null beim Unmount). */
export function attachWorker(sender: Send | null): void {
  send = sender;
  ready = false;
  assetsPromise = null;
  stageKey = null;
  if (!sender) {
    for (const job of [...jobs.values(), ...fitJobs.values(), ...imageJobs.values()]) {
      clearTimeout(job.timer);
      job.reject(new Error(t('Freisteller wurde beendet')));
    }
    jobs.clear();
    fitJobs.clear();
    imageJobs.clear();
  }
}

/** Vom Host für jede Nachricht des Workers aufgerufen. */
export function handleWorkerMessage(raw: string): void {
  let msg: any;
  try {
    msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return;
  }
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'ready':
      ready = true;
      if (!msg.hasAssets) assetsPromise = null;
      stageKey = null;
      readyWaiters.forEach((w) => w());
      readyWaiters = [];
      break;
    case 'assets-ok':
      assetsOk?.();
      break;
    case 'result': {
      const job = jobs.get(msg.id);
      if (!job) return;
      jobs.delete(msg.id);
      clearTimeout(job.timer);
      job.resolve({ png: msg.png, width: msg.width, height: msg.height, colors: msg.colors ?? [], coverage: msg.coverage ?? 0 });
      break;
    }
    case 'fit-result': {
      const job = fitJobs.get(msg.id);
      if (!job) return;
      fitJobs.delete(msg.id);
      clearTimeout(job.timer);
      job.resolve({ png: msg.png, box: msg.box, waist: typeof msg.waist === 'number' ? msg.waist : undefined, waistSpan: Array.isArray(msg.waistSpan) ? msg.waistSpan : undefined, halo: msg.halo && typeof msg.halo.png === 'string' ? msg.halo : undefined, coverage: msg.coverage ?? 0, reliable: msg.reliable !== false });
      break;
    }
    case 'image-result': {
      const job = imageJobs.get(msg.id);
      if (!job) return;
      imageJobs.delete(msg.id);
      clearTimeout(job.timer);
      job.resolve({ png: msg.png, box: Array.isArray(msg.box) ? msg.box : undefined, reliable: msg.reliable !== false });
      break;
    }
    case 'error': {
      const job = jobs.get(msg.id) ?? fitJobs.get(msg.id) ?? imageJobs.get(msg.id);
      if (!job) return;
      jobs.delete(msg.id);
      fitJobs.delete(msg.id);
      imageJobs.delete(msg.id);
      clearTimeout(job.timer);
      job.reject(new Error(msg.message || t('Freistellen fehlgeschlagen')));
      break;
    }
    case 'log':
      if (__DEV__) console.log('[bgworker]', msg.message);
      break;
  }
}

function waitReady(timeoutMs: number): Promise<void> {
  if (ready && send) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(t('Freisteller ist nicht bereit'))), timeoutMs);
    readyWaiters.push(() => {
      clearTimeout(timer);
      resolve();
    });
    send?.(JSON.stringify({ type: 'ping' }));
  });
}

async function ensureAssets(): Promise<void> {
  await waitReady(15000);
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const assets = await loadMlAssets();
      const done = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(t('ML-Daten konnten nicht übertragen werden'))), 60000);
        assetsOk = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      for (const [name, b64] of [['wasm', assets.wasm], ['model', assets.model]] as const) {
        const total = Math.ceil(b64.length / CHUNK);
        for (let i = 0; i < total; i++) {
          send?.(JSON.stringify({ type: 'asset', name, index: i, total, chunk: b64.slice(i * CHUNK, (i + 1) * CHUNK) }));
          // Dem UI-Thread zwischen den Paketen Luft lassen.
          if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
        }
      }
      await done;
    })();
    assetsPromise.catch(() => {
      assetsPromise = null;
    });
  }
  return assetsPromise;
}

/** Lädt Modell und Laufzeit vorab, damit das erste Foto schneller fertig ist. */
export function prewarmRemover(): void {
  ensureAssets().catch(() => undefined);
}

/** Stellt das Kleidungsstück im Bild (Data-URI) frei. */
export async function removeBackground(imageDataUri: string, options: CutoutOptions = {}): Promise<CutoutResult> {
  await ensureAssets();
  const id = `job${++jobCounter}_${Date.now()}`;
  return new Promise<CutoutResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      jobs.delete(id);
      reject(new Error(t('Freistellen hat zu lange gedauert')));
    }, options.timeoutMs ?? 90000);
    jobs.set(id, { resolve, reject, timer });
    send?.(JSON.stringify({ type: 'process', id, image: imageDataUri, bbox: options.bbox }));
  });
}

/**
 * Angepasstes Teil freistellen (alle Bilder als Data-URIs): Form aus dem Maskenbild,
 * Farben aus dem angezogenen Bild. Ohne Maskenbild: was sich gegenüber dem Basisbild
 * verändert hat. Braucht kein ML-Modell.
 */
export async function extractFit(base: string, dressed: string, category: string, matte?: string, timeoutMs = 60000): Promise<FitResult> {
  await waitReady(15000);
  const id = `fit${++jobCounter}_${Date.now()}`;
  return new Promise<FitResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      fitJobs.delete(id);
      reject(new Error(t('Anpassen hat zu lange gedauert')));
    }, timeoutMs);
    fitJobs.set(id, { resolve, reject, timer });
    send?.(JSON.stringify({ type: 'fit', id, base, dressed, matte, category }));
  });
}

async function imageJob(message: Record<string, unknown>, timeoutMs: number): Promise<ImageResult> {
  const id = `img${++jobCounter}_${Date.now()}`;
  return new Promise<ImageResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      imageJobs.delete(id);
      reject(new Error(t('Freistellen hat zu lange gedauert')));
    }, timeoutMs);
    imageJobs.set(id, { resolve, reject, timer });
    send?.(JSON.stringify({ ...message, id }));
  });
}

/**
 * Person vom schlichten Studiohintergrund lösen. `frame` (Anprobe-Foto) = Seitenverhältnis und Körperrahmen des Modells:
 * Das Ergebnis steht dann unverzerrt an derselben Stelle wie das Modell.
 */
export async function cutPerson(image: string, frame?: { aspect: number; box: readonly number[] }, timeoutMs = 40000): Promise<ImageResult> {
  await (frame ? ensureAssets() : waitReady(15000));
  return imageJob({ type: 'cut', image, frame }, timeoutMs);
}

export interface ComposeLayer {
  png: string;
  box: readonly number[];
  halo?: { png: string; box: readonly number[] };
  /** Reingestecktes Oberteil: endet an `line`, außer außerhalb von `span` (normiert). */
  clip?: { line: number; span: readonly [number, number] };
}

/** Ebenen (unten nach oben) vor durchsichtigem Grund zusammenlegen. `load` liefert Basisbild und Modell, wenn der Worker sie noch nicht hat. */
export function composeOutfit(key: string, load: () => Promise<{ base: string; model: string }>, layers: ComposeLayer[], timeoutMs = 25000): Promise<ImageResult> {
  // Nacheinander: Der Worker hält immer nur ein Basisbild.
  const job = composeQueue.then(() => composeNow(key, load, layers, timeoutMs));
  composeQueue = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

let composeQueue: Promise<void> = Promise.resolve();

async function composeNow(key: string, load: () => Promise<{ base: string; model: string }>, layers: ComposeLayer[], timeoutMs: number): Promise<ImageResult> {
  await waitReady(15000);
  const images = stageKey === key ? undefined : await load();
  // Der Worker behält das Basisbild; schlägt der Auftrag fehl, wird es beim nächsten Mal wieder mitgeschickt.
  stageKey = key;
  try {
    return await imageJob({ type: 'compose', key, ...images, layers }, timeoutMs);
  } catch (e) {
    stageKey = null;
    throw e;
  }
}

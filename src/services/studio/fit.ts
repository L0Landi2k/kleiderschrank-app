import { Asset } from 'expo-asset';
import { create } from 'zustand';

import type { Garment, Profile } from '@/domain/types';
import { extractFit } from '@/services/background/remover';
import { deleteImage, readImageBase64, saveImage } from '@/services/storage/images';
import { useWardrobe } from '@/store/wardrobe';

import { getStudioProvider, isStudioAvailable } from './index';
import { shrinkForUpload } from './shrink';
import { garmentLabel } from './tryOn';
import { describeStudioError, StudioError } from './types';

/**
 * Teile ans Studio-Modell anpassen („normierte Ebenen“).
 *
 * Jedes Teil wird einmal per Bild-KI dem Studio-Modell angezogen (frontal,
 * körpergerecht, Schuhe von vorn am Fuß) und dann in der App freigestellt.
 * Weil die KI das Bild sonst unverändert lässt, liegen alle Teile deckungsgleich
 * auf dem Basisbild: Kombinieren im Studio ist danach sofort, offline und kostenlos.
 * Wechselt das Basisbild (eigenes Modell), werden die Teile neu angepasst.
 */

/**
 * Version des Verfahrens. Erhöhen, wenn Prompt/Freisteller deutlich besser werden.
 * 1 = erste Fassung, 2 = Schatten unter offenen Teilen, 3 = Maskenbild der KI (auch hautfarbene Teile sauber).
 * Ebenen mit gespeicherten KI-Bildern (`source`, `matte`) werden dann ohne neue Anprobe neu freigestellt.
 */
export const FIT_VERSION = 3;

/** Upload-Größe der Teile (das Modell rechnet ohnehin mit fester Auflösung). */
const ITEM_SIDE = 768;
/** Upload-Größe des persönlichen Modells. */
const BASE_SIDE = 1376;

/** Eingebaute Studio-Modelle (einmal erzeugt, liegen in der App). */
const DEFAULT_BASES = {
  women: { key: 'model-women-v1', module: require('../../../assets/studio/model-women.jpg') as number, aspect: 768 / 1376 },
  men: { key: 'model-men-v1', module: require('../../../assets/studio/model-men.jpg') as number, aspect: 768 / 1376 },
} as const;

export interface StudioBase {
  /** Schlüssel, an dem die angepassten Ebenen hängen. */
  key: string;
  /** Bildquelle für die Anzeige (expo-image). */
  source: number | { uri: string };
  /** Breite/Höhe. */
  aspect: number;
  /** Lädt das Bild für Upload und Freisteller. */
  load: () => Promise<{ base64: string; mime: string }>;
}

/** Basisbild: das persönliche Modell, sonst das eingebaute Modell. */
export function studioBase(profile: Profile = useWardrobe.getState().profile): StudioBase {
  if (profile.avatarUri) {
    const uri = profile.avatarUri;
    return { key: uri, source: { uri }, aspect: 3 / 4, load: () => shrinkForUpload(uri, BASE_SIDE) };
  }
  // Herren-Schrank: Herren-Modell; Damen und „Individuell“: Damen-Modell.
  const base = profile.wardrobeType === 'men' ? DEFAULT_BASES.men : DEFAULT_BASES.women;
  return {
    key: base.key,
    source: base.module,
    aspect: base.aspect,
    load: async () => {
      const asset = await Asset.fromModule(base.module).downloadAsync();
      return { base64: await readImageBase64(asset.localUri ?? asset.uri), mime: 'image/jpeg' };
    },
  };
}

/** Hat das Teil eine aktuelle Ebene für dieses Basisbild? */
export function hasFit(g: Garment, baseKey: string): boolean {
  return !!g.fitted && g.fitted.base === baseKey && g.fitted.version >= FIT_VERSION;
}

const baseCache = new Map<string, { base64: string; mime: string }>();

async function loadBase(base: StudioBase): Promise<{ base64: string; mime: string }> {
  const cached = baseCache.get(base.key);
  if (cached) return cached;
  const loaded = await base.load();
  baseCache.clear();
  baseCache.set(base.key, loaded);
  return loaded;
}

/** Data-URI einer gespeicherten Bilddatei. */
async function fileDataUri(uri: string): Promise<string> {
  return `data:${/\.png$|^data:image\/png/i.test(uri) ? 'image/png' : 'image/jpeg'};base64,${await readImageBase64(uri)}`;
}

function splitDataUri(dataUri: string): { base64: string; mime: string } {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUri);
  return m ? { mime: m[1], base64: m[2] } : { mime: 'image/png', base64: dataUri };
}

/**
 * Ein Teil anpassen und am Teil speichern.
 * 1. Bild-KI zieht dem Modell das Teil an (oder das gespeicherte Ergebnis wird wiederverwendet).
 * 2. Bild-KI färbt darin alles außer dem Teil grün (Maskenbild).
 * 3. Der Worker stellt das Teil frei und prüft, ob die Maske plausibel ist. Wenn nicht,
 *    wird die Maske einmal neu erzeugt; danach lieber keine Ebene als eine kaputte.
 */
export async function createFit(g: Garment): Promise<void> {
  const base = studioBase();
  const baseImage = await loadBase(base);
  const baseUri = `data:${baseImage.mime};base64,${baseImage.base64}`;
  const label = garmentLabel(g).replace(/^[^:]+: /, '');
  const provider = getStudioProvider();
  // Älteres Freistellen am selben Basisbild: gespeicherte KI-Bilder wiederverwenden (kostenlos).
  const same = g.fitted?.base === base.key;
  let source = same ? g.fitted?.source : undefined;
  let matteUri = same && source ? g.fitted?.matte : undefined;
  let dressed: string;
  if (source) {
    dressed = await fileDataUri(source);
  } else {
    const item = await shrinkForUpload(g.imageUri, ITEM_SIDE);
    ({ dataUri: dressed } = await provider.fit({ base: baseImage, item, aspect: base.aspect, category: g.category, label, ref: g.id }));
  }
  let matte = matteUri ? await fileDataUri(matteUri) : undefined;
  let result;
  for (let attempt = 0; ; attempt++) {
    if (!matte) {
      ({ dataUri: matte } = await provider.matte({ dressed: splitDataUri(dressed), aspect: base.aspect, category: g.category, label, ref: g.id }));
      matteUri = undefined;
    }
    result = await extractFit(baseUri, dressed, g.category, matte);
    if (result.reliable && result.coverage >= 0.004) break;
    if (attempt >= 1) throw new StudioError('Das Teil ließ sich nicht sauber ans Modell anpassen. Im Studio wird dafür die Anprobe gezeigt.');
    matte = undefined;
  }

  // Basisbild inzwischen gewechselt: Ergebnis passt nicht mehr.
  if (studioBase().key !== base.key) return;
  const stamp = Date.now().toString(36);
  const uri = await saveImage(`${g.id}_fit${stamp}.png`, result.png);
  source ??= await saveImage(`${g.id}_fitsrc${stamp}${dressed.startsWith('data:image/png') ? '.png' : '.jpg'}`, dressed);
  matteUri ??= await saveImage(`${g.id}_fitmatte${stamp}${matte.startsWith('data:image/png') ? '.png' : '.jpg'}`, matte);
  const current = useWardrobe.getState().garments.find((x) => x.id === g.id);
  if (!current) {
    void deleteImage(uri);
    return;
  }
  useWardrobe.getState().updateGarment(g.id, {
    fitted: { base: base.key, uri, box: result.box, version: FIT_VERSION, source, matte: matteUri },
    fittedPending: undefined,
    fittedError: undefined,
  });
  const old = current.fitted;
  if (old && old.uri !== uri) void deleteImage(old.uri);
  if (old?.source && old.source !== source) void deleteImage(old.source);
  if (old?.matte && old.matte !== matteUri) void deleteImage(old.matte);
}

/* ---------- Warteschlange (nacheinander, Kosten und Last planbar) ---------- */

interface FitQueueState {
  pending: string[];
  /** Gerade in Arbeit (mehrere parallel). */
  running: string[];
  /** Grund, warum die Warteschlange angehalten hat (Guthaben, Schlüssel …). */
  stopped?: string;
}

export const useFitQueue = create<FitQueueState>(() => ({ pending: [], running: [] }));

/** So viele Teile werden gleichzeitig angepasst (die KI-Aufrufe dauern je 5–10 s). */
const PARALLEL = 3;

let workers = 0;

/**
 * Teile zum Anpassen vormerken. `front`: zuerst (z. B. gerade im Studio getragen).
 * Teile mit laufendem Shop-Foto kommen danach dran (besseres Ausgangsbild).
 */
export function enqueueFit(ids: string[], options: { front?: boolean } = {}): void {
  if (!isStudioAvailable() || !ids.length) return;
  const s = useFitQueue.getState();
  const rest = s.pending.filter((id) => !ids.includes(id));
  const add = ids.filter((id) => !s.running.includes(id));
  for (const id of add) {
    const g = useWardrobe.getState().garments.find((x) => x.id === id);
    if (g && !g.fittedPending) useWardrobe.getState().updateGarment(id, { fittedPending: true });
  }
  useFitQueue.setState({ pending: options.front ? [...add, ...rest] : [...rest, ...add], stopped: undefined });
  void run();
}

/** Alle Teile ohne aktuelle Ebene vormerken (App-Start, neues persönliches Modell). */
export function resumeFits(priority: string[] = []): void {
  if (!isStudioAvailable()) return;
  const key = studioBase().key;
  const missing = useWardrobe
    .getState()
    .garments.filter((g) => !g.archivedAt && !hasFit(g, key) && !g.studioPending && !g.fittedError)
    .map((g) => g.id);
  const first = priority.filter((id) => missing.includes(id));
  enqueueFit([...first, ...missing.filter((id) => !first.includes(id))]);
}

/** Erneut versuchen (z. B. nach Fehler). */
export function retryFit(id: string): void {
  useWardrobe.getState().updateGarment(id, { fittedError: undefined });
  enqueueFit([id], { front: true });
}

/** true, solange das Teil wartet oder gerade angepasst wird. */
export function isFitQueued(state: FitQueueState, id: string): boolean {
  return state.running.includes(id) || state.pending.includes(id);
}

function run(): void {
  while (workers < PARALLEL && useFitQueue.getState().pending.length) {
    workers++;
    void work().finally(() => {
      workers--;
    });
  }
}

async function work(): Promise<void> {
  for (;;) {
    const state = useFitQueue.getState();
    if (state.stopped) return;
    const [next, ...rest] = state.pending;
    if (!next) return;
    useFitQueue.setState({ pending: rest, running: [...state.running, next] });
    try {
      const garment = useWardrobe.getState().garments.find((g) => g.id === next);
      if (!garment || hasFit(garment, studioBase().key)) {
        if (garment?.fittedPending) useWardrobe.getState().updateGarment(next, { fittedPending: undefined });
        continue;
      }
      try {
        await createFit(garment);
      } catch (e) {
        const message = describeStudioError(e);
        // Schlüssel, Guthaben oder Kontingent: nicht weiter Anfragen verschwenden; vermerkte
        // Aufträge laufen beim nächsten Start weiter.
        if (/Schlüssel|Guthaben|Kontingent|Abo/.test(message) || (e instanceof StudioError && (e.status === 402 || e.status === 401 || e.status === 403))) {
          useFitQueue.setState({ pending: [], stopped: message });
          return;
        }
        useWardrobe.getState().updateGarment(next, { fittedPending: undefined, fittedError: message });
      }
    } finally {
      useFitQueue.setState((s) => ({ running: s.running.filter((id) => id !== next) }));
    }
  }
}

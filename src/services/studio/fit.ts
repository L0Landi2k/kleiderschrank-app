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
 * 1 = erste Fassung, 2 = Schatten/Basiskleidung unter offenen Teilen erkannt, keine hellen Säume.
 * Ebenen mit gespeichertem KI-Bild (`source`) werden dann kostenlos neu freigestellt.
 */
export const FIT_VERSION = 2;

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

/** Ein Teil anpassen und am Teil speichern. */
export async function createFit(g: Garment): Promise<void> {
  const base = studioBase();
  const baseImage = await loadBase(base);
  // Älteres Freistellen am selben Basisbild: das gespeicherte KI-Bild wiederverwenden (kostenlos).
  const reuse = g.fitted?.source && g.fitted.base === base.key ? g.fitted.source : undefined;
  let dataUri: string;
  let source = reuse;
  if (reuse) {
    dataUri = `data:${/\.png$|^data:image\/png/i.test(reuse) ? 'image/png' : 'image/jpeg'};base64,${await readImageBase64(reuse)}`;
  } else {
    const item = await shrinkForUpload(g.imageUri, ITEM_SIDE);
    ({ dataUri } = await getStudioProvider().fit({
      base: baseImage,
      item,
      aspect: base.aspect,
      category: g.category,
      label: garmentLabel(g).replace(/^[^:]+: /, ''),
      ref: g.id,
    }));
  }
  const result = await extractFit(`data:${baseImage.mime};base64,${baseImage.base64}`, dataUri, g.category);
  if (result.coverage < 0.004) throw new StudioError('Das Teil wurde nicht erkannt. Bitte erneut versuchen.');

  // Basisbild inzwischen gewechselt: Ergebnis passt nicht mehr.
  if (studioBase().key !== base.key) return;
  const uri = await saveImage(`${g.id}_fit${Date.now().toString(36)}.png`, result.png);
  source ??= await saveImage(`${g.id}_fitsrc${Date.now().toString(36)}${dataUri.startsWith('data:image/png') ? '.png' : '.jpg'}`, dataUri);
  const current = useWardrobe.getState().garments.find((x) => x.id === g.id);
  if (!current) {
    void deleteImage(uri);
    return;
  }
  useWardrobe.getState().updateGarment(g.id, {
    fitted: { base: base.key, uri, box: result.box, version: FIT_VERSION, source },
    fittedPending: undefined,
    fittedError: undefined,
  });
  if (current.fitted && current.fitted.uri !== uri) void deleteImage(current.fitted.uri);
  if (current.fitted?.source && current.fitted.source !== source) void deleteImage(current.fitted.source);
}

/* ---------- Warteschlange (nacheinander, Kosten und Last planbar) ---------- */

interface FitQueueState {
  pending: string[];
  running?: string;
  /** Grund, warum die Warteschlange angehalten hat (Guthaben, Schlüssel …). */
  stopped?: string;
}

export const useFitQueue = create<FitQueueState>(() => ({ pending: [] }));

let active = false;

/**
 * Teile zum Anpassen vormerken. `front`: zuerst (z. B. gerade im Studio getragen).
 * Teile mit laufendem Shop-Foto kommen danach dran (besseres Ausgangsbild).
 */
export function enqueueFit(ids: string[], options: { front?: boolean } = {}): void {
  if (!isStudioAvailable() || !ids.length) return;
  const s = useFitQueue.getState();
  const rest = s.pending.filter((id) => !ids.includes(id));
  const add = ids.filter((id) => id !== s.running);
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
    .garments.filter((g) => !hasFit(g, key) && !g.studioPending && !g.fittedError)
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
  return state.running === id || state.pending.includes(id);
}

async function run(): Promise<void> {
  if (active) return;
  active = true;
  try {
    for (;;) {
      const [next, ...rest] = useFitQueue.getState().pending;
      if (!next) break;
      useFitQueue.setState({ pending: rest, running: next });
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
          break;
        }
        useWardrobe.getState().updateGarment(next, { fittedPending: undefined, fittedError: message });
      }
    }
  } finally {
    active = false;
    useFitQueue.setState({ running: undefined });
  }
}

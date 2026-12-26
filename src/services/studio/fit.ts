import { Asset } from 'expo-asset';
import { create } from 'zustand';

import { seasonOf, isoDate } from '@/domain/catalog';
import { fitCorrection, preferRefit, shouldCheckFit } from '@/domain/fitCheck';
import { fitDemand, lastWornByGarment } from '@/domain/fitDemand';
import { MIN_COVERAGE } from '@/domain/fitMask';
import { newId } from '@/domain/id';
import { eagerRefits } from '@/domain/refitPlan';
import type { FittedLayer, Garment, Profile } from '@/domain/types';
import { t } from '@/i18n';
import { checkFit } from '@/services/ai/fitCheck';
import { extractFit } from '@/services/background/remover';
import { deleteImage, readImageBase64, saveImage } from '@/services/storage/images';
import { hasFeature } from '@/store/account';
import { useWardrobe } from '@/store/wardrobe';

import { getStudioProvider, isStudioAvailable } from './index';
import { shrinkForUpload } from './shrink';
import { garmentLabel } from './tryOn';
import { describeStudioError, isTemporary, StudioError, withRetry } from './types';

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
 * 1 = erste Fassung, 2 = Schatten unter offenen Teilen, 3 = Maskenbild der KI (auch hautfarbene Teile sauber),
 * 4 = weiche Kanten ohne Farbsaum, Schatten aus dem KI-Bild, gemessener Bund (refineLayer),
 * 5 = Saum neben Jacken (`halo`) gegen herausschauende Oberteile, Kontaktschatten unter dem Saum,
 * 6 = Ärmel trotz lückenhaftem Maskenbild, deckende Abdeckung statt Hautsaum, Kantenfarbe vom nächsten Stoffpixel,
 *     geglätteter Umriss, Schatten an offenen Jackenkanten, Boden neben Schuhen aus dem Basisbild.
 * Ebenen mit gespeicherten KI-Bildern (`source`, `matte`) werden dann ohne neue Anprobe neu freigestellt.
 */
export const FIT_VERSION = 6;

/** Upload-Größe der Teile (das Modell rechnet ohnehin mit fester Auflösung). */
const ITEM_SIDE = 768;
/** Upload-Größe des persönlichen Modells. */
const BASE_SIDE = 1376;

/** Eingebaute Studio-Modelle (einmal erzeugt, liegen in der App). */
const DEFAULT_BASES = {
  women: { key: 'model-women-v1', module: require('../../../assets/studio/model-women.jpg') as number, aspect: 768 / 1376 },
  men: { key: 'model-men-v1', module: require('../../../assets/studio/model-men.jpg') as number, aspect: 768 / 1376 },
} as const;

/** Rückansicht der eingebauten Modelle (gleiche Person, um 180° gedreht, gleiche Bildaufteilung). */
const DEFAULT_BACK_BASES = {
  women: { key: 'model-women-back-v1', module: require('../../../assets/studio/model-women-back.jpg') as number, aspect: 768 / 1376 },
  men: { key: 'model-men-back-v1', module: require('../../../assets/studio/model-men-back.jpg') as number, aspect: 768 / 1376 },
} as const;

/** Ansicht des Studio-Modells. */
export type FitSide = 'front' | 'back';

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

function bundledBase(base: { key: string; module: number; aspect: number }): StudioBase {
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

/** Eingebautes Modell zu einem Schlüssel (z. B. das Modell des Partners im Haushalt). */
export function bundledStudioBase(key: string): StudioBase | undefined {
  const found = Object.values(DEFAULT_BASES).find((b) => b.key === key);
  return found ? bundledBase(found) : undefined;
}

/** Basisbild: das persönliche Modell, sonst das eingebaute Modell. */
export function studioBase(profile: Profile = useWardrobe.getState().profile): StudioBase {
  if (profile.avatarUri) {
    const uri = profile.avatarUri;
    return { key: uri, source: { uri }, aspect: 3 / 4, load: () => shrinkForUpload(uri, BASE_SIDE) };
  }
  // Herren-Schrank: Herren-Modell; Damen und „Individuell“: Damen-Modell.
  return bundledBase(profile.wardrobeType === 'men' ? DEFAULT_BASES.men : DEFAULT_BASES.women);
}

/**
 * Basisbild der Rückansicht. Beim persönlichen Modell entsteht sie einmal per KI aus dem Modell
 * (kein weiteres Foto nötig); fehlt sie noch, liefert die Funktion `undefined` (siehe `ensureBackBase`).
 */
export function studioBackBase(profile: Profile = useWardrobe.getState().profile): StudioBase | undefined {
  if (profile.avatarUri) {
    if (!profile.avatarBackUri || profile.avatarBackOf !== profile.avatarUri) return undefined;
    const uri = profile.avatarBackUri;
    return { key: uri, source: { uri }, aspect: 3 / 4, load: () => shrinkForUpload(uri, BASE_SIDE) };
  }
  return bundledBase(profile.wardrobeType === 'men' ? DEFAULT_BACK_BASES.men : DEFAULT_BACK_BASES.women);
}

/** Basisbild je Ansicht (Rückansicht kann beim persönlichen Modell noch fehlen). */
export function baseFor(side: FitSide, profile: Profile = useWardrobe.getState().profile): StudioBase | undefined {
  return side === 'back' ? studioBackBase(profile) : studioBase(profile);
}

let backBaseJob: Promise<StudioBase> | null = null;

/** Läuft gerade eine Erzeugung der Rückansicht? (Anzeige im Studio) */
export function isBackBaseRunning(): boolean {
  return backBaseJob != null;
}

/**
 * Rückansicht des persönlichen Modells erzeugen, falls sie fehlt (einmal je Modell).
 * `backPhoto`: echtes Foto von hinten (wird nur für diesen Aufruf verwendet, nicht gespeichert).
 * `replace`: vorhandene Rückansicht ersetzen (z. B. weil jetzt ein Foto von hinten da ist).
 */
export function ensureBackBase(options: { backPhoto?: { base64: string; mime: string }; replace?: boolean } = {}): Promise<StudioBase> {
  const ready = studioBackBase();
  if (ready && !options.replace) return Promise.resolve(ready);
  if (!useWardrobe.getState().profile.avatarUri) return Promise.reject(new StudioError(t('Für die Rückansicht fehlt dein persönliches Modell.')));
  backBaseJob ??= (async () => {
    const { profile } = useWardrobe.getState();
    const avatarUri = profile.avatarUri!;
    const avatar = await shrinkForUpload(avatarUri, BASE_SIDE);
    const { dataUri } = await getStudioProvider().avatarBack(avatar, 3 / 4, options.backPhoto);
    const uri = await saveImage(`${newId('ab_')}${dataUri.startsWith('data:image/png') ? '.png' : '.jpg'}`, dataUri);
    const now = useWardrobe.getState().profile;
    if (now.avatarUri !== avatarUri) {
      void deleteImage(uri);
      throw new StudioError(t('Das persönliche Modell hat sich geändert.'));
    }
    if (now.avatarBackUri && now.avatarBackUri !== uri) void deleteImage(now.avatarBackUri);
    useWardrobe.getState().setProfile({ avatarBackUri: uri, avatarBackOf: avatarUri });
    return studioBackBase()!;
  })().finally(() => {
    backBaseJob = null;
  });
  return backBaseJob;
}

/** Schmuck bleibt in der Rückansicht weg (von hinten kaum zu sehen). */
export function showsFromBehind(g: Pick<Garment, 'category'>): boolean {
  return g.category !== 'jewelry';
}

/** Angepasste Ebene des Teils für eine Ansicht. */
export function layerFor(g: Garment, side: FitSide = 'front'): FittedLayer | undefined {
  return side === 'back' ? g.fittedBack : g.fitted;
}

/** Hat das Teil eine aktuelle Ebene für dieses Basisbild? */
export function hasFit(g: Garment, baseKey: string, side: FitSide = 'front'): boolean {
  const layer = layerFor(g, side);
  return !!layer && layer.base === baseKey && layer.version >= FIT_VERSION;
}

/**
 * Ältere Ebene ohne Markierung der Abdeckungen: Vor einer Kulisse blieben helle Ränder. Mit den gespeicherten KI-Bildern
 * lässt sie sich kostenlos neu freistellen; bis dahin bleibt die alte in Gebrauch.
 */
export function canMark(g: Garment, baseKey: string, side: FitSide = 'front'): boolean {
  const layer = layerFor(g, side);
  return hasFit(g, baseKey, side) && !layer!.marked && !!layer!.source && !!layer!.matte;
}

/** Fehler- und Wartevermerk am Teil je Ansicht. */
export function fitError(g: Garment, side: FitSide = 'front'): string | undefined {
  return side === 'back' ? g.fittedBackError : g.fittedError;
}

export function fitPending(g: Garment, side: FitSide = 'front'): boolean {
  return !!(side === 'back' ? g.fittedBackPending : g.fittedPending);
}

function marks(side: FitSide, values: { layer?: FittedLayer; pending?: boolean; error?: string }): Partial<Garment> {
  return side === 'back'
    ? { ...('layer' in values ? { fittedBack: values.layer } : {}), fittedBackPending: values.pending, fittedBackError: values.error }
    : { ...('layer' in values ? { fitted: values.layer } : {}), fittedPending: values.pending, fittedError: values.error };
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
 *    Claude prüft das Ergebnis einmal gegen das Produktfoto (`fitCheck.ts`); bei einem klaren Fehler
 *    zieht die Bild-KI das Teil genau einmal mit Korrektur neu an; übernommen wird das nur, wenn eine
 *    zweite Prüfung die neue Fassung besser findet.
 * 2. Bild-KI färbt darin alles außer dem Teil grün (Maskenbild).
 * 3. Der Worker stellt das Teil frei und prüft, ob die Maske plausibel ist. Wenn nicht,
 *    wird die Maske einmal neu erzeugt; danach lieber keine Ebene als eine kaputte.
 * Rückansicht: Modell von hinten; mit eigenem Foto der Rückseite (Backprint) wird genau diese
 * angezogen, sonst erschließt die KI die Rückseite aus der Vorderseite.
 */
export async function createFit(g: Garment, side: FitSide = 'front'): Promise<void> {
  const base = side === 'back' ? await ensureBackBase() : studioBase();
  const baseImage = await loadBase(base);
  const baseUri = `data:${baseImage.mime};base64,${baseImage.base64}`;
  const label = garmentLabel(g).replace(/^[^:]+: /, '');
  const hint = `${g.subcategory} ${g.name}`;
  const itemBack = side === 'back' && !!g.back;
  const provider = getStudioProvider();
  const previous = layerFor(g, side);
  // Älteres Freistellen am selben Basisbild: gespeicherte KI-Bilder wiederverwenden (kostenlos).
  const same = previous?.base === base.key;
  let source = same ? previous?.source : undefined;
  let matteUri = same && source ? previous?.matte : undefined;
  let dressed: string;
  if (source) {
    dressed = await fileDataUri(source);
  } else {
    const item = await shrinkForUpload(itemBack ? g.back!.uri : g.imageUri, ITEM_SIDE);
    const input = { base: baseImage, item, aspect: base.aspect, category: g.category, label, hint, view: side, itemBack, ref: g.id };
    ({ dataUri: dressed } = await withRetry(() => provider.fit(input)));
    // Einmal gegen das Produktfoto prüfen; bei echtem Fehler (Länge, Schnitt, Details) genau einmal mit Korrektur neu.
    // Die Korrektur wird nur übernommen, wenn eine zweite Prüfung sie besser findet (nie verschlimmbessern).
    const check = (uri: string) => checkFit({ item, dressed: splitDataUri(uri), category: g.category, label, ref: g.id }).catch(() => null);
    const first = shouldCheckFit(g.category, side, typeof base.source !== 'number') ? await check(dressed) : null;
    const correction = fitCorrection(first);
    if (first && correction) {
      const retry = await provider.fit({ ...input, correction }).catch(() => null);
      if (retry && preferRefit(first, await check(retry.dataUri))) dressed = retry.dataUri;
    }
  }
  let matte = matteUri ? await fileDataUri(matteUri) : undefined;
  let result;
  for (let attempt = 0; ; attempt++) {
    if (!matte) {
      const worn = splitDataUri(dressed);
      ({ dataUri: matte } = await withRetry(() => provider.matte({ dressed: worn, aspect: base.aspect, category: g.category, label, hint, view: side, ref: g.id })));
      matteUri = undefined;
    }
    result = await extractFit(baseUri, dressed, g.category, matte);
    if (result.reliable && result.coverage >= MIN_COVERAGE[g.category]) break;
    // Nur neu freistellen (`canMark`): nie dafür ein neues Maskenbild bezahlen.
    if (attempt >= 1 || (previous && hasFit(g, base.key, side))) throw new StudioError(t('Das Teil ließ sich nicht sauber ans Modell anpassen. Im Studio wird dafür die Anprobe gezeigt.'));
    matte = undefined;
  }

  // Basisbild inzwischen gewechselt: Ergebnis passt nicht mehr.
  if (baseFor(side)?.key !== base.key) return;
  const stamp = Date.now().toString(36);
  const tag = side === 'back' ? 'fitb' : 'fit';
  const uri = await saveImage(`${g.id}_${tag}${stamp}.png`, result.png);
  const halo = result.halo ? { uri: await saveImage(`${g.id}_${tag}halo${stamp}.png`, result.halo.png), box: result.halo.box } : undefined;
  source ??= await saveImage(`${g.id}_${tag}src${stamp}${dressed.startsWith('data:image/png') ? '.png' : '.jpg'}`, dressed);
  matteUri ??= await saveImage(`${g.id}_${tag}matte${stamp}${matte.startsWith('data:image/png') ? '.png' : '.jpg'}`, matte);
  const current = useWardrobe.getState().garments.find((x) => x.id === g.id);
  // Teil gelöscht oder (Rückansicht) die Rückseite wurde inzwischen neu fotografiert.
  if (!current || (side === 'back' && current.back?.uri !== g.back?.uri)) {
    void deleteImage(uri);
    if (halo) void deleteImage(halo.uri);
    return;
  }
  useWardrobe.getState().updateGarment(g.id, marks(side, { layer: { base: base.key, uri, box: result.box, waist: result.waist, waistSpan: result.waistSpan, halo, version: FIT_VERSION, marked: true, source, matte: matteUri } }));
  const old = layerFor(current, side);
  if (old && old.uri !== uri) void deleteImage(old.uri);
  if (old?.halo && old.halo.uri !== halo?.uri) void deleteImage(old.halo.uri);
  if (old?.source && old.source !== source) void deleteImage(old.source);
  if (old?.matte && old.matte !== matteUri) void deleteImage(old.matte);
}

/** Ebene der Rückansicht verwerfen (z. B. neues Foto der Rückseite). */
export function dropBackFit(g: Garment): Partial<Garment> {
  const old = g.fittedBack;
  if (old) for (const uri of [old.uri, old.source, old.matte, old.halo?.uri]) if (uri) void deleteImage(uri);
  return { fittedBack: undefined, fittedBackPending: undefined, fittedBackError: undefined };
}

/* ---------- Warteschlange (nacheinander, Kosten und Last planbar) ---------- */

interface FitQueueState {
  /** Aufträge: Teil-ID, für die Rückansicht mit „#back“. */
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

const BACK = '#back';
const jobOf = (id: string, side: FitSide) => (side === 'back' ? `${id}${BACK}` : id);
const parseJob = (job: string): { id: string; side: FitSide } =>
  job.endsWith(BACK) ? { id: job.slice(0, -BACK.length), side: 'back' } : { id: job, side: 'front' };

/**
 * Teile zum Anpassen vormerken. `front`: zuerst (z. B. gerade im Studio getragen).
 * `side`: Vorder- (Standard) oder Rückansicht.
 */
export function enqueueFit(ids: string[], options: { front?: boolean; side?: FitSide } = {}): void {
  // Ohne Studio (kostenlose Stufe) wird nichts angepasst; nach dem Upgrade holt das Studio es nach.
  if (!isStudioAvailable() || !ids.length || !hasFeature('studio')) return;
  const side = options.side ?? 'front';
  const jobs = ids.map((id) => jobOf(id, side));
  const s = useFitQueue.getState();
  const rest = s.pending.filter((job) => !jobs.includes(job));
  const add = jobs.filter((job) => !s.running.includes(job));
  for (const job of add) {
    const { id } = parseJob(job);
    const g = useWardrobe.getState().garments.find((x) => x.id === id);
    if (g && !fitPending(g, side)) useWardrobe.getState().updateGarment(id, marks(side, { pending: true, error: fitError(g, side) }));
  }
  useFitQueue.setState({ pending: options.front ? [...add, ...rest] : [...rest, ...add], stopped: undefined });
  void run();
}

/**
 * Teile ohne aktuelle Ebene vormerken (App-Start, neues persönliches Modell). Teile ohne Ebene nur, wenn sie gebraucht
 * werden (fitDemand.ts), nach einem Modellwechsel nur die meistgetragenen sofort, der Rest beim ersten Gebrauch (refitPlan.ts).
 * Rückansichten nur auf Abruf. Demo-Teile nur, wenn sie in `priority` stehen.
 */
export function resumeFits(priority: string[] = []): void {
  if (!isStudioAvailable() || !hasFeature('studio')) return;
  const key = studioBase().key;
  const demand = demandedFits();
  const candidates = useWardrobe
    .getState()
    // Demo-Teile nie vorab für den ganzen Schrank (34 Teile ≈ 2,70 $ je frischem Konto, z. B. im Rauchtest),
    // sondern nur, was im Studio gerade zu sehen ist oder ausdrücklich angefragt wird.
    .garments.filter((g) => !g.archivedAt && !hasFit(g, key) && !g.studioPending && !g.fittedError && (!g.demo || priority.includes(g.id)))
    // Ohne jede Ebene: nur, was gebraucht wird oder bald gebraucht werden könnte (fitDemand.ts); der Rest beim ersten Gebrauch.
    .filter((g) => !!g.fitted || priority.includes(g.id) || demand.has(g.id))
    // Neue Anpass-Version am selben Basisbild mit gespeicherten KI-Bildern: nur neu freistellen, kostet nichts,
    // also wie neue Teile sofort (sonst sähe man alte und neue Ebenen gemischt).
    .map((g) => ({ id: g.id, stale: !!g.fitted && !(g.fitted.base === key && g.fitted.source && g.fitted.matte), wearCount: g.wearCount, createdAt: g.createdAt }));
  const now = eagerRefits(candidates, priority);
  // Vermerke aus einer früheren, vollständigen Warteschlange lösen: Diese Teile warten jetzt auf ihren ersten Gebrauch.
  const queued = useFitQueue.getState();
  for (const c of candidates) {
    if (now.includes(c.id) || isFitQueued(queued, c.id)) continue;
    const g = useWardrobe.getState().garments.find((x) => x.id === c.id);
    if (g?.fittedPending) useWardrobe.getState().updateGarment(c.id, { fittedPending: undefined });
  }
  enqueueFit(now);
}

/** Teile, die sofort angepasst werden sollen (siehe `fitDemand.ts`); aktive Teile ohne Demo-Teile. */
export function demandedFits(): Set<string> {
  const { garments, wearLog, outfits, planned, lastSuggested } = useWardrobe.getState();
  const today = isoDate();
  const active = garments.filter((g) => !g.archivedAt && !g.demo);
  const inOutfits = new Set([...outfits.flatMap((o) => o.garmentIds), ...planned.filter((p) => p.date >= today).flatMap((p) => p.garmentIds)]);
  return fitDemand(active, { today, season: seasonOf(), lastWorn: lastWornByGarment(wearLog), lastSuggested, inOutfits });
}

/** Neue Teile (z. B. nach dem Shop-Foto): nur anpassen, wenn sie gebraucht werden; sonst beim ersten Gebrauch. */
export function fitIfInDemand(ids: string[]): void {
  const demand = demandedFits();
  const wanted = ids.filter((id) => demand.has(id));
  // Nicht gebrauchte Teile tragen keinen Wartevermerk (sonst zeigt die App „wird vorbereitet“ ohne Auftrag).
  for (const id of ids) {
    if (wanted.includes(id)) continue;
    const g = useWardrobe.getState().garments.find((x) => x.id === id);
    if (g?.fittedPending) useWardrobe.getState().updateGarment(id, { fittedPending: undefined });
  }
  enqueueFit(wanted);
}

/**
 * Teile, die gleich gezeigt werden (Vorschläge für heute oder morgen): fehlende Ebenen jetzt anpassen,
 * damit die Karten ihre Vorschau haben, bevor man hinblättert. Demo-Teile nicht (Kosten neuer Konten).
 */
export function fitSoon(ids: string[]): void {
  if (!isStudioAvailable() || !hasFeature('studio')) return;
  const key = studioBase().key;
  const queue = useFitQueue.getState();
  const byId = new Map(useWardrobe.getState().garments.map((g) => [g.id, g]));
  const missing = ids.filter((id) => {
    const g = byId.get(id);
    return g && !g.demo && !g.archivedAt && !hasFit(g, key) && !g.fittedError && !g.studioPending && !isFitQueued(queue, id);
  });
  enqueueFit(missing);
}

/** Erneut versuchen (z. B. nach Fehler). */
export function retryFit(id: string, side: FitSide = 'front'): void {
  useWardrobe.getState().updateGarment(id, side === 'back' ? { fittedBackError: undefined } : { fittedError: undefined });
  enqueueFit([id], { front: true, side });
}

/** true, solange das Teil wartet oder gerade angepasst wird. */
export function isFitQueued(state: FitQueueState, id: string, side: FitSide = 'front'): boolean {
  const job = jobOf(id, side);
  return state.running.includes(job) || state.pending.includes(job);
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
    const { id, side } = parseJob(next);
    try {
      const garment = useWardrobe.getState().garments.find((g) => g.id === id);
      const base = baseFor(side);
      if (!garment || (base && hasFit(garment, base.key, side) && !canMark(garment, base.key, side)) || (side === 'back' && !showsFromBehind(garment))) {
        if (garment && fitPending(garment, side)) useWardrobe.getState().updateGarment(id, marks(side, { pending: undefined, error: fitError(garment, side) }));
        continue;
      }
      try {
        await createFit(garment, side);
      } catch (e) {
        const message = describeStudioError(e);
        // Nur neu freigestellt: Die bisherige Ebene bleibt gültig, nicht noch einmal versuchen.
        const now = useWardrobe.getState().garments.find((g) => g.id === id);
        if (now && base && hasFit(now, base.key, side)) {
          useWardrobe.getState().updateGarment(id, marks(side, { layer: { ...layerFor(now, side)!, marked: true }, pending: undefined, error: undefined }));
          continue;
        }
        // Schlüssel, Guthaben, Kontingent oder Kostenschutz des Servers (429): nicht weiter Anfragen verschwenden;
        // vermerkte Aufträge laufen beim nächsten Start weiter.
        if (/Schlüssel|Guthaben|Kontingent|Abo/.test(message) || (e instanceof StudioError && (e.status === 402 || e.status === 401 || e.status === 403 || e.status === 429))) {
          useFitQueue.setState({ pending: [], stopped: message });
          return;
        }
        // Keine Verbindung oder Dienst gestört: Warteschlange anhalten, aber nichts am Teil vermerken. Früher blieb der
        // Fehler dauerhaft stehen, und das Studio machte für jede Kombination mit dem Teil ein bezahltes Foto.
        if (isTemporary(e)) {
          useFitQueue.setState({ pending: [], stopped: message });
          return;
        }
        // Rückansicht des persönlichen Modells fehlt und ließ sich nicht erzeugen: alle Rückansichten anhalten.
        if (side === 'back' && !baseFor('back')) {
          useFitQueue.setState((s) => ({ pending: s.pending.filter((job) => !job.endsWith(BACK)), stopped: t('Rückansicht deines Modells: {message}', { message }) }));
          useWardrobe.getState().updateGarment(id, { fittedBackPending: undefined });
          return;
        }
        useWardrobe.getState().updateGarment(id, marks(side, { pending: undefined, error: message }));
      }
    } finally {
      useFitQueue.setState((s) => ({ running: s.running.filter((job) => job !== next) }));
    }
  }
}

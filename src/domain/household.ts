import { colorPairScore } from './outfitEngine';
import { CATEGORIES, COLOR_NAMES, FITS, PATTERNS, SEASONS, type Category, type ColorName, type FittedLayer, type Garment, type GarmentColor } from './types';

/**
 * Haushalt: Partner verknüpfen (später auch Kinderprofile der Familie). Regeln für App **und** Server.
 *
 * - Ein Haushalt hat höchstens zwei Erwachsene. Eingeladen wird mit einem Code (7 Tage, einmal gültig).
 * - Jede Person entscheidet selbst, ob sie ihren Schrank teilt und ob der Partner ihr Outfits vorschlagen darf.
 * - Im Schrank des anderen bauen, abstimmen („Passend zu mir“) und nebeneinander ansehen darf nur, wer ein Abo hat
 *   (`partner` in `PLAN_FEATURES`). Wer eingeladen wurde, bleibt kostenlos dabei: teilt, bekommt Vorschläge, nimmt an.
 * - Geteilt werden nur freigestellte Teil-Bilder und die Angaben, die ein Outfit braucht. Keine Körperfotos, kein
 *   Tagebuch, keine Preise. Das eigene Modell (persönliches Basisbild + Ebenen) nur mit eigenem Schalter.
 */

export const HOUSEHOLD = {
  maxAdults: 2,
  inviteTtlMs: 7 * 24 * 60 * 60 * 1000,
  inviteCodeLength: 8,
  nameMax: 24,
  /** Geteilter Schrank: Obergrenzen (Teile, Bytes je Datei, Bytes insgesamt, Bytes des Stands). */
  maxGarments: 400,
  maxFileBytes: 3 * 1024 * 1024,
  maxTotalBytes: 400 * 1024 * 1024,
  maxStateBytes: 1024 * 1024,
  /** Vorschläge: Teile je Vorschlag, Länge der Notiz, je Tag, aufbewahrte Zahl je Empfängerin, Haltbarkeit. */
  suggestionItems: 8,
  noteMax: 200,
  suggestionsPerDay: 20,
  suggestionsKept: 30,
  suggestionTtlMs: 30 * 24 * 60 * 60 * 1000,
} as const;

export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Erlaubte Dateinamen im geteilten Schrank (nur Bilder). */
export const SHARE_FILE_NAME = /^[\w.-]{1,120}\.(png|jpe?g|webp)$/i;

/** Code beim Tippen säubern: Großbuchstaben, nur Zeichen des Alphabets. */
export function normalizeInviteCode(raw: string): string {
  return raw
    .toUpperCase()
    .split('')
    .filter((c) => INVITE_ALPHABET.includes(c))
    .join('')
    .slice(0, HOUSEHOLD.inviteCodeLength);
}

/** Anzeige „K7QF-2M9X“. */
export function formatInviteCode(code: string): string {
  const c = normalizeInviteCode(code);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

/** Anzeigename im Haushalt (Vorname oder Spitzname). null = ungültig. */
export function cleanMemberName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // Steuerzeichen und spitze Klammern raus, Leerraum zusammenziehen.
  const name = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, HOUSEHOLD.nameMax)
    .trim();
  return name.length >= 1 ? name : null;
}

export type SuggestionStatus = 'new' | 'saved' | 'dismissed';

/** Outfit-Vorschlag vom Partner. `garmentIds` sind Teile der Empfängerin (aus ihrem geteilten Schrank). */
export interface PartnerSuggestion {
  id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: number;
  garmentIds: string[];
  /** Bilder des dazu passenden Outfits des Absenders (Dateinamen aus dessen geteiltem Schrank), für „Passend zu mir“. */
  withFiles: string[];
  note: string | null;
  status: SuggestionStatus;
}

export interface HouseholdMemberInfo {
  userId: string;
  name: string;
  shareWardrobe: boolean;
  allowSuggest: boolean;
  shareModel: boolean;
  /** Stand des geteilten Schranks (null = nichts hochgeladen). */
  wardrobe: { etag: string; updatedAt: number; count: number } | null;
}

/** Antwort von `GET /v1/household`. */
export interface HouseholdStatus {
  enabled: boolean;
  household: {
    id: string;
    me: HouseholdMemberInfo;
    partner: HouseholdMemberInfo | null;
    /** Offene Einladung (Code selbst nur direkt nach dem Erzeugen). */
    invite: { expiresAt: number } | null;
    /** Darf ich im Schrank des Partners bauen und vorschlagen? (Abo) */
    canAct: boolean;
    /** Neue Vorschläge an mich. */
    newSuggestions: number;
  } | null;
}

// ---------------------------------------------------------------------------
// Geteilter Schrank

/** Ebene am Studio-Modell, wie sie geteilt wird (Datei statt lokaler Adresse). */
export interface SharedLayer {
  file: string;
  box: [number, number, number, number];
  waist?: number;
}

/** Ein Teil im geteilten Schrank: nur, was Anzeige und Outfit-Engine brauchen. */
export interface SharedGarment {
  id: string;
  file: string;
  aspect: number;
  category: Category;
  subcategory: string;
  name: string;
  colors: GarmentColor[];
  pattern: Garment['pattern'];
  fit: Garment['fit'];
  tuck?: Garment['tuck'];
  gender?: Garment['gender'];
  seasons: Garment['seasons'];
  occasions: string[];
  formality: number;
  styleTags: string[];
  bagSize?: Garment['bagSize'];
  favorite: boolean;
  wearCount: number;
  lastWornAt?: string;
  layer?: SharedLayer;
}

/** Studio-Modell des Teilenden: eingebautes Modell (nur der Schlüssel) oder das persönliche (Datei, nur mit Schalter). */
export type SharedModel = { kind: 'bundled'; key: string } | { kind: 'personal'; file: string; aspect: number };

export interface SharedWardrobe {
  v: 1;
  savedAt: number;
  wardrobeType: 'women' | 'men' | 'individual';
  model: SharedModel | null;
  garments: SharedGarment[];
}

/** Was ein Teil zum Teilen braucht: Dateiname des Bilds und ggf. der Ebene (von der App ermittelt). */
export interface ShareFiles {
  image: string;
  layer?: string;
}

/** Teilt dieses Teil mit? Aussortiertes, Eingelagertes und Demo-Teile bleiben draußen. */
export function isShareable(g: Garment): boolean {
  return !g.archivedAt && !g.demo && !!g.imageUri;
}

export function toSharedGarment(g: Garment, files: ShareFiles, layer?: FittedLayer): SharedGarment {
  return {
    id: g.id,
    file: files.image,
    aspect: g.aspect,
    category: g.category,
    subcategory: g.subcategory,
    name: g.name,
    colors: g.colors,
    pattern: g.pattern,
    fit: g.fit,
    ...(g.tuck ? { tuck: g.tuck } : {}),
    ...(g.gender ? { gender: g.gender } : {}),
    seasons: g.seasons,
    occasions: g.occasions,
    formality: g.formality,
    styleTags: g.styleTags,
    ...(g.bagSize ? { bagSize: g.bagSize } : {}),
    favorite: g.favorite,
    wearCount: g.wearCount,
    ...(g.lastWornAt ? { lastWornAt: g.lastWornAt } : {}),
    ...(layer && files.layer ? { layer: { file: files.layer, box: layer.box, ...(layer.waist != null ? { waist: layer.waist } : {}) } } : {}),
  };
}

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const fileName = (v: unknown): string | null => (typeof v === 'string' && SHARE_FILE_NAME.test(v) ? v : null);
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

function cleanBox(v: unknown): [number, number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 4 || v.some((n) => typeof n !== 'number' || !Number.isFinite(n) || n < -0.01 || n > 1.01)) return null;
  const [x0, y0, x1, y1] = v as number[];
  return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null;
}

function cleanGarment(raw: unknown): SharedGarment | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && /^[\w-]{1,64}$/.test(r.id) ? r.id : null;
  const file = fileName(r.file);
  if (!id || !file || !CATEGORIES.includes(r.category as Category)) return null;
  const colors = (Array.isArray(r.colors) ? r.colors : [])
    .map((c): GarmentColor | null => {
      if (!c || typeof c !== 'object') return null;
      const o = c as Record<string, unknown>;
      if (!COLOR_NAMES.includes(o.name as ColorName)) return null;
      return { name: o.name as ColorName, hex: typeof o.hex === 'string' && /^#[0-9a-f]{6}$/i.test(o.hex) ? o.hex : '#888888', share: num(o.share, 0, 1, 0.5) };
    })
    .filter((c): c is GarmentColor => !!c)
    .slice(0, 6);
  const layerRaw = r.layer && typeof r.layer === 'object' ? (r.layer as Record<string, unknown>) : null;
  const layerFile = layerRaw ? fileName(layerRaw.file) : null;
  const box = layerRaw ? cleanBox(layerRaw.box) : null;
  const words = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 40)) : []).slice(0, max);
  return {
    id,
    file,
    aspect: num(r.aspect, 0.2, 5, 1),
    category: r.category as Category,
    subcategory: str(r.subcategory, 60),
    name: str(r.name, 120),
    colors: colors.length ? colors : [{ name: 'grey' as ColorName, hex: '#888888', share: 1 }],
    pattern: oneOf(r.pattern, PATTERNS, PATTERNS[0]),
    fit: oneOf(r.fit, FITS, 'regular'),
    ...(r.tuck === 'in' || r.tuck === 'out' || r.tuck === 'either' ? { tuck: r.tuck } : {}),
    ...(r.gender === 'women' || r.gender === 'men' || r.gender === 'unisex' ? { gender: r.gender } : {}),
    seasons: (Array.isArray(r.seasons) ? r.seasons : []).filter((s): s is Garment['seasons'][number] => SEASONS.includes(s as never)),
    occasions: words(r.occasions, 24),
    formality: Math.round(num(r.formality, 1, 5, 3)),
    styleTags: words(r.styleTags, 12),
    ...(r.bagSize === 'mini' || r.bagSize === 'small' || r.bagSize === 'medium' || r.bagSize === 'large' ? { bagSize: r.bagSize } : {}),
    favorite: r.favorite === true,
    wearCount: Math.round(num(r.wearCount, 0, 100000, 0)),
    ...(typeof r.lastWornAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastWornAt) ? { lastWornAt: r.lastWornAt } : {}),
    ...(layerFile && box ? { layer: { file: layerFile, box, ...(typeof layerRaw?.waist === 'number' ? { waist: num(layerRaw.waist, 0, 1, 0.5) } : {}) } } : {}),
  };
}

/** Geteilten Schrank vom Server prüfen (fremde Daten): Unbekanntes fällt weg, nie ungeprüft in den Zustand. */
export function sanitizeSharedWardrobe(raw: unknown): SharedWardrobe | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.garments)) return null;
  const seen = new Set<string>();
  const garments: SharedGarment[] = [];
  for (const item of r.garments.slice(0, HOUSEHOLD.maxGarments)) {
    const g = cleanGarment(item);
    if (g && !seen.has(g.id)) {
      seen.add(g.id);
      garments.push(g);
    }
  }
  let model: SharedModel | null = null;
  const m = r.model && typeof r.model === 'object' ? (r.model as Record<string, unknown>) : null;
  if (m?.kind === 'bundled' && typeof m.key === 'string' && /^[\w-]{1,40}$/.test(m.key)) model = { kind: 'bundled', key: m.key };
  else if (m?.kind === 'personal' && fileName(m.file)) model = { kind: 'personal', file: m.file as string, aspect: num(m.aspect, 0.3, 2, 0.75) };
  return {
    v: 1,
    savedAt: num(r.savedAt, 0, Number.MAX_SAFE_INTEGER, 0),
    wardrobeType: r.wardrobeType === 'men' ? 'men' : r.wardrobeType === 'individual' ? 'individual' : 'women',
    model,
    garments,
  };
}

/** Alle Dateien, die ein geteilter Schrank braucht. */
export function sharedFiles(w: SharedWardrobe): string[] {
  const out = new Set<string>();
  for (const g of w.garments) {
    out.add(g.file);
    if (g.layer) out.add(g.layer.file);
  }
  if (w.model?.kind === 'personal') out.add(w.model.file);
  return [...out];
}

/**
 * Geteiltes Teil als `Garment` für Anzeige und Outfit-Engine. `uriOf` liefert die lokale Adresse einer
 * heruntergeladenen Datei (leer = noch nicht da). Die ID bleibt die des Partners.
 */
export function fromSharedGarment(s: SharedGarment, uriOf: (file: string) => string, baseKey: string | null): Garment {
  const layerUri = s.layer ? uriOf(s.layer.file) : '';
  return {
    id: s.id,
    createdAt: 0,
    imageUri: uriOf(s.file),
    aspect: s.aspect,
    category: s.category,
    subcategory: s.subcategory,
    name: s.name,
    colors: s.colors,
    pattern: s.pattern,
    fit: s.fit,
    tuck: s.tuck,
    gender: s.gender,
    seasons: s.seasons,
    occasions: s.occasions as Garment['occasions'],
    formality: s.formality,
    styleTags: s.styleTags,
    bagSize: s.bagSize,
    favorite: s.favorite,
    wearCount: s.wearCount,
    lastWornAt: s.lastWornAt,
    ...(s.layer && layerUri && baseKey ? { fitted: { base: baseKey, uri: layerUri, box: s.layer.box, version: 0, waist: s.layer.waist } } : {}),
  };
}

// ---------------------------------------------------------------------------
// „Passend zu mir“: zwei Outfits, die nebeneinander stimmig wirken (ohne KI)

export interface PairScore {
  /** 0..1, höher = stimmiger. */
  score: number;
  /** Kurze Begründungen (ganze deutsche Sätze kommen in der App über `t`). */
  reasons: PairReason[];
}

export type PairReason = { kind: 'sharedColor'; color: ColorName } | { kind: 'harmony' } | { kind: 'formality' } | { kind: 'clash' } | { kind: 'formalityGap' };

const NEUTRALS: readonly ColorName[] = ['black', 'white', 'cream', 'beige', 'grey', 'navy', 'brown', 'denim', 'camel'];

/** Hauptfarben eines Outfits nach Gewicht (Kleidung zählt mehr als Schuhe, Taschen und Schmuck). */
export function outfitPalette(items: Pick<Garment, 'category' | 'colors'>[]): Map<ColorName, number> {
  const weightOf = (c: Category) => (c === 'tops' || c === 'dresses' || c === 'outerwear' ? 1 : c === 'bottoms' ? 0.8 : c === 'shoes' ? 0.35 : 0.2);
  const out = new Map<ColorName, number>();
  for (const g of items) {
    const main = g.colors[0];
    if (!main) continue;
    out.set(main.name, (out.get(main.name) ?? 0) + weightOf(g.category));
    const second = g.colors[1];
    if (second && second.share >= 0.25) out.set(second.name, (out.get(second.name) ?? 0) + weightOf(g.category) * 0.4);
  }
  return out;
}

const meanFormality = (items: Pick<Garment, 'formality'>[]) => (items.length ? items.reduce((s, g) => s + g.formality, 0) / items.length : 3);

/**
 * Wie gut passen zwei Outfits als Paar zusammen? Gleiche Förmlichkeit wiegt am meisten (er im Anzug, sie im
 * Jogginganzug wirkt nie abgestimmt), dann Farben: eine gemeinsame Akzentfarbe oder klassisch harmonierende Töne.
 * Zwei komplett gleiche Looks sind nicht das Ziel („Partnerlook“ ja, Uniform nein).
 */
export function pairScore(mine: Pick<Garment, 'category' | 'colors' | 'formality'>[], theirs: Pick<Garment, 'category' | 'colors' | 'formality'>[]): PairScore {
  const reasons: PairReason[] = [];
  if (!mine.length || !theirs.length) return { score: 0, reasons };
  const gap = Math.abs(meanFormality(mine) - meanFormality(theirs));
  const formality = Math.max(0, 1 - gap / 2);
  if (gap <= 0.6) reasons.push({ kind: 'formality' });
  else if (gap >= 1.4) reasons.push({ kind: 'formalityGap' });

  const a = outfitPalette(mine);
  const b = outfitPalette(theirs);
  // Gemeinsame Farbe, die kein reiner Neutralton ist, verbindet am stärksten.
  let shared: ColorName | null = null;
  let sharedWeight = 0;
  for (const [color, w] of a) {
    const other = b.get(color);
    if (other == null) continue;
    const weight = Math.min(w, other) * (NEUTRALS.includes(color) ? 0.5 : 1);
    if (weight > sharedWeight) {
      shared = color;
      sharedWeight = weight;
    }
  }
  // Harmonie der jeweils stärksten Farben über die Regeln der Outfit-Engine.
  const top = (m: Map<ColorName, number>) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, 2).map(([c]) => c);
  let harmony = 0;
  let pairs = 0;
  let clash = false;
  for (const ca of top(a)) {
    for (const cb of top(b)) {
      // Engine wertet −1 … +1; hier auf 0 … 1 gebracht. Negativ = beißt sich.
      const raw = ca === cb ? 0.6 : colorPairScore(ca, cb);
      harmony += (raw + 1) / 2;
      pairs++;
      if (raw < 0) clash = true;
    }
  }
  const harmonyAvg = pairs ? harmony / pairs : 0.5;
  if (shared && !NEUTRALS.includes(shared)) reasons.push({ kind: 'sharedColor', color: shared });
  else if (harmonyAvg >= 0.7) reasons.push({ kind: 'harmony' });
  if (clash) reasons.push({ kind: 'clash' });

  const color = Math.min(1, harmonyAvg * 0.75 + Math.min(0.35, sharedWeight * 0.35));
  const score = Math.max(0, Math.min(1, formality * 0.55 + color * 0.45 - (clash ? 0.12 : 0)));
  return { score, reasons };
}

/** Kandidaten (Outfits des Partners) nach Stimmigkeit mit meinem Outfit ordnen; `own` = Wertung der Engine (0..1). */
export function rankPairs<T extends { items: Pick<Garment, 'category' | 'colors' | 'formality'>[]; own?: number }>(
  mine: Pick<Garment, 'category' | 'colors' | 'formality'>[],
  candidates: T[],
): (T & { pair: PairScore })[] {
  return candidates
    .map((c) => ({ ...c, pair: pairScore(mine, c.items) }))
    .sort((x, y) => y.pair.score * 0.7 + (y.own ?? 0.5) * 0.3 - (x.pair.score * 0.7 + (x.own ?? 0.5) * 0.3));
}

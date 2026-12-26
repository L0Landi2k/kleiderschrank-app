import { isoDate, OCCASION_INFO } from './catalog';
import { OCCASIONS, type BagSize, type Category, type ColorName, type CustomOccasion, type Garment, type Occasion, type OccasionId, type PlannedOutfit, type WearEntry } from './types';

/**
 * Anlässe als einheitliche Regeln. Eingebaute Anlässe (Business, Casual …) und selbst angelegte
 * („Brunch mit der Familie“) haben exakt dieselben Felder und laufen durch dieselbe Engine:
 * Formalitätsbereich, strenge Farbregeln, passende Teile, Ausschlüsse, Wünsche, Taschengröße.
 */
export interface OccasionRule {
  id: OccasionId;
  label: string;
  hint: string;
  /** Ionicons-Name. */
  icon: string;
  /** Erwünschter Formalitätsbereich (1–5). */
  formality: [number, number];
  /** Strenge Farbregeln (z. B. kein Braun zu Schwarz). */
  formal: boolean;
  /** Eingebaute Anlässe, deren Teile hier ebenfalls passen. */
  includes: Occasion[];
  /** Begriffe, die ein Teil ausschließen. */
  excludeTerms: string[];
  /** Begriffe, die ein Teil bevorzugen. */
  preferTerms: string[];
  /** Passende Taschengrößen; leer = egal. */
  bagSizes: BagSize[];
  /** Nur gedeckte Farben, keine auffälligen Muster. */
  muted: boolean;
  /** Gemütlich/sportlich: Jacke nur im Winter, Tasche nur wenn sie zum Anlass getaggt ist. */
  relaxed: boolean;
  custom: boolean;
}

/** Feste Zusatzregeln der eingebauten Anlässe (dieselben Felder, die eigene Anlässe frei setzen). */
const BUILT_IN_EXTRA: Record<Occasion, Pick<OccasionRule, 'formal' | 'excludeTerms' | 'bagSizes' | 'relaxed'>> = {
  business: { formal: true, excludeTerms: ['jogginghose', 'hoodie', 'leggings'], bagSizes: ['medium', 'large'], relaxed: false },
  business_casual: { formal: false, excludeTerms: ['jogginghose'], bagSizes: ['medium', 'large', 'small'], relaxed: false },
  casual: { formal: false, excludeTerms: [], bagSizes: [], relaxed: false },
  evening: { formal: true, excludeTerms: ['jogginghose'], bagSizes: ['mini', 'small'], relaxed: false },
  date: { formal: false, excludeTerms: ['jogginghose'], bagSizes: ['mini', 'small'], relaxed: false },
  festive: { formal: true, excludeTerms: ['jogginghose', 'hoodie', 'leggings'], bagSizes: ['mini', 'small'], relaxed: false },
  sporty: { formal: false, excludeTerms: [], bagSizes: ['medium', 'large'], relaxed: true },
  lounge: { formal: false, excludeTerms: [], bagSizes: [], relaxed: true },
};

export function isCustomOccasionId(id: string): id is `custom_${string}` {
  return id.startsWith('custom_');
}

function builtInRule(id: Occasion): OccasionRule {
  const info = OCCASION_INFO[id];
  return { id, label: info.label, hint: info.hint, icon: info.icon, formality: info.formality, includes: [], preferTerms: [], muted: false, custom: false, ...BUILT_IN_EXTRA[id] };
}

function customRule(c: CustomOccasion): OccasionRule {
  const lo = Math.min(c.formality[0], c.formality[1]);
  const hi = Math.max(c.formality[0], c.formality[1]);
  return {
    id: c.id,
    label: c.label,
    hint: c.hint ?? '',
    icon: c.icon,
    formality: [lo, hi],
    formal: !!c.formal,
    includes: c.includes,
    excludeTerms: c.excludeTerms,
    preferTerms: c.preferTerms,
    bagSizes: c.bagSizes ?? [],
    muted: !!c.muted,
    relaxed: hi <= 2,
    custom: true,
  };
}

/** Regel zu einer Kennung. Unbekannte (z. B. gelöschte eigene) Anlässe fallen auf „Casual“ zurück. */
export function resolveOccasion(id: OccasionId | undefined, customs: readonly CustomOccasion[] = []): OccasionRule {
  if (id && (OCCASIONS as readonly string[]).includes(id)) return builtInRule(id as Occasion);
  const custom = customs.find((c) => c.id === id);
  return custom ? customRule(custom) : builtInRule('casual');
}

/** Spätestens so lange steht ein einmaliger Anlass zur Auswahl. */
export const ONCE_DAYS = 30;

/**
 * Eigene Anlässe, die noch zur Auswahl stehen. Einmalige („Beerdigung von Onkel Karl“) fallen weg, sobald sie an einem
 * früheren Tag getragen wurden oder nach 30 Tagen; ein Plan für heute oder später hält sie. Gespeichert bleiben sie,
 * damit Tagebuch und Outfits ihren Namen behalten.
 */
export function currentOccasions(
  customs: readonly CustomOccasion[],
  wearLog: readonly Pick<WearEntry, 'date' | 'occasion'>[],
  planned: readonly Pick<PlannedOutfit, 'date' | 'occasion'>[],
  now: Date = new Date(),
): CustomOccasion[] {
  const today = isoDate(now);
  return customs.filter((c) => {
    if (!c.once || planned.some((p) => p.occasion === c.id && p.date >= today)) return true;
    if (wearLog.some((w) => w.occasion === c.id && w.date < today)) return false;
    return now.getTime() - c.createdAt < ONCE_DAYS * 86_400_000;
  });
}

/** Alle wählbaren Anlässe: eigene zuerst (sie sind der Nutzerin am wichtigsten), dann die eingebauten. */
export function allOccasions(customs: readonly CustomOccasion[] = []): OccasionRule[] {
  return [...customs.map(customRule), ...OCCASIONS.map(builtInRule)];
}

/** Anzeigename eines gespeicherten Anlasses; leer, wenn es ihn nicht mehr gibt. */
export function occasionLabel(id: OccasionId | undefined, customs: readonly CustomOccasion[] = []): string {
  if (!id) return '';
  if ((OCCASIONS as readonly string[]).includes(id)) return OCCASION_INFO[id as Occasion].label;
  return customs.find((c) => c.id === id)?.label ?? '';
}

// ── Begriffe (Ausschlüsse und Wünsche) ─────────────────────────────────────

/** Schnellauswahl im Anlass-Editor. */
export const EXCLUDE_PRESETS = ['Jogginghose', 'Leggings', 'Hoodie', 'Shorts', 'Sneaker', 'Jeans', 'T-Shirt', 'Absatzschuhe', 'Sandalen', 'Kleid', 'Rock'];
export const PREFER_PRESETS = ['Jeans', 'Pullover', 'Bluse', 'Hemd', 'Blazer', 'Kleid', 'Sneaker', 'Strick', 'Sportlich', 'Elegant'];

/** Gleichbedeutende Schreibweisen, damit „Jogginghose“ auch „Sweatpants“ und „Jogger“ trifft. */
const SYNONYMS: Record<string, string[]> = {
  jogginghose: ['jogging', 'jogger', 'sweatpant', 'sweathose', 'trainingshose', 'track pant'],
  leggings: ['legging', 'tights'],
  hoodie: ['hoodie', 'kapuzenpull', 'kapuzensweat', 'kapuzenjacke'],
  shorts: ['shorts', 'kurze hose', 'bermuda'],
  sneaker: ['sneaker', 'turnschuh', 'laufschuh'],
  jeans: ['jeans'],
  't-shirt': ['t-shirt', 'tshirt'],
  absatzschuhe: ['absatz', 'pumps', 'high heel', 'highheel', 'stiletto', 'heels'],
  sandalen: ['sandale', 'flip flop', 'flipflop', 'zehentrenner', 'badelatsche'],
  pullover: ['pullover', 'pulli', 'sweater', 'strick', 'sweatshirt'],
  strick: ['strick', 'cardigan', 'pullover'],
  hemd: ['hemd', 'shirt mit kragen', 'oxford'],
};

export function normalizeTerm(s: string): string {
  return s
    .toLocaleLowerCase('de-DE')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/** Wort je Kategorie, damit „Kleid“ oder „Tasche“ auch ohne passende Art greifen. */
const CATEGORY_WORD: Record<Category, string> = { tops: '', bottoms: '', dresses: 'kleid', outerwear: '', shoes: 'schuh', bags: 'tasche', jewelry: 'schmuck', accessories: '' };

function haystack(g: Pick<Garment, 'category' | 'subcategory' | 'name' | 'styleTags' | 'material'>): string {
  return normalizeTerm([g.subcategory, g.name, CATEGORY_WORD[g.category], g.material ?? '', ...g.styleTags].join(' | '));
}

function termHits(hay: string, term: string): boolean {
  const t = normalizeTerm(term);
  if (!t) return false;
  const variants = SYNONYMS[t] ?? [t];
  return hay.includes(t) || variants.some((v) => hay.includes(v));
}

type TermFields = Pick<Garment, 'category' | 'subcategory' | 'name' | 'styleTags' | 'material'>;

/** true, wenn einer der Begriffe auf das Teil zutrifft (Art, Name, Kategorie, Material, Stil-Tags). */
export function matchesAnyTerm(g: TermFields, terms: readonly string[]): boolean {
  if (!terms.length) return false;
  const hay = haystack(g);
  return terms.some((t) => termHits(hay, t));
}

/** Teil ist für den Anlass ausgeschlossen („keine Jogginghose“). */
export function isExcluded(g: TermFields, rule: OccasionRule): boolean {
  return matchesAnyTerm(g, rule.excludeTerms);
}

/** Teil ist für den Anlass getaggt, direkt oder über einen eingeschlossenen eingebauten Anlass. */
export function matchesOccasion(g: Pick<Garment, 'occasions'>, rule: OccasionRule): boolean {
  return g.occasions.includes(rule.id) || rule.includes.some((o) => g.occasions.includes(o));
}

const MUTED_COLORS: readonly ColorName[] = ['black', 'grey', 'navy', 'white', 'cream'];

/** Gedecktes Teil: Hauptfarben zurückhaltend, kein auffälliges Muster. */
export function isMuted(g: Pick<Garment, 'colors' | 'pattern'>): boolean {
  // „other“ ist meist eine Melange, kein auffälliges Muster.
  if (['checked', 'floral', 'dotted', 'print'].includes(g.pattern)) return false;
  return g.colors.filter((c, i) => i === 0 || c.share >= 0.2).every((c) => MUTED_COLORS.includes(c.name));
}

/** Dunkle Schuhe, wie sie zu ernsten Anlässen erwartet werden. */
export function isDarkShoe(g: Pick<Garment, 'category' | 'colors'>): boolean {
  return g.category === 'shoes' && ['black', 'navy'].includes(g.colors[0]?.name ?? '');
}

/** Auswahl an Symbolen für eigene Anlässe (Ionicons). */
export const OCCASION_ICONS = [
  'star-outline',
  'restaurant-outline',
  'people-outline',
  'barbell-outline',
  'bicycle-outline',
  'walk-outline',
  'airplane-outline',
  'sunny-outline',
  'school-outline',
  'musical-notes-outline',
  'football-outline',
  'beer-outline',
  'gift-outline',
  'paw-outline',
  'camera-outline',
  'leaf-outline',
] as const;

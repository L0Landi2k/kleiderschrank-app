import { COLOR_INFO } from './catalog';
import { fitsWardrobe } from './gender';
import { colorPairScore } from './outfitEngine';
import type { Category, ColorName, Garment, Season, WardrobeType } from './types';
import { t } from '../i18n';

/**
 * „Was dir fehlt“: welche Basics die meisten neuen Kombinationen mit dem vorhandenen Schrank ergäben.
 *
 * Bewusst ohne KI und unabhängig von Shop-Partnern (`partners.ts`): Welche Basics fehlen, entscheidet nur der eigene
 * Schrank, nie ein Angebot. Grundlage ist eine kleine Liste klassischer Basics,
 * je Basic wird gezählt, mit wie vielen eigenen Teilen es farblich und vom Stil her zusammenpasst.
 * Was es (in ähnlicher Farbe und Art) schon gibt, fällt heraus.
 */

/** Ab so vielen Teilen lohnt der Hinweis; davor zeigt der Schrank eigene Aufbau-Tipps. */
export const GAPS_MIN_GARMENTS = 8;
/** Ein Basic muss zu mindestens so vielen eigenen Teilen passen. */
const MIN_PARTNERS = 3;
/** Ab diesem Farbwert gilt ein Paar als stimmig (neutral + Akzent = 0,4). */
const MIN_COLOR = 0.4;
/** Höchster Abstand der Formalität (1–5). */
const MAX_FORMALITY_GAP = 1.5;

export const GAP_IDS = [
  'white-tee',
  'white-blouse',
  'white-shirt',
  'grey-knit',
  'jeans',
  'black-trousers',
  'beige-chino',
  'black-dress',
  'trench',
  'blazer',
  'white-sneakers',
  'black-boots',
  'black-bag',
] as const;
export type GapId = (typeof GAP_IDS)[number];
export const isGapId = (v: unknown): v is GapId => (GAP_IDS as readonly unknown[]).includes(v);

interface Candidate {
  id: GapId;
  category: Category;
  /** Hauptfarbe für den Farbabgleich. */
  color: ColorName;
  /** Farben, bei denen ein vorhandenes Teil als „hast du schon“ zählt. */
  sameColors: ColorName[];
  /** Art laut Name/Unterkategorie, die als „hast du schon“ zählt (leer = jede Art der Kategorie). */
  kind?: RegExp;
  formality: number;
  seasons?: Season[];
  /** Nur für diesen Schranktyp (fehlt = alle). */
  only?: Exclude<WardrobeType, 'individual'>;
  label: (type?: WardrobeType) => string;
}

const WHITE: ColorName[] = ['white', 'cream'];
const BLACK: ColorName[] = ['black'];
const BLUE_DENIM: ColorName[] = ['denim', 'blue', 'lightblue', 'navy'];
const BEIGE: ColorName[] = ['beige', 'camel', 'khaki', 'cream'];
const GREY: ColorName[] = ['grey', 'silver'];

const CANDIDATES: Candidate[] = [
  { id: 'white-tee', category: 'tops', color: 'white', sameColors: WHITE, kind: /t-?shirt|\btee\b|top/i, formality: 1, label: () => t('Weißes T-Shirt') },
  { id: 'white-blouse', category: 'tops', color: 'white', sameColors: WHITE, kind: /bluse|hemd|shirt/i, formality: 3, only: 'women', label: () => t('Weiße Bluse') },
  { id: 'white-shirt', category: 'tops', color: 'white', sameColors: WHITE, kind: /hemd|shirt/i, formality: 3, only: 'men', label: () => t('Weißes Hemd') },
  { id: 'grey-knit', category: 'tops', color: 'grey', sameColors: GREY, kind: /pull|strick|sweat|cardigan|knit/i, formality: 2, seasons: ['autumn', 'winter', 'spring'], label: () => t('Grauer Strickpullover') },
  { id: 'jeans', category: 'bottoms', color: 'denim', sameColors: BLUE_DENIM, kind: /jeans|denim/i, formality: 2, label: () => t('Blaue Jeans') },
  { id: 'black-trousers', category: 'bottoms', color: 'black', sameColors: BLACK, kind: /hose|chino|pants|trousers|culotte/i, formality: 3, label: () => t('Schwarze Stoffhose') },
  { id: 'beige-chino', category: 'bottoms', color: 'beige', sameColors: BEIGE, kind: /chino|hose/i, formality: 2, only: 'men', label: () => t('Beige Chino') },
  { id: 'black-dress', category: 'dresses', color: 'black', sameColors: BLACK, formality: 3, only: 'women', label: () => t('Schlichtes schwarzes Kleid') },
  { id: 'trench', category: 'outerwear', color: 'beige', sameColors: BEIGE, kind: /trench|mantel|coat/i, formality: 3, seasons: ['spring', 'autumn'], label: () => t('Beiger Trenchcoat') },
  { id: 'blazer', category: 'outerwear', color: 'black', sameColors: [...BLACK, 'navy'], kind: /blazer|sakko/i, formality: 4, label: () => t('Dunkler Blazer') },
  { id: 'white-sneakers', category: 'shoes', color: 'white', sameColors: WHITE, kind: /sneaker|turnschuh/i, formality: 1, label: () => t('Weiße Sneaker') },
  { id: 'black-boots', category: 'shoes', color: 'black', sameColors: [...BLACK, 'brown'], kind: /stiefel|boot/i, formality: 3, seasons: ['autumn', 'winter'], label: (type) => (type === 'men' ? t('Schwarze Boots') : t('Schwarze Stiefeletten')) },
  { id: 'black-bag', category: 'bags', color: 'black', sameColors: BLACK, formality: 3, only: 'women', label: () => t('Schwarze Handtasche') },
];

/** Kennung, Farben und Schranktyp der Basics (für die Zuordnung von Shop-Produkten). */
export const GAP_SPECS: readonly Pick<Candidate, 'id' | 'sameColors' | 'only'>[] = CANDIDATES;

/** Zu welchen Kategorien ein Basic als Partner zählt. */
const PARTNERS: Record<Category, Category[]> = {
  tops: ['bottoms', 'outerwear', 'shoes'],
  bottoms: ['tops', 'outerwear', 'shoes'],
  dresses: ['outerwear', 'shoes', 'bags'],
  outerwear: ['tops', 'bottoms', 'dresses'],
  shoes: ['bottoms', 'dresses'],
  bags: ['tops', 'bottoms', 'dresses'],
  jewelry: [],
  accessories: [],
};

export interface WardrobeGap {
  id: GapId;
  label: string;
  category: Category;
  hex: string;
  /** Mit so vielen eigenen Teilen passt das Basic zusammen. */
  partners: number;
  /** Diese Teile, am besten passende zuerst (Farbe, dann Förmlichkeit). */
  partnerIds: string[];
}

type GapFields = Pick<Garment, 'id' | 'category' | 'subcategory' | 'name' | 'colors' | 'formality' | 'seasons' | 'gender' | 'archivedAt'>;

function mainColor(g: GapFields): ColorName | undefined {
  const c = g.colors[0]?.name as ColorName | undefined;
  return c && COLOR_INFO[c] ? c : undefined;
}

function seasonsOverlap(a: Season[] | undefined, b: readonly Season[]): boolean {
  if (!a?.length || !b.length) return true;
  return a.some((s) => b.includes(s));
}

function alreadyOwned(c: Candidate, pool: GapFields[]): boolean {
  return pool.some((g) => {
    if (g.category !== c.category) return false;
    const color = mainColor(g);
    if (!color || !c.sameColors.includes(color)) return false;
    return !c.kind || c.kind.test(`${g.subcategory} ${g.name}`);
  });
}

/** Was die Nutzerin zu Vorschlägen gesagt hat (`Profile.gapsHidden`, `Profile.gapsSaved`). */
export interface GapChoices {
  hidden?: Readonly<Record<string, 'owned' | 'no'>>;
  saved?: readonly string[];
}

/**
 * Bis zu `limit` Basics, die den Schrank am meisten erweitern – höchstens eines je Kategorie.
 * Leere Kategorien wiegen schwerer (ohne Schuhe hilft das erste Paar Schuhe am meisten).
 * Ausgeblendetes fehlt, dafür rückt das nächste nach; Gemerktes steht vorn und fällt nie wegen des Limits heraus.
 */
export function wardrobeGaps(garments: readonly GapFields[], type: WardrobeType | undefined, limit = 3, choices: GapChoices = {}): WardrobeGap[] {
  const pool = garments.filter((g) => !g.archivedAt && fitsWardrobe(g, type));
  if (pool.length < GAPS_MIN_GARMENTS) return [];
  const perCategory = new Map<Category, number>();
  for (const g of pool) perCategory.set(g.category, (perCategory.get(g.category) ?? 0) + 1);

  const scored: (WardrobeGap & { score: number })[] = [];
  for (const c of CANDIDATES) {
    if (c.only && type && type !== 'individual' && c.only !== type) continue;
    // Damen-Basics im Herrenschrank (und umgekehrt) nur bei „Individuell“ oder ohne Typ – dort reicht Unisex.
    if (c.only && (!type || type === 'individual')) continue;
    if (choices.hidden?.[c.id] || alreadyOwned(c, pool)) continue;
    const partnerCats = PARTNERS[c.category];
    const matches: { id: string; fit: number }[] = [];
    for (const g of pool) {
      if (!partnerCats.includes(g.category)) continue;
      const color = mainColor(g);
      if (!color) continue;
      const pair = colorPairScore(c.color, color);
      const distance = Math.abs((g.formality ?? 3) - c.formality);
      if (pair < MIN_COLOR || distance > MAX_FORMALITY_GAP) continue;
      if (!seasonsOverlap(c.seasons, g.seasons)) continue;
      matches.push({ id: g.id, fit: pair - distance * 0.2 });
    }
    const partners = matches.length;
    if (partners < MIN_PARTNERS) continue;
    const owned = perCategory.get(c.category) ?? 0;
    scored.push({
      id: c.id,
      label: c.label(type),
      category: c.category,
      hex: COLOR_INFO[c.color].hex,
      partners,
      partnerIds: matches.sort((a, b) => b.fit - a.fit).map((m) => m.id),
      score: partners / Math.sqrt(1 + owned),
    });
  }
  scored.sort((a, b) => b.score - a.score || b.partners - a.partners);
  const isSaved = (g: { id: GapId }) => !!choices.saved?.includes(g.id);
  const saved = scored.filter(isSaved).map(({ score: _score, ...gap }) => gap);
  const result: WardrobeGap[] = [];
  const used = new Set<Category>(saved.map((g) => g.category));
  for (const { score: _score, ...gap } of scored) {
    if (saved.length + result.length >= limit) break;
    if (used.has(gap.category)) continue;
    used.add(gap.category);
    result.push(gap);
  }
  // Auswahl nach Gewicht, Anzeige nach „passt zu …“, damit die Zahlen absteigend wirken.
  const byPartners = (a: WardrobeGap, b: WardrobeGap) => b.partners - a.partners;
  return [...saved.sort(byPartners), ...result.sort(byPartners)];
}

type OutfitFields = Pick<Garment, 'id' | 'category' | 'seasons'>;

/** Welche Teile ein vollständiges Outfit um das Basic herum braucht (danach, wenn vorhanden, die freiwilligen). */
const LOOK: Record<Category, { need: Category[]; extra: Category[] }> = {
  tops: { need: ['bottoms'], extra: ['shoes', 'outerwear'] },
  bottoms: { need: ['tops'], extra: ['shoes', 'outerwear'] },
  dresses: { need: [], extra: ['shoes', 'bags'] },
  outerwear: { need: ['tops', 'bottoms'], extra: ['shoes'] },
  shoes: { need: ['tops', 'bottoms'], extra: ['outerwear'] },
  bags: { need: ['tops', 'bottoms'], extra: ['shoes'] },
  jewelry: { need: [], extra: [] },
  accessories: { need: [], extra: [] },
};

/**
 * „So würdest du es tragen“: bis zu `limit` Outfits aus eigenen Teilen rund um das Basic (dessen Platz bleibt frei).
 * Jedes nutzt andere Hauptteile. Farbe und Förmlichkeit zum Basic stecken schon in der Reihenfolge von `partnerIds`.
 */
export function gapLooks<T extends OutfitFields & Pick<Garment, 'colors' | 'formality'>>(gap: Pick<WardrobeGap, 'category' | 'partnerIds'>, garments: readonly T[], limit = 3): T[][] {
  const { need, extra } = LOOK[gap.category];
  const rank = new Map(gap.partnerIds.map((id, i) => [id, i]));
  const used = new Set<string>();
  const looks: T[][] = [];
  for (let n = 0; n < limit; n++) {
    const look: T[] = [];
    const pick = (cat: Category, required: boolean) => {
      const fits = garments
        .filter((g) => g.category === cat && (required ? !used.has(g.id) : true))
        // Alles im Outfit muss auch untereinander passen, nicht nur zum Basic.
        .filter((g) => look.every((o) => colorPairScore(mainColorOf(g), mainColorOf(o)) >= MIN_COLOR && Math.abs(g.formality - o.formality) <= 2 && seasonsOverlap(o.seasons, g.seasons)))
        .sort((a, b) => Number(used.has(a.id)) - Number(used.has(b.id)) || (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
      const best = fits.find((g) => rank.has(g.id)) ?? (PARTNERS[gap.category].includes(cat) ? undefined : fits[0]);
      if (best) look.push(best);
      return !!best;
    };
    if (!need.every((c) => pick(c, true))) break;
    for (const c of extra) pick(c, false);
    if (!look.length || look.every((g) => used.has(g.id))) break;
    for (const g of look) used.add(g.id);
    looks.push(look);
  }
  return looks;
}

const mainColorOf = (g: Pick<Garment, 'colors'>): ColorName => g.colors[0]?.name ?? 'grey';

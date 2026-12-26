import { COLOR_INFO, isoDate, seasonOf } from './catalog';
import { hexToHsl, pairKey } from './color';
import { isDarkShoe, isExcluded, isMuted, matchesAnyTerm, matchesOccasion, resolveOccasion, type OccasionRule } from './occasions';
import { byLikelyClean, wearsPerWash } from './laundry';
import { quantityOf } from './quantity';
import { styleLabel } from './styleWords';
import { t } from '../i18n';
import type {
  BagSize,
  Category,
  ColorName,
  CustomOccasion,
  Garment,
  OccasionId,
  OutfitFeedback,
  OutfitSuggestion,
  Pattern,
  Season,
  StylePrefs,
  TempStat,
} from './types';

/**
 * Outfit-Engine: reine Funktionen ohne UI- oder Speicherzugriff.
 *
 * Ablauf von `suggestOutfits`:
 *  1. Kandidaten je Kategorie nach Jahreszeit und Anlass filtern (mit Lockerung, wenn zu wenige).
 *  2. Jedes Teil einzeln vorbewerten und je Kategorie nur die besten behalten (Deckel gegen
 *     kombinatorische Explosion bei 200–300 Teilen).
 *  3. Basis bilden (Oberteil + Unterteil oder Kleid), die besten Basen mit Schuhen, Jacke,
 *     Tasche und höchstens einem Accessoire ergänzen.
 *  4. Gierige Auswahl mit Abzug für wiederholte Hauptteile → abwechslungsreiche Liste.
 *
 * Alle Farbregeln stehen gesammelt im Abschnitt „FARBREGELN“ und sind bewusst als
 * lesbare Tabellen gehalten, damit sie fachlich überprüft und angepasst werden können.
 */

export interface SuggestOptions {
  /** Eingebauter oder eigener Anlass; eigene brauchen `customOccasions` (oder direkt die Regel). */
  occasion: OccasionId | OccasionRule;
  /** Eigene Anlässe der Nutzerin, zum Auflösen der Kennung. */
  customOccasions?: readonly CustomOccasion[];
  /**
   * Taschen: „preferred“ ergänzt jedes Outfit um die beste passende Tasche (Damen),
   * „optional“ nur, wenn sie zum Anlass getaggt ist und das Outfit besser macht.
   */
  bagMode?: 'preferred' | 'optional' | 'none';
  /** Letzter Tag (YYYY-MM-DD), an dem ein Teil vorgeschlagen wurde – lange nicht Gezeigtes rückt nach. */
  lastSuggested?: Readonly<Record<string, string>>;
  /** Ladenhüter: mindestens ein Vorschlag soll eines dieser Teile enthalten, wenn es passt. */
  rescueIds?: readonly string[];
  /** Anzahl gewünschter Vorschläge (Standard 6). */
  count?: number;
  /** Jahreszeit; Standard: aktuelle. */
  season?: Season;
  /** Heutiges Datum (YYYY-MM-DD) für die „kürzlich getragen“-Logik. */
  today?: string;
  /** Vorschlags-Schlüssel, die nicht erneut erscheinen sollen. */
  excludeKeys?: string[];
  /** Teil, das in jedem Vorschlag enthalten sein muss. */
  anchorGarmentId?: string;
  /** Teile, die an dem Tag in der Wäsche sind (`laundryOn`): nur, wenn es sonst nicht reicht. Das Anker-Teil bleibt. */
  unavailableIds?: ReadonlySet<string>;
  /** Startwert für reproduzierbare Variation. */
  seed?: number;
  /**
   * Wetter des Tages (siehe `weatherAdvice` in `weather.ts`): ersetzt die Kalender-Jahreszeit im
   * Jahreszeit-Filter und die Jacken-Regel. Ein Anker-Teil aus „Jacken“ bleibt Pflicht.
   * Bei Regen rutschen offene Schuhe nach hinten. Reicht der Bestand für das Wetter nicht,
   * füllen Vorschläge ohne Wetter auf.
   */
  weather?: { season: Season; outer: OuterMode; rain?: boolean; /** Gefühlte Temperatur in °C. */ temp?: number };
}

export interface OutfitScore {
  score: number;
  reasons: string[];
  title: string;
  /** Alle Begründungen (wichtigste zuerst, ohne Doppelte), für „Warum dieser Vorschlag?“. */
  why: string[];
}

/** Zusatz-Kontext für die Bewertung. */
export interface ScoreContext {
  /** Gefühlte Temperatur des Tages in °C (gelernte Wetter-Vorlieben). */
  temp?: number;
}

export function outfitKey(garmentIds: string[]): string {
  return [...garmentIds].sort().join('+');
}

// ═══════════════════════════════════════════════════════════════════════════
// FARBREGELN
// Werte: +1 = sehr gute Kombination … −1 = beißt sich. Neutrale Farben
// (COLOR_INFO[x].neutral: Schwarz, Weiß, Creme, Beige, Camel, Braun, Grau,
// Navy, Denim, Khaki, Gold, Silber) passen grundsätzlich zu allem.
// ═══════════════════════════════════════════════════════════════════════════

/** Klassische, bewährte Paare (Bonus, wird in den Begründungen genannt). */
const CLASSIC_PAIRS: [ColorName, ColorName][] = [
  ['navy', 'white'],
  ['navy', 'beige'],
  ['navy', 'camel'],
  ['navy', 'cream'],
  ['navy', 'grey'],
  ['camel', 'white'],
  ['camel', 'cream'],
  ['camel', 'black'],
  ['black', 'white'],
  ['black', 'cream'],
  ['black', 'beige'],
  ['grey', 'white'],
  ['brown', 'cream'],
  ['brown', 'beige'],
  ['olive', 'beige'],
  ['olive', 'cream'],
  ['olive', 'camel'],
  ['olive', 'white'],
  ['burgundy', 'navy'],
  ['burgundy', 'grey'],
  ['burgundy', 'camel'],
  ['burgundy', 'beige'],
  ['lightblue', 'beige'],
  ['lightblue', 'navy'],
  ['lightblue', 'white'],
  ['lightblue', 'camel'],
  ['rose', 'grey'],
  ['rose', 'navy'],
  ['rose', 'cream'],
  ['denim', 'white'],
  ['denim', 'camel'],
  ['denim', 'grey'],
  ['denim', 'black'],
  ['red', 'navy'],
  ['red', 'denim'],
  ['red', 'black'],
  ['teal', 'camel'],
  ['teal', 'cream'],
  ['mustard', 'navy'],
  ['mustard', 'denim'],
  ['mustard', 'grey'],
  ['khaki', 'white'],
  ['khaki', 'navy'],
  ['blue', 'white'],
  ['yellow', 'navy'],
  ['yellow', 'grey'],
  ['pink', 'grey'],
  ['purple', 'grey'],
];

/** Gute, etwas mutigere Paare zweier Akzentfarben. */
const GOOD_ACCENT_PAIRS: [ColorName, ColorName][] = [
  ['burgundy', 'rose'],
  ['burgundy', 'olive'],
  ['burgundy', 'pink'],
  ['olive', 'mustard'],
  ['olive', 'rose'],
  ['teal', 'mustard'],
  ['teal', 'rose'],
  ['lightblue', 'rose'],
  ['lightblue', 'yellow'],
  ['blue', 'lightblue'],
  ['green', 'lightblue'],
];

/** Paare, die sich beißen (Abzug, stark gewichtet). */
const CLASH_PAIRS: [ColorName, ColorName][] = [
  ['red', 'pink'],
  ['red', 'orange'],
  ['red', 'purple'],
  ['red', 'green'],
  ['red', 'burgundy'],
  ['red', 'rose'],
  ['purple', 'orange'],
  ['purple', 'yellow'],
  ['purple', 'mustard'],
  ['pink', 'orange'],
  ['pink', 'mustard'],
  ['pink', 'green'],
  ['orange', 'teal'],
  ['orange', 'mustard'],
  ['orange', 'rose'],
  ['green', 'blue'],
  ['green', 'teal'],
  ['green', 'purple'],
  ['yellow', 'mustard'],
  ['yellow', 'orange'],
  ['gold', 'silver'],
];

/** Nur bei formellen Anlässen (Business, Festlich, Ausgehen) unerwünscht. */
const FORMAL_CLASH_PAIRS: [ColorName, ColorName][] = [
  ['brown', 'black'],
  ['navy', 'black'],
];

/** Farbgruppen für „Ton in Ton“ (alle Hauptteile innerhalb einer Gruppe). */
const TONE_GROUPS: { label: string; colors: ColorName[]; mono?: boolean }[] = [
  { label: t('Beige- und Brauntönen'), colors: ['cream', 'beige', 'camel', 'brown', 'khaki', 'gold'] },
  { label: t('Blautönen'), colors: ['navy', 'blue', 'lightblue', 'denim'] },
  { label: t('Rottönen'), colors: ['red', 'burgundy', 'pink', 'rose'] },
  { label: t('Grüntönen'), colors: ['green', 'olive', 'khaki', 'teal'] },
  { label: t('Schwarz, Weiß und Grau'), colors: ['black', 'white', 'grey', 'silver'], mono: true },
];

/** Punktwerte der Farbregeln (siehe colorPairScore). */
const PAIR_SCORE = {
  classic: 1,
  goodAccent: 0.55,
  sameFamily: 0.7,
  neutralNeutral: 0.5,
  neutralAccent: 0.4,
  clash: -1,
  formalClash: -0.6,
  /** Rückfall für zwei nicht gelistete Akzentfarben, nach Farbtonabstand. */
  hueAnalogous: 0.25,
  hueComplementary: 0.05,
  hueOther: -0.35,
} as const;

/** Muster, die als „stark gemustert“ gelten (Streifen und „other“ sind ruhiger). */
const STRONG_PATTERNS: Pattern[] = ['floral', 'checked', 'print', 'dotted'];

// ── Tabellen → schnelle Nachschlage-Strukturen ─────────────────────────────
const toSet = (pairs: [ColorName, ColorName][]) => new Set(pairs.map(([a, b]) => pairKey(a, b)));
const CLASSIC_SET = toSet(CLASSIC_PAIRS);
const GOOD_SET = toSet(GOOD_ACCENT_PAIRS);
const CLASH_SET = toSet(CLASH_PAIRS);
const FORMAL_CLASH_SET = toSet(FORMAL_CLASH_PAIRS);

const isNeutral = (c: ColorName) => COLOR_INFO[c].neutral;

function hueDistance(a: ColorName, b: ColorName): number {
  const ha = hexToHsl(COLOR_INFO[a].hex).h;
  const hb = hexToHsl(COLOR_INFO[b].hex).h;
  const d = Math.abs(ha - hb) % 360;
  return d > 180 ? 360 - d : d;
}

/** true, wenn das Paar in der Klassiker-Tabelle steht. */
export function isClassicPair(a: ColorName, b: ColorName): boolean {
  return CLASSIC_SET.has(pairKey(a, b));
}

/**
 * Harmonie zweier Farbfamilien, −1 … +1. Symmetrisch.
 * Reihenfolge der Regeln: Clash > Klassiker > gleiche Familie > gute Akzentpaare >
 * neutrale Farben > Farbton-Rückfall.
 */
export function colorPairScore(a: ColorName, b: ColorName, context?: { formal?: boolean }): number {
  const key = pairKey(a, b);
  if (CLASH_SET.has(key)) return PAIR_SCORE.clash;
  if (context?.formal && FORMAL_CLASH_SET.has(key)) return PAIR_SCORE.formalClash;
  if (CLASSIC_SET.has(key)) return PAIR_SCORE.classic;
  if (a === b) return isNeutral(a) ? PAIR_SCORE.neutralNeutral : PAIR_SCORE.sameFamily;
  if (GOOD_SET.has(key)) return PAIR_SCORE.goodAccent;
  const na = isNeutral(a);
  const nb = isNeutral(b);
  if (na && nb) return PAIR_SCORE.neutralNeutral;
  if (na || nb) return PAIR_SCORE.neutralAccent;
  const d = hueDistance(a, b);
  if (d <= 35) return PAIR_SCORE.hueAnalogous;
  if (d >= 150) return PAIR_SCORE.hueComplementary;
  return PAIR_SCORE.hueOther;
}

// ═══════════════════════════════════════════════════════════════════════════
// BEWERTUNG
// ═══════════════════════════════════════════════════════════════════════════

/** Begrenzung der gelernten Gewichte – eine einzelne Bewertung darf nicht dominieren. */
export const PREF_LIMIT = 3;
const BIAS_LIMIT = 1;

const CORE: Category[] = ['tops', 'bottoms', 'dresses', 'outerwear'];
/** Gewicht eines Teils in der Farbbewertung. */
const CATEGORY_COLOR_WEIGHT: Record<Category, number> = {
  tops: 1,
  bottoms: 1,
  dresses: 1,
  outerwear: 0.85,
  shoes: 0.6,
  bags: 0.5,
  jewelry: 0.35,
  accessories: 0.45,
};

/** Tasche, Schmuck und Accessoire: Beiwerk, zählt nicht für Ton-in-Ton, Muster und Formalitäts-Stimmigkeit. */
const isExtra = (g: Garment) => g.category === 'accessories' || g.category === 'bags' || g.category === 'jewelry';

const toRule = (occasion: OccasionId | OccasionRule, customs?: readonly CustomOccasion[]): OccasionRule =>
  typeof occasion === 'string' ? resolveOccasion(occasion, customs) : occasion;

/** Größe einer Tasche: Angabe am Teil, sonst Schätzung aus der Art. */
export function bagSizeOf(g: Pick<Garment, 'bagSize' | 'subcategory' | 'name'>): BagSize {
  if (g.bagSize) return g.bagSize;
  const t = `${g.subcategory} ${g.name}`.toLowerCase();
  if (/clutch|abendtasche|minibag|mini bag|micro|pochette|handytasche/.test(t)) return 'mini';
  if (/shopper|tote|rucksack|weekender|reisetasche|sporttasche|aktentasche|laptop|beutel|korbtasche|strandtasche/.test(t)) return 'large';
  if (/umhänge|crossbody|schultertasche|gürteltasche|bauchtasche|baguette|saddle/.test(t)) return 'small';
  return 'medium';
}

const BAG_SIZE_INDEX: Record<BagSize, number> = { mini: 0, small: 1, medium: 2, large: 3 };
/** Abstand der Taschengröße zu den für den Anlass passenden Größen (0 = passt). */
function bagSizeDistance(size: BagSize, rule: OccasionRule): number {
  if (!rule.bagSizes.length) return 0;
  return Math.min(...rule.bagSizes.map((s) => Math.abs(BAG_SIZE_INDEX[s] - BAG_SIZE_INDEX[size])));
}

const DAY_MS = 86_400_000;
function daysBetween(fromIso: string, toIso: string): number {
  const p = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  return Math.round((p(toIso) - p(fromIso)) / DAY_MS);
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Gewichtete Farbliste: Hauptfarbe 1, Nebenfarben höchstens 0.4. */
function weightedColors(g: Garment): { name: ColorName; w: number }[] {
  if (!g.colors.length) return [];
  return g.colors.slice(0, 3).map((c, i) => ({ name: c.name, w: i === 0 ? 1 : Math.min(0.4, Math.max(0.15, c.share)) }));
}
const mainColor = (g: Garment): ColorName | undefined => g.colors[0]?.name;

function targetRange(rule: OccasionRule, prefs: StylePrefs): [number, number] {
  const [lo, hi] = rule.formality;
  const bias = prefs.formalityBias[rule.id] ?? 0;
  return [lo + bias, hi + bias];
}

function distanceToRange(v: number, [lo, hi]: [number, number]): number {
  return v < lo ? lo - v : v > hi ? v - hi : 0;
}

interface Reason {
  text: string;
  priority: number;
  /** Sagt nichts über dieses Outfit im Besonderen und steht deshalb hinter den übrigen Gründen. */
  general?: boolean;
}

/**
 * Bewertet ein konkretes Outfit (0..100) und liefert Titel und Begründungen.
 * `today` (YYYY-MM-DD) steuert die Frische-Logik; Standard: heute.
 */
export function scoreOutfit(
  items: Garment[],
  occasion: OccasionId | OccasionRule,
  prefs: StylePrefs,
  today?: string,
  ctx: ScoreContext = {},
): OutfitScore {
  const day = today ?? isoDate();
  const rule = toRule(occasion);
  const formal = rule.formal;
  const occLabel = rule.label;
  const reasons: Reason[] = [];
  let pts = 74;

  if (!items.length) return { score: 0, reasons: [], title: t('Outfit'), why: [] };

  // ── 1. Farbharmonie über alle Teil-Paare ───────────────────────────────
  let harmonySum = 0;
  let harmonyW = 0;
  let worstMain = 1;
  let bestClassic: [ColorName, ColorName] | undefined;
  for (let i = 0; i < items.length; i++) {
    const ci = weightedColors(items[i]);
    for (let j = i + 1; j < items.length; j++) {
      const cj = weightedColors(items[j]);
      const gw = CATEGORY_COLOR_WEIGHT[items[i].category] * CATEGORY_COLOR_WEIGHT[items[j].category];
      for (const a of ci) {
        for (const b of cj) {
          const s = colorPairScore(a.name, b.name, { formal });
          const w = gw * a.w * b.w;
          harmonySum += s * w;
          harmonyW += w;
          if (a.w === 1 && b.w === 1) {
            if (s < worstMain && CATEGORY_COLOR_WEIGHT[items[i].category] * CATEGORY_COLOR_WEIGHT[items[j].category] >= 0.5)
              worstMain = s;
            if (a.name !== b.name && isClassicPair(a.name, b.name) && !bestClassic) {
              // Klassiker mit Akzentfarbe sind aussagekräftiger als Schwarz/Weiß.
              bestClassic = [a.name, b.name];
            } else if (
              a.name !== b.name &&
              isClassicPair(a.name, b.name) &&
              bestClassic &&
              isNeutral(bestClassic[0]) &&
              isNeutral(bestClassic[1]) &&
              (!isNeutral(a.name) || !isNeutral(b.name))
            ) {
              bestClassic = [a.name, b.name];
            }
          }
        }
      }
    }
  }
  const harmony = harmonyW ? harmonySum / harmonyW : 0.5;
  pts += (harmony - 0.5) * 28; // Harmonie 0.5 (neutral+neutral) ≈ ±0
  if (worstMain <= -0.99) pts -= 10; // ein echter Farb-Clash zwischen Hauptfarben
  else if (worstMain < 0) pts -= 4;
  if (bestClassic) {
    const [a, b] = bestClassic;
    reasons.push({
      text: t('{colorA} und {colorB}: klassische Kombination', { colorA: COLOR_INFO[a].label, colorB: COLOR_INFO[b].label }),
      priority: isNeutral(a) && isNeutral(b) ? 6 : 9,
    });
  }

  // ── 2. Akzentfarben zählen (max. zwei Familien) ───────────────────────
  const accents = new Set<ColorName>();
  for (const g of items) {
    g.colors.forEach((c, i) => {
      if (!isNeutral(c.name) && (i === 0 || c.share >= 0.3)) accents.add(c.name);
    });
  }
  if (accents.size > 2) pts -= 8 * (accents.size - 2);

  // ── 3. Ton in Ton ─────────────────────────────────────────────────────
  const tonalItems = items.filter((g) => !isExtra(g));
  const tonalMains = tonalItems.map(mainColor).filter((c): c is ColorName => !!c);
  let tonal: (typeof TONE_GROUPS)[number] | undefined;
  if (tonalMains.length >= 2) {
    tonal = TONE_GROUPS.find((grp) => tonalMains.every((c) => grp.colors.includes(c)));
    if (tonal && !tonal.mono) {
      pts += 5;
      reasons.push({ text: t('Ton in Ton in {tones}', { tones: tonal.label }), priority: 8 });
    } else if (tonal?.mono) {
      pts += 2;
    }
  }

  // ── 4. Muster: höchstens ein stark gemustertes Teil ───────────────────
  const patterned = items.filter((g) => !isExtra(g) && STRONG_PATTERNS.includes(g.pattern));
  if (patterned.length > 1) {
    pts -= 12 * (patterned.length - 1);
  } else if (patterned.length === 1) {
    const others = items.filter((g) => g !== patterned[0] && !isExtra(g));
    const calm = others.every((g) => g.pattern === 'solid' && (!mainColor(g) || isNeutral(mainColor(g)!)));
    if (calm) {
      pts += 3;
      reasons.push({ text: t('Ein Musterteil, ruhig ergänzt'), priority: 5 });
    }
  }

  // ── 5. Schuhe & Accessoire greifen eine Farbe auf ─────────────────────
  const coreItems = items.filter((g) => CORE.includes(g.category));
  const coreColors = new Set(coreItems.flatMap((g) => g.colors.map((c) => c.name)));
  for (const cat of ['shoes', 'accessories'] as Category[]) {
    const g = items.find((x) => x.category === cat);
    const mc = g && mainColor(g);
    if (!mc) continue;
    if (coreColors.has(mc)) {
      pts += cat === 'shoes' ? 3 : 1;
      const color = COLOR_INFO[mc].label;
      const text =
        cat === 'shoes'
          ? t('Schuhe greifen {color} wieder auf', { color })
          : t('Accessoire greift {color} wieder auf', { color });
      reasons.push({ text, priority: isNeutral(mc) ? 3 : 6 });
    }
  }

  // ── 5b. Tasche: Farbe (zu den Schuhen, zum Outfit oder als einziger Akzent) und Größe ──
  const bag = items.find((g) => g.category === 'bags');
  const bagColor = bag && mainColor(bag);
  if (bag) {
    const shoes = items.find((g) => g.category === 'shoes');
    const shoeColor = shoes && mainColor(shoes);
    const otherAccents = new Set<ColorName>();
    for (const g of items) {
      if (g === bag) continue;
      const mc = mainColor(g);
      if (mc && !isNeutral(mc)) otherAccents.add(mc);
    }
    if (bagColor && shoeColor && bagColor === shoeColor) {
      pts += 3;
      reasons.push({ text: t('Tasche passend zu den Schuhen'), priority: 6.2 });
    } else if (bagColor && coreColors.has(bagColor)) {
      pts += 2;
      reasons.push({ text: t('Tasche greift {color} wieder auf', { color: COLOR_INFO[bagColor].label }), priority: isNeutral(bagColor) ? 3.2 : 6.1 });
    } else if (bagColor && isNeutral(bagColor)) {
      pts += 1;
    } else if (bagColor && otherAccents.size === 0) {
      pts += 1.5;
      reasons.push({ text: t('Tasche in {color} als Farbakzent', { color: COLOR_INFO[bagColor].label }), priority: 5.8 });
    } else if (bagColor) {
      pts -= 3;
    }
    const sizeOff = bagSizeDistance(bagSizeOf(bag), rule);
    if (sizeOff === 0 && rule.bagSizes.length) {
      pts += 1.5;
      reasons.push({ text: t('Taschengröße passt zu {occasion}', { occasion: occLabel }), priority: 3.5 });
    } else {
      pts -= sizeOff * 3;
    }
  }

  // ── 6. Formalität: Stimmigkeit und Anlass ─────────────────────────────
  const formalItems = items.filter((g) => !isExtra(g));
  const fs = (formalItems.length ? formalItems : items).map((g) => g.formality);
  const spread = Math.max(...fs) - Math.min(...fs);
  if (spread > 1) pts -= 5 * (spread - 1);
  const coreF = coreItems.length ? coreItems.map((g) => g.formality) : fs;
  const meanF = coreF.reduce((a, b) => a + b, 0) / coreF.length;
  const dist = distanceToRange(meanF, targetRange(rule, prefs));
  pts -= dist * 7;

  // ── 7. Anlass: Tags der Teile, Ausschlüsse und Wünsche ────────────────
  const mismatches = formalItems.filter((g) => !matchesOccasion(g, rule)).length;
  pts -= mismatches * 3;
  // Ausgeschlossene Teile („keine Jogginghose“) kommen in Vorschlägen gar nicht vor; hier
  // zählt der Abzug für frei zusammengestellte Outfits.
  const excluded = rule.excludeTerms.length ? items.filter((g) => isExcluded(g, rule)).length : 0;
  pts -= excluded * 25;
  if (rule.muted) pts -= items.filter((g) => !isMuted(g)).length * 12;
  if (rule.preferTerms.length) {
    const wanted = formalItems.filter((g) => matchesAnyTerm(g, rule.preferTerms)).length;
    if (wanted) {
      pts += Math.min(5, wanted * 2.5);
      reasons.push({ text: t('Wie für {occasion} gewünscht', { occasion: occLabel }), priority: 7.5 });
    }
  }
  if (mismatches === 0 && dist < 0.5) {
    pts += 3;
    reasons.push({ text: t('Passt zu {occasion}', { occasion: occLabel }), priority: 7, general: true });
  } else if (dist < 0.5) {
    reasons.push({ text: t('Stimmig für {occasion}', { occasion: occLabel }), priority: 4, general: true });
  }

  // ── 8. Frische: kürzlich getragen / lange nicht getragen / Favoriten ──
  let longUnworn = false;
  for (const g of items) {
    if (g.lastWornAt) {
      const d = daysBetween(g.lastWornAt, day);
      if (d <= 1) pts -= repeatCost(g);
      else if (d <= 3) pts -= repeatCost(g) / 2;
      else if (d >= 30 && CORE.includes(g.category)) {
        pts += 1.5;
        longUnworn = true;
      }
    }
  }
  if (longUnworn) reasons.push({ text: t('Lange nicht getragen'), priority: 6.5 });
  const favs = items.filter((g) => g.favorite).length;
  if (favs) {
    pts += Math.min(4, favs * 2);
    reasons.push({ text: t('Mit deinem Lieblingsteil'), priority: 5.5 });
  }

  // ── 9. Gelerntes Stilprofil ───────────────────────────────────────────
  const prefPts = preferencePoints(items, prefs);
  const occPts = occasionPoints(items, rule.id, prefs);
  const colPts = colorPoints(coreItems.length ? coreItems : items, prefs);
  const tmpPts = ctx.temp == null ? 0 : tempPoints(items, ctx.temp, prefs);
  pts += prefPts + occPts + colPts + tmpPts;
  if (prefPts + colPts >= 2.5) reasons.push({ text: t('Passt zu deinem Stil'), priority: 8.5, general: true });
  if (occPts >= 2) reasons.push({ text: t('Trägst du gern zu {occasion}', { occasion: occLabel }), priority: 8.2 });
  if (tmpPts >= 1.5) reasons.push({ text: t('So ziehst du dich bei diesem Wetter gern an'), priority: 7.8 });

  // ── Fallback-Begründungen ─────────────────────────────────────────────
  if (accents.size === 0) reasons.push({ text: t('Neutrale Basis, leicht kombinierbar'), priority: 4.5 });
  else if (accents.size === 1 && !bestClassic)
    reasons.push({ text: t('{color} als Farbakzent', { color: COLOR_INFO[[...accents][0]].label }), priority: 4 });

  const score = Math.round(clamp(pts, 0, 100));
  const title = rule.muted ? t('Ruhig & schlicht') : outfitTitle(items, accents, tonal, patterned.length, bestClassic);
  const why = reasons
    .sort((a, b) => Number(!!a.general) - Number(!!b.general) || b.priority - a.priority)
    .map((r) => r.text)
    .filter((t, i, arr) => arr.indexOf(t) === i);
  return { score, reasons: why.slice(0, 3), title, why };
}

function outfitTitle(
  items: Garment[],
  accents: Set<ColorName>,
  tonal: (typeof TONE_GROUPS)[number] | undefined,
  patternCount: number,
  classic: [ColorName, ColorName] | undefined,
): string {
  if (patternCount === 1) return t('Muster im Mittelpunkt');
  if (tonal && !tonal.mono) return t('Ton in Ton');
  if (tonal?.mono) return t('Monochrom');
  if (accents.size === 0) return items.some((g) => g.category === 'dresses') ? t('Schlicht & elegant') : t('Ruhig und neutral');
  if (accents.size === 1) return t('Klassisch mit Akzent');
  if (classic && (!isNeutral(classic[0]) || !isNeutral(classic[1]))) return t('Farbenfroh kombiniert');
  return t('Mutiger Farbmix');
}

/** Hauptfarb-Paare zwischen verschiedenen Teilen (für Präferenzen). */
function mainColorPairs(items: Garment[]): string[] {
  const keys = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const a = mainColor(items[i]);
    if (!a) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = mainColor(items[j]);
      if (b) keys.add(pairKey(a, b));
    }
  }
  return [...keys];
}

function preferencePoints(items: Garment[], prefs: StylePrefs): number {
  let gSum = 0;
  for (const g of items) gSum += prefs.garment[g.id] ?? 0;
  let cSum = 0;
  for (const k of mainColorPairs(items)) cSum += prefs.colorPair[k] ?? 0;
  let tSum = 0;
  let tN = 0;
  for (const g of items) {
    for (const t of g.styleTags) {
      tSum += prefs.styleTag[t] ?? 0;
      tN++;
    }
  }
  return clamp(gSum * 3, -10, 8) + clamp(cSum * 4, -15, 8) + clamp(tN ? (tSum / tN) * 6 : 0, -8, 6);
}

/** Gelernt je Anlass: Teile, die sie für diesen Anlass gern wählt. */
function occasionPoints(items: Garment[], occasion: OccasionId, prefs: StylePrefs): number {
  const map = prefs.occasionGarment?.[occasion];
  if (!map) return 0;
  let sum = 0;
  for (const g of items) sum += map[g.id] ?? 0;
  return clamp(sum * 2.5, -8, 6);
}

/** Gelernte Einzelfarben (Hauptfarbe der Kernteile), u. a. aus dem Stil-Quiz. */
function colorPoints(core: Garment[], prefs: StylePrefs): number {
  const map = prefs.color;
  if (!map || !core.length) return 0;
  let sum = 0;
  for (const g of core) {
    const c = mainColor(g);
    if (c) sum += map[c] ?? 0;
  }
  return clamp((sum / core.length) * 4, -6, 4);
}

/** Ab so vielen getragenen Tagen mit bekanntem Wetter zählt die Temperatur eines Teils. */
const TEMP_MIN_N = 3;

/** Gelernte Wetter-Vorlieben: Teile, die sie bei ähnlicher Temperatur oft trägt (bzw. nie bei so einer). */
function tempPoints(items: Garment[], temp: number, prefs: StylePrefs): number {
  const map = prefs.tempWorn;
  if (!map) return 0;
  let plus = 0;
  let minus = 0;
  for (const g of items) {
    if (isExtra(g)) continue;
    const st = map[g.id];
    if (!st || st.n < TEMP_MIN_N) continue;
    const d = Math.abs(temp - st.mean);
    if (d <= 4) plus += 1;
    else if (d >= 10) minus += 3;
  }
  return Math.min(3, plus) - Math.min(9, minus);
}

/**
 * Was die App für dieses Outfit von ihr gelernt hat, als kurze Sätze (stärkstes zuerst, höchstens vier).
 * Nur für „Warum dieser Vorschlag?“, daher außerhalb der heißen Bewertungsschleife.
 */
export function learnedHints(items: Garment[], occasion: OccasionRule, prefs: StylePrefs, temp?: number): string[] {
  const out: { text: string; w: number }[] = [];
  const occMap = prefs.occasionGarment?.[occasion.id];
  for (const g of items) {
    const occ = occMap?.[g.id] ?? 0;
    const own = prefs.garment[g.id] ?? 0;
    if (occ >= 0.8) out.push({ text: t('{name} trägst du gern zu {occasion}', { name: g.name, occasion: occasion.label }), w: occ + 0.3 });
    else if (own >= 1) out.push({ text: t('{name} wählst du oft', { name: g.name }), w: own });
    const st = temp == null ? undefined : prefs.tempWorn?.[g.id];
    if (st && st.n >= TEMP_MIN_N && Math.abs(temp! - st.mean) <= 4 && !isExtra(g))
      out.push({ text: t('{name} trägst du oft bei etwa {temp} °C', { name: g.name, temp: Math.round(st.mean) }), w: 1.2 + st.n / 10 });
  }
  for (const k of mainColorPairs(items)) {
    const w = prefs.colorPair[k] ?? 0;
    if (w < 0.8) continue;
    const [a, b] = k.split('|') as [ColorName, ColorName];
    if (COLOR_INFO[a] && COLOR_INFO[b]) out.push({ text: t('{a} mit {b} gefällt dir', { a: COLOR_INFO[a].label, b: COLOR_INFO[b].label }), w });
  }
  const colors = new Set(items.filter((g) => !isExtra(g)).map(mainColor).filter((c): c is ColorName => !!c));
  for (const c of colors) {
    const w = prefs.color?.[c] ?? 0;
    if (w >= 0.8 && COLOR_INFO[c]) out.push({ text: t('{color} gehört zu deinen Lieblingsfarben', { color: COLOR_INFO[c].label }), w: w * 0.9 });
  }
  const tags = new Map<string, number>();
  for (const g of items) for (const tag of g.styleTags) tags.set(styleLabel(tag), Math.max(tags.get(styleLabel(tag)) ?? 0, prefs.styleTag[tag] ?? 0));
  for (const [label, w] of tags) if (w >= 0.8) out.push({ text: t('Dein Stil: {style}', { style: label }), w: w * 0.8 });
  return out
    .sort((a, b) => b.w - a.w)
    .map((x) => x.text)
    .filter((x, i, arr) => arr.indexOf(x) === i)
    .slice(0, 4);
}

// ═══════════════════════════════════════════════════════════════════════════
// VORSCHLÄGE
// ═══════════════════════════════════════════════════════════════════════════

/** Kleiner deterministischer Zufallsgenerator (mulberry32). */
function prng(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Kandidaten-Deckel je Kategorie. */
const CAP: Record<Category, number> = { tops: 14, bottoms: 14, dresses: 12, outerwear: 5, shoes: 8, bags: 6, jewelry: 5, accessories: 5 };
/** Mindestanzahl, unter der der Anlass-Filter gelockert wird. */
const MIN_CANDIDATES: Record<Category, number> = { tops: 3, bottoms: 3, dresses: 2, outerwear: 1, shoes: 2, bags: 1, jewelry: 1, accessories: 1 };
/** Anzahl Basen (Oberteil+Unterteil / Kleid), die vollständig ausgebaut werden. */
const BASE_POOL = 60;

function emptyBuckets(): Record<Category, Garment[]> {
  return { tops: [], bottoms: [], dresses: [], outerwear: [], shoes: [], bags: [], jewelry: [], accessories: [] };
}

function bucketize(garments: Garment[]): Record<Category, Garment[]> {
  const b = emptyBuckets();
  for (const g of garments) b[g.category]?.push(g);
  return b;
}

function canFormBase(b: Record<Category, Garment[]>): boolean {
  return (b.tops.length > 0 && b.bottoms.length > 0) || b.dresses.length > 0;
}

/** Filtert nach Anlass, lockert bei zu wenigen Kandidaten auf den Formalitätsbereich. */
function filterByOccasion(
  list: Garment[],
  cat: Category,
  rule: OccasionRule,
  range: [number, number],
): Garment[] {
  // Ausschlüsse des Anlasses gelten hart, auch wenn dadurch wenig übrig bleibt.
  if (rule.excludeTerms.length) list = list.filter((g) => !isExcluded(g, rule));
  if (rule.muted) {
    const dark = cat === 'shoes' ? list.filter(isDarkShoe) : [];
    const muted = dark.length ? dark : list.filter(isMuted);
    // Ohne gedecktes Oberteil, Hose oder Schuhe ginge gar kein Outfit; alles andere bleibt dann lieber weg.
    if (muted.length || !['tops', 'bottoms', 'shoes'].includes(cat)) list = muted;
  }
  const strict = list.filter((g) => matchesOccasion(g, rule));
  if (strict.length >= MIN_CANDIDATES[cat]) return strict;
  const relaxed = list.filter((g) => !matchesOccasion(g, rule) && distanceToRange(g.formality, range) <= 1);
  const out = [...strict, ...relaxed];
  if (cat === 'accessories' || cat === 'jewelry') return strict; // Accessoires und Schmuck nur, wenn sie zum Anlass getaggt sind
  if (cat === 'bags') return rule.relaxed ? strict : out;
  if (out.length >= MIN_CANDIDATES[cat] || cat === 'outerwear') return out;
  // Letzte Stufe: alles, was es gibt (die Bewertung bestraft unpassende Teile).
  return list;
}

/** Einzelbewertung eines Teils für die Vorauswahl je Kategorie. */
function garmentPreScore(
  g: Garment,
  rule: OccasionRule,
  range: [number, number],
  prefs: StylePrefs,
  today: string,
  lastSuggested?: Readonly<Record<string, string>>,
): number {
  let s = 0;
  if (matchesOccasion(g, rule)) s += 3;
  if (rule.preferTerms.length && matchesAnyTerm(g, rule.preferTerms)) s += 2;
  s -= distanceToRange(g.formality, range) * 2.5;
  if (g.lastWornAt) {
    const d = daysBetween(g.lastWornAt, today);
    if (d <= 1) s -= (repeatCost(g) * 3) / 7;
    else if (d <= 3) s -= (repeatCost(g) * 3) / 14;
    else if (d >= 120) s += 1.5;
    else if (d >= 60) s += 1;
    else if (d >= 30) s += 0.5;
  } else {
    s += 0.3;
  }
  // Rotation: Teile, die lange in keinem Vorschlag waren, rücken nach vorn.
  if (lastSuggested) {
    const shown = lastSuggested[g.id];
    const d = shown ? daysBetween(shown, today) : 999;
    if (d >= 28) s += 1.2;
    else if (d >= 14) s += 0.6;
  }
  if (g.favorite) s += 1;
  s += (prefs.garment[g.id] ?? 0) * 1.2;
  s += (prefs.occasionGarment?.[rule.id]?.[g.id] ?? 0) * 1.5;
  const mc = mainColor(g);
  if (mc && !isExtra(g)) s += (prefs.color?.[mc] ?? 0) * 0.8;
  if (g.styleTags.length) {
    s += (g.styleTags.reduce((a, t) => a + (prefs.styleTag[t] ?? 0), 0) / g.styleTags.length) * 1.5;
  }
  return s;
}

export type OuterMode = 'required' | 'optional' | 'none';
function outerwearMode(season: Season, rule: OccasionRule): OuterMode {
  if (rule.relaxed) return season === 'winter' ? 'optional' : 'none';
  if (season === 'autumn' || season === 'winter') return 'required';
  if (rule.id === 'business' || rule.id === 'business_casual' || rule.includes.includes('business') || season === 'spring') return 'optional';
  return 'none';
}

/**
 * Jacken-Regel bei bekanntem Wetter. Gemütliche/sportliche Anlässe (Zuhause, Sport) machen aus
 * „Pflicht“ nur „optional“ – dort entscheidet die Bewertung.
 */
function weatherOuterMode(outer: OuterMode, rule: OccasionRule): OuterMode {
  return rule.relaxed && outer === 'required' ? 'optional' : outer;
}

/** Offene Schuhe, die bei Regen unpraktisch sind (Begriffe wie bei Anlass-Ausschlüssen). */
export const RAIN_UNSUITABLE_SHOES = ['sandalen', 'espadrille', 'pantolette', 'mule', 'peeptoe', 'peep-toe', 'slingback'];
/** Abzug in der Schuhauswahl bei Regen: weich, offene Schuhe kommen nur, wenn nichts anderes da ist. */
const RAIN_SHOE_PENALTY = 12;

interface Candidate {
  items: Garment[];
  key: string;
  result: OutfitScore;
  rank: number;
}

/**
 * Abzug, wenn ein Teil erst gestern an war: Hemd und Shirt voll, Jeans und Strick halb, alles ohne Wäsche
 * (Schuhe, Tasche) kaum. Mehrfach vorhanden und noch ein Exemplar sauber: wie Sakko. Sakko und Mantel dürfen am nächsten Tag wieder dabei sein, aber nicht in jedem Vorschlag.
 */
function repeatCost(g: Garment): number {
  const wears = wearsPerWash(g);
  if (Number.isFinite(wears)) return quantityOf(g) > 1 ? 7 : wears === 1 ? 14 : 8;
  return isExtra(g) || g.category === 'shoes' ? 2 : 7;
}

/** So viele Teile je Kategorie kommen notfalls aus der Wäsche, wenn für den Anlass sonst nichts da ist. */
const LAUNDRY_RESCUE = 2;

/**
 * Bestand ohne Wäsche. Ist jedes zum Anlass passende Oberteil bzw. jede Hose in der Wäsche, bleiben die am
 * längsten nicht getragenen dabei: lieber das Businesshemd, das wohl bald sauber ist, als ein Hoodie im Büro.
 */
function withoutLaundry(garments: Garment[], off: ReadonlySet<string>, opts: SuggestOptions): Garment[] {
  const rule = toRule(opts.occasion, opts.customOccasions);
  const season = opts.weather?.season ?? opts.season ?? seasonOf(parseIso(opts.today ?? isoDate()));
  const fits = (g: Garment) =>
    !g.archivedAt && matchesOccasion(g, rule) && !isExcluded(g, rule) && (!g.seasons.length || g.seasons.includes(season));
  const back = new Set<string>(opts.anchorGarmentId ? [opts.anchorGarmentId] : []);
  for (const cat of ['tops', 'bottoms'] as const) {
    const fitting = garments.filter((g) => g.category === cat && fits(g));
    if (fitting.some((g) => !off.has(g.id))) continue;
    for (const g of [...fitting].sort(byLikelyClean).slice(0, LAUNDRY_RESCUE)) back.add(g.id);
  }
  return garments.filter((g) => !off.has(g.id) || back.has(g.id));
}

export function suggestOutfits(garments: Garment[], prefs: StylePrefs, opts: SuggestOptions): OutfitSuggestion[] {
  const off = opts.unavailableIds;
  if (!off?.size) return suggestForWeather(garments, prefs, opts);
  const count = opts.count ?? 6;
  const list = suggestForWeather(withoutLaundry(garments, off, opts), prefs, opts);
  // Kleiner Schrank: lieber etwas aus der Wäsche zeigen (die Karte weist darauf hin) als fast nichts.
  const enough = Math.min(count, 3);
  if (list.length >= enough) return list;
  const keys = new Set(list.map((s) => s.key));
  return [...list, ...suggestForWeather(garments, prefs, opts).filter((s) => !keys.has(s.key))].slice(0, enough);
}

function suggestForWeather(garments: Garment[], prefs: StylePrefs, opts: SuggestOptions): OutfitSuggestion[] {
  const list = buildSuggestions(garments, prefs, opts);
  const count = opts.count ?? 6;
  if (!opts.weather || list.length >= count) return list;
  // Rückfall: Passt zu wenig zum Wetter, mit Vorschlägen ohne Wetter auffüllen – nie weniger
  // Vorschläge als ohne Wetter. Die wetterpassenden bleiben vorn.
  const plain = buildSuggestions(garments, prefs, { ...opts, weather: undefined });
  const keys = new Set(list.map((s) => s.key));
  return [...list, ...plain.filter((s) => !keys.has(s.key))].slice(0, Math.max(count, list.length));
}

function buildSuggestions(garments: Garment[], prefs: StylePrefs, opts: SuggestOptions): OutfitSuggestion[] {
  const count = opts.count ?? 6;
  // Aussortierte Teile sind aus der Rotation.
  garments = garments.filter((g) => !g.archivedAt);
  if (count <= 0 || !garments.length) return [];
  const occasion = toRule(opts.occasion, opts.customOccasions);
  const bagMode = opts.bagMode ?? 'preferred';
  const today = opts.today ?? isoDate();
  const season = opts.weather?.season ?? opts.season ?? seasonOf(parseIso(today));
  const rainy = !!opts.weather?.rain;
  const ctx: ScoreContext = { temp: opts.weather?.temp };
  const exclude = new Set(opts.excludeKeys ?? []);
  const rand = prng((opts.seed ?? 1) * 2654435761);
  const range = targetRange(occasion, prefs);
  const anchor = opts.anchorGarmentId ? garments.find((g) => g.id === opts.anchorGarmentId) : undefined;

  // 1. Jahreszeit-Filter (mit Rückfall auf alle Teile).
  const inSeason = garments.filter((g) => !g.seasons.length || g.seasons.includes(season));
  let source = bucketize(inSeason);
  if (!canFormBase(source)) source = bucketize(garments);
  else {
    // Kategorien, die in der Saison leer sind, aus dem Gesamtbestand auffüllen (z. B. Schuhe).
    const all = bucketize(garments);
    if (!source.shoes.length) source.shoes = all.shoes;
  }

  // 2. Anlass-Filter + Vorauswahl je Kategorie.
  const pools = emptyBuckets();
  const jitter = new Map<string, number>();
  for (const cat of Object.keys(pools) as Category[]) {
    const filtered = filterByOccasion(source[cat], cat, occasion, range);
    const scored = filtered.map((g) => {
      const j = rand();
      jitter.set(g.id, j);
      return { g, s: garmentPreScore(g, occasion, range, prefs, today, opts.lastSuggested) + j * 1.5 };
    });
    scored.sort((a, b) => b.s - a.s);
    pools[cat] = scored.slice(0, CAP[cat]).map((x) => x.g);
  }

  // Anker erzwingen.
  if (anchor) {
    if (anchor.category === 'tops') {
      pools.tops = [anchor];
      pools.dresses = [];
    } else if (anchor.category === 'bottoms') {
      pools.bottoms = [anchor];
      pools.dresses = [];
    } else if (anchor.category === 'dresses') {
      pools.dresses = [anchor];
      pools.tops = [];
      pools.bottoms = [];
    } else {
      pools[anchor.category] = [anchor];
    }
    if (pools.tops.length === 0 && anchor.category === 'bottoms') pools.tops = bucketize(garments).tops.slice(0, CAP.tops);
    if (pools.bottoms.length === 0 && anchor.category === 'tops')
      pools.bottoms = bucketize(garments).bottoms.slice(0, CAP.bottoms);
  }

  // 3. Basen bilden und grob bewerten.
  const bases: Garment[][] = [];
  for (const t of pools.tops) for (const b of pools.bottoms) bases.push([t, b]);
  for (const d of pools.dresses) bases.push([d]);
  if (!bases.length) return [];
  const rankedBases = bases
    .map((items) => ({ items, s: scoreOutfit(items, occasion, prefs, today, ctx).score + rand() * 4 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, BASE_POOL);

  const allPools = pools;
  const oMode =
    anchor?.category === 'outerwear'
      ? 'required'
      : opts.weather
        ? weatherOuterMode(opts.weather.outer, occasion)
        : outerwearMode(season, occasion);
  const forceAccessory = anchor?.category === 'accessories';
  const forceJewelry = anchor?.category === 'jewelry';
  const forceBag = anchor?.category === 'bags';
  const candidates: Candidate[] = [];

  // Gibt es weniger Basen als gewünschte Vorschläge (ein einziges Kleid, „Outfit mit diesem Teil“),
  // entstehen weitere Runden mit anderen Schuhen, Jacken und Taschen.
  const rounds = rankedBases.length >= count ? 1 : Math.min(count, Math.ceil(count / rankedBases.length) + 1);
  const usedExtras = new Map<Garment[], Set<string>>();
  const fresh = (list: Garment[], banned: Set<string>) => {
    const rest = list.filter((x) => !banned.has(x.id) || x.id === anchor?.id);
    return rest.length ? rest : list;
  };
  const builtKeys = new Set<string>();

  for (let round = 0; round < rounds; round++) {
    for (const { items: base } of rankedBases) {
      const banned = usedExtras.get(base) ?? new Set<string>();
      usedExtras.set(base, banned);
      const pools = {
        ...allPools,
        shoes: fresh(allPools.shoes, banned),
        outerwear: fresh(allPools.outerwear, banned),
        bags: fresh(allPools.bags, banned),
      };
      // Schuhe: Pflicht, wenn vorhanden.
      let best = base;
      let bestScore = scoreOutfit(base, occasion, prefs, today, ctx);
      if (pools.shoes.length) {
        let sBest: Garment[] | undefined;
        let sScore: OutfitScore | undefined;
        let sPenalty = 0;
        for (const s of pools.shoes) {
          const it = [...base, s];
          const r = scoreOutfit(it, occasion, prefs, today, ctx);
          // Regen: offene Schuhe nur, wenn nichts anderes passt (ohne Regen ist der Abzug 0).
          const penalty = rainy && matchesAnyTerm(s, RAIN_UNSUITABLE_SHOES) ? RAIN_SHOE_PENALTY : 0;
          if (!sScore || r.score + (jitter.get(s.id) ?? 0) - penalty > sScore.score - sPenalty) {
            sPenalty = penalty;
            sBest = it;
            sScore = r;
          }
        }
        best = sBest!;
        bestScore = sScore!;
      }
      // Jacke/Mantel je nach Saison und Anlass.
      if (oMode !== 'none' && pools.outerwear.length) {
        let oBest: Garment[] | undefined;
        let oScore: OutfitScore | undefined;
        for (const o of pools.outerwear) {
          const it = [...best, o];
          const r = scoreOutfit(it, occasion, prefs, today, ctx);
          if (!oScore || r.score > oScore.score) {
            oBest = it;
            oScore = r;
          }
        }
        if (oBest && oScore && (oMode === 'required' || oScore.score >= bestScore.score - 1)) {
          best = oBest;
          bestScore = oScore;
        }
      }
      // Tasche: farblich und in der Größe passend zum Anlass.
      if (pools.bags.length && (bagMode !== 'none' || forceBag)) {
        let gBest: Garment[] | undefined;
        let gScore: OutfitScore | undefined;
        let gRank = -Infinity;
        for (const g of pools.bags) {
          const it = [...best, g];
          const r = scoreOutfit(it, occasion, prefs, today, ctx);
          const rank = r.score + (jitter.get(g.id) ?? 0);
          if (rank > gRank) {
            gBest = it;
            gScore = r;
            gRank = rank;
          }
        }
        const tagged = gBest ? matchesOccasion(gBest[gBest.length - 1], occasion) : false;
        const take =
          forceBag ||
          (bagMode === 'preferred' ? gScore!.score >= bestScore.score - 4 : tagged && gScore!.score > bestScore.score);
        if (gBest && gScore && take) {
          best = gBest;
          bestScore = gScore;
        }
      }
      // Höchstens ein Schmuckstück, nur wenn es das Outfit aufwertet.
      if (pools.jewelry.length) {
        let jBest: Garment[] | undefined;
        let jScore: OutfitScore | undefined;
        for (const j of pools.jewelry) {
          const it = [...best, j];
          const r = scoreOutfit(it, occasion, prefs, today, ctx);
          if (!jScore || r.score > jScore.score) {
            jBest = it;
            jScore = r;
          }
        }
        if (jBest && jScore && (forceJewelry || jScore.score > bestScore.score + 1)) {
          best = jBest;
          bestScore = jScore;
        }
      }
      // Höchstens ein Accessoire, nur wenn es nicht schadet.
      if (pools.accessories.length) {
        let aBest: Garment[] | undefined;
        let aScore: OutfitScore | undefined;
        for (const a of pools.accessories) {
          const it = [...best, a];
          const r = scoreOutfit(it, occasion, prefs, today, ctx);
          if (!aScore || r.score > aScore.score) {
            aBest = it;
            aScore = r;
          }
        }
        if (aBest && aScore && (forceAccessory || aScore.score > bestScore.score + 1)) {
          best = aBest;
          bestScore = aScore;
        }
      }
      const key = outfitKey(best.map((g) => g.id));
      for (const x of best) if (x.category === 'shoes' || x.category === 'outerwear' || x.category === 'bags') banned.add(x.id);
      if (exclude.has(key) || builtKeys.has(key)) continue;
      builtKeys.add(key);
      candidates.push({ items: best, key, result: bestScore, rank: bestScore.score + rand() * 3 });
    }
  }

  // 4. Gierige, abwechslungsreiche Auswahl.
  const chosen: Candidate[] = [];
  const used = new Map<string, number>();
  const seen = new Set<string>();
  const anchorId = anchor?.id;
  const reusePenalty = (c: Candidate) => {
    let p = 0;
    for (const g of c.items) {
      if (g.id === anchorId) continue;
      const n = used.get(g.id) ?? 0;
      if (!n) continue;
      const w =
        g.category === 'tops' || g.category === 'bottoms' || g.category === 'dresses'
          ? 9
          : g.category === 'shoes' || g.category === 'outerwear'
            ? 3
            : 2;
      p += w * n;
    }
    return p;
  };
  while (chosen.length < count) {
    let bestIdx = -1;
    let bestVal = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (seen.has(c.key)) continue;
      const v = c.rank - reusePenalty(c);
      if (v > bestVal) {
        bestVal = v;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    const c = candidates[bestIdx];
    seen.add(c.key);
    chosen.push(c);
    for (const g of c.items) used.set(g.id, (used.get(g.id) ?? 0) + 1);
  }

  // 5. Ladenhüter zurück in die Rotation: Enthält kein Vorschlag eines der lange nicht
  //    getragenen Teile, ersetzt der beste passende Kandidat den schwächsten Vorschlag.
  const rescue = new Set(opts.rescueIds ?? []);
  const rescued = new Set<string>();
  const hasRescue = (c: Candidate) => c.items.some((g) => rescue.has(g.id));
  if (rescue.size && chosen.length) {
    const present = chosen.find(hasRescue);
    if (present) rescued.add(present.key);
    else if (chosen.length >= 3) {
      const weakest = chosen.reduce((a, b) => (b.result.score < a.result.score ? b : a));
      const pick = candidates
        .filter((c) => !seen.has(c.key) && hasRescue(c) && c.result.score >= weakest.result.score - 8)
        .sort((a, b) => b.result.score - a.result.score)[0];
      if (pick) {
        chosen[chosen.indexOf(weakest)] = pick;
        rescued.add(pick.key);
      }
    }
  }

  return chosen
    .map((c) => ({
      key: c.key,
      garmentIds: sortForDisplay(c.items).map((g) => g.id),
      occasion: occasion.id,
      score: c.result.score,
      reasons: rescued.has(c.key) ? [t('Holt einen Ladenhüter zurück'), ...c.result.reasons].slice(0, 3) : c.result.reasons,
      title: c.result.title,
      why: rescued.has(c.key) ? [t('Holt einen Ladenhüter zurück'), ...c.result.why] : c.result.why,
      learned: learnedHints(c.items, occasion, prefs, ctx.temp),
    }))
    .sort((a, b) => b.score - a.score);
}

const DISPLAY_ORDER: Category[] = ['outerwear', 'tops', 'dresses', 'bottoms', 'shoes', 'bags', 'jewelry', 'accessories'];
/** Reihenfolge der Teile in der Anzeige (Jacke, Oberteil … Accessoire). */
export function sortForDisplay(items: Garment[]): Garment[] {
  return [...items].sort((a, b) => DISPLAY_ORDER.indexOf(a.category) - DISPLAY_ORDER.indexOf(b.category));
}

function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

// ═══════════════════════════════════════════════════════════════════════════
// LERNEN AUS FEEDBACK
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Schrittweiten je Bewertung. „Getragen“ zählt stärker als „gefällt mir“.
 * `occ` = Gewicht des Teils für den Anlass, `color` = Hauptfarben der Kernteile.
 */
const FEEDBACK_DELTA = {
  worn: { garment: 0.6, pair: 0.4, tag: 0.25, occ: 0.6, color: 0.2 },
  like: { garment: 0.4, pair: 0.3, tag: 0.18, occ: 0.4, color: 0.15 },
  dislike: {
    colors: { garment: -0.1, pair: -0.8, tag: 0, occ: 0, color: -0.35 },
    style: { garment: -0.3, pair: -0.1, tag: -0.45, occ: -0.1, color: -0.05 },
    occasion: { garment: -0.1, pair: 0, tag: 0, occ: -0.5, color: 0 },
    other: { garment: -0.2, pair: -0.15, tag: -0.1, occ: -0.1, color: -0.05 },
  },
} as const;
const BIAS_STEP = 0.25;
/** Halbwertszeit des Gelernten: alter Geschmack verblasst langsam, neuer zählt mehr. */
export const PREF_HALF_LIFE_DAYS = 120;
/** Der Temperatur-Mittelwert eines Teils folgt den letzten etwa zehn Trage-Tagen. */
export const TEMP_MEMORY = 10;
/** Abstand der Stände für „Was sich verändert hat“. */
const SNAPSHOT_EVERY_DAYS = 30;
const SNAPSHOT_KEEP = 3;

const round3 = (v: number) => Math.round(v * 1000) / 1000;

function bump(map: Record<string, number>, keys: Iterable<string>, delta: number): Record<string, number> {
  if (!delta) return map;
  const out = { ...map };
  for (const k of keys) {
    const v = clamp((out[k] ?? 0) + delta, -PREF_LIMIT, PREF_LIMIT);
    if (Math.abs(v) < 1e-6) delete out[k];
    else out[k] = round3(v);
  }
  return out;
}

function scale<K extends string>(map: Partial<Record<K, number>>, f: number): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  for (const [k, v] of Object.entries(map) as [K, number][]) {
    const next = round3(v * f);
    if (Math.abs(next) >= 0.01) out[k] = next;
  }
  return out;
}

/**
 * Langsames Vergessen: alle Gewichte schrumpfen mit der Halbwertszeit seit der letzten Änderung.
 * Unter einem Tag Abstand passiert nichts (sonst fressen Rundungen das Vergessen auf).
 */
export function decayPrefs(prefs: StylePrefs, now: number): StylePrefs {
  if (prefs.updatedAt == null) return { ...prefs, updatedAt: now };
  const gap = now - prefs.updatedAt;
  if (gap < DAY_MS) return prefs;
  const f = Math.pow(0.5, gap / (PREF_HALF_LIFE_DAYS * DAY_MS));
  const occasionGarment: StylePrefs['occasionGarment'] = {};
  for (const [occ, map] of Object.entries(prefs.occasionGarment ?? {})) {
    const next = scale(map ?? {}, f) as Record<string, number>;
    if (Object.keys(next).length) occasionGarment[occ as OccasionId] = next;
  }
  return {
    ...prefs,
    garment: scale(prefs.garment, f) as Record<string, number>,
    colorPair: scale(prefs.colorPair, f) as Record<string, number>,
    styleTag: scale(prefs.styleTag, f) as Record<string, number>,
    color: scale(prefs.color ?? {}, f) as Record<string, number>,
    formalityBias: scale(prefs.formalityBias, f),
    occasionGarment,
    updatedAt: now,
  };
}

/** Etwa monatlich den Stand merken (vor der Änderung), höchstens drei Stände. */
function withSnapshot(prefs: StylePrefs, now: number): StylePrefs {
  if (!prefs.feedbackCount) return prefs;
  const history = prefs.history ?? [];
  const last = history[history.length - 1];
  if (last && now - last.at < SNAPSHOT_EVERY_DAYS * DAY_MS) return prefs;
  const snap = { at: now, styleTag: prefs.styleTag, color: prefs.color ?? {} };
  return { ...prefs, history: [...history, snap].slice(-SNAPSHOT_KEEP) };
}

function learnTemp(map: Record<string, TempStat>, ids: readonly string[], temp: number, sign: 1 | -1): Record<string, TempStat> {
  const out = { ...map };
  for (const id of ids) {
    const st = out[id];
    if (sign > 0) {
      const n = Math.min((st?.n ?? 0) + 1, TEMP_MEMORY);
      const mean = st ? st.mean + (temp - st.mean) / n : temp;
      out[id] = { n, mean: Math.round(mean * 10) / 10 };
    } else if (st) {
      // Zurücknehmen (gelöschter Eintrag): Mittelwert ohne diese Temperatur.
      if (st.n <= 1) delete out[id];
      else out[id] = { n: st.n - 1, mean: Math.round(((st.mean * st.n - temp) / (st.n - 1)) * 10) / 10 };
    }
  }
  return out;
}

/**
 * Wendet eine Bewertung auf das Stilprofil an und liefert ein NEUES Profil.
 * `sign = -1` nimmt eine frühere Bewertung zurück (z. B. gelöschter Tagebuch-Eintrag).
 */
export function applyFeedback(
  prefs: StylePrefs,
  feedback: OutfitFeedback,
  garments: Garment[],
  customOccasions: readonly CustomOccasion[] = [],
  sign: 1 | -1 = 1,
): StylePrefs {
  if (sign > 0) prefs = withSnapshot(decayPrefs(prefs, feedback.at), feedback.at);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const items = feedback.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  const base =
    feedback.verdict === 'dislike' ? FEEDBACK_DELTA.dislike[feedback.reason ?? 'other'] : FEEDBACK_DELTA[feedback.verdict];
  const delta = {
    garment: base.garment * sign,
    pair: base.pair * sign,
    tag: base.tag * sign,
    occ: base.occ * sign,
    color: base.color * sign,
  };

  const tags = new Set(items.flatMap((g) => g.styleTags));
  const core = items.filter((g) => !isExtra(g));
  let formalityBias = prefs.formalityBias;
  if (feedback.verdict === 'dislike' && feedback.reason === 'occasion' && feedback.occasion && items.length) {
    const occ = feedback.occasion;
    const mean = core.reduce((a, g) => a + g.formality, 0) / (core.length || 1);
    const [lo, hi] = resolveOccasion(occ, customOccasions).formality;
    const mid = (lo + hi) / 2;
    // Zu schick → lässiger wünschen, zu lässig → schicker wünschen.
    const step = sign * (mean >= hi ? -BIAS_STEP : mean <= lo ? BIAS_STEP : mean > mid ? -BIAS_STEP / 2 : BIAS_STEP / 2);
    const next = clamp((prefs.formalityBias[occ] ?? 0) + step, -BIAS_LIMIT, BIAS_LIMIT);
    formalityBias = { ...prefs.formalityBias, [occ]: round3(next) };
  }

  let occasionGarment = prefs.occasionGarment;
  if (feedback.occasion && delta.occ) {
    const next = bump(prefs.occasionGarment?.[feedback.occasion] ?? {}, feedback.garmentIds, delta.occ);
    occasionGarment = { ...prefs.occasionGarment, [feedback.occasion]: next };
  }

  const colors = new Set(core.map(mainColor).filter((c): c is ColorName => !!c));
  let tempWorn = prefs.tempWorn;
  if (feedback.verdict === 'worn' && feedback.temp != null && Number.isFinite(feedback.temp))
    tempWorn = learnTemp(prefs.tempWorn ?? {}, feedback.garmentIds, feedback.temp, sign);

  return {
    ...prefs,
    garment: bump(prefs.garment, feedback.garmentIds, delta.garment),
    colorPair: bump(prefs.colorPair, mainColorPairs(items), delta.pair),
    styleTag: bump(prefs.styleTag, tags, delta.tag),
    color: bump(prefs.color ?? {}, colors, delta.color),
    formalityBias,
    occasionGarment,
    tempWorn,
    feedbackCount: Math.max(0, prefs.feedbackCount + sign),
  };
}

/** Ziel für „Weniger davon“. */
export interface LessTarget {
  kind: 'garment' | 'pair' | 'tag' | 'color';
  key: string;
  /** Kurz für den Chip (steht unter „Weniger davon“). */
  label: string;
  /** Ganzer Satz für Screenreader. */
  a11y: string;
}

const LESS_STEP: Record<LessTarget['kind'], number> = { garment: -1, pair: -0.8, tag: -0.8, color: -0.8 };

/** „Weniger davon“: ein gezielter, deutlicher Abzug im Stilprofil. */
export function lessOf(prefs: StylePrefs, target: Pick<LessTarget, 'kind' | 'key'>, now: number): StylePrefs {
  const p = withSnapshot(decayPrefs(prefs, now), now);
  const d = LESS_STEP[target.kind];
  const keys = [target.key];
  return {
    ...p,
    garment: target.kind === 'garment' ? bump(p.garment, keys, d) : p.garment,
    colorPair: target.kind === 'pair' ? bump(p.colorPair, keys, d) : p.colorPair,
    styleTag: target.kind === 'tag' ? bump(p.styleTag, keys, d) : p.styleTag,
    color: target.kind === 'color' ? bump(p.color ?? {}, keys, d) : p.color,
    feedbackCount: p.feedbackCount + 1,
  };
}

/** Auswahl für „Weniger davon“ zu einem Outfit: jedes Kernteil, die auffälligste Farbkombi, die Stil-Wörter. */
export function lessTargets(items: Garment[]): LessTarget[] {
  const out: LessTarget[] = [];
  for (const g of sortForDisplay(items)) {
    if (isExtra(g)) continue;
    out.push({ kind: 'garment', key: g.id, label: g.name, a11y: t('Weniger mit „{name}“', { name: g.name }) });
  }
  const core = items.filter((g) => !isExtra(g));
  const pairs = mainColorPairs(core).filter((k) => {
    const [a, b] = k.split('|') as [ColorName, ColorName];
    return a !== b && COLOR_INFO[a] && COLOR_INFO[b];
  });
  // Auffälligste Kombi: möglichst mit einer bunten Farbe.
  const pair = pairs.find((k) => k.split('|').some((c) => !COLOR_INFO[c as ColorName].neutral)) ?? pairs[0];
  if (pair) {
    const [a, b] = pair.split('|') as [ColorName, ColorName];
    const label = t('{a} mit {b}', { a: COLOR_INFO[a].label, b: COLOR_INFO[b].label });
    out.push({ kind: 'pair', key: pair, label, a11y: t('Weniger {a} mit {b}', { a: COLOR_INFO[a].label, b: COLOR_INFO[b].label }) });
  }
  const tagCount = new Map<string, number>();
  for (const g of core) for (const tag of g.styleTags) tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
  const seen = new Set<string>();
  for (const [tag] of [...tagCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const label = styleLabel(tag);
    if (seen.has(label)) continue;
    seen.add(label);
    out.push({ kind: 'tag', key: tag, label, a11y: t('Weniger {style}', { style: label }) });
    if (seen.size >= 1) break;
  }
  return out;
}

/** Liefert einen deutschen Hinweis, falls für Vorschläge Teile fehlen, sonst null. */
export function missingForOutfits(garments: Garment[]): string | null {
  const b = bucketize(garments);
  if (canFormBase(b)) return null;
  if (!garments.length)
    return t('Füge zuerst Kleidungsstücke hinzu: mindestens ein Oberteil und eine Hose oder einen Rock – oder ein Kleid.');
  if (b.tops.length && !b.bottoms.length)
    return t('Für Outfits fehlt noch eine Hose oder ein Rock (oder ein Kleid). Füge eines hinzu.');
  if (b.bottoms.length && !b.tops.length) return t('Für Outfits fehlt noch ein Oberteil (oder ein Kleid). Füge eines hinzu.');
  return t('Für Outfits brauchst du mindestens ein Oberteil und eine Hose oder einen Rock – oder ein Kleid.');
}

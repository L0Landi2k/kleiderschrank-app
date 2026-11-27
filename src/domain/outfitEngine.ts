import { COLOR_INFO, OCCASION_INFO, isoDate, seasonOf } from './catalog';
import { hexToHsl, pairKey } from './color';
import type {
  Category,
  ColorName,
  Garment,
  Occasion,
  OutfitFeedback,
  OutfitSuggestion,
  Pattern,
  Season,
  StylePrefs,
} from './types';

/**
 * Outfit-Engine: reine Funktionen ohne UI- oder Speicherzugriff.
 *
 * Ablauf von `suggestOutfits`:
 *  1. Kandidaten je Kategorie nach Jahreszeit und Anlass filtern (mit Lockerung, wenn zu wenige).
 *  2. Jedes Teil einzeln vorbewerten und je Kategorie nur die besten behalten (Deckel gegen
 *     kombinatorische Explosion bei 200–300 Teilen).
 *  3. Basis bilden (Oberteil + Unterteil oder Kleid), die besten Basen mit Schuhen, Jacke
 *     und höchstens einem Accessoire ergänzen.
 *  4. Gierige Auswahl mit Abzug für wiederholte Hauptteile → abwechslungsreiche Liste.
 *
 * Alle Farbregeln stehen gesammelt im Abschnitt „FARBREGELN“ und sind bewusst als
 * lesbare Tabellen gehalten, damit sie fachlich überprüft und angepasst werden können.
 */

export interface SuggestOptions {
  occasion: Occasion;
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
  /** Startwert für reproduzierbare Variation. */
  seed?: number;
}

export interface OutfitScore {
  score: number;
  reasons: string[];
  title: string;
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
  { label: 'Beige- und Brauntönen', colors: ['cream', 'beige', 'camel', 'brown', 'khaki', 'gold'] },
  { label: 'Blautönen', colors: ['navy', 'blue', 'lightblue', 'denim'] },
  { label: 'Rottönen', colors: ['red', 'burgundy', 'pink', 'rose'] },
  { label: 'Grüntönen', colors: ['green', 'olive', 'khaki', 'teal'] },
  { label: 'Schwarz, Weiß und Grau', colors: ['black', 'white', 'grey', 'silver'], mono: true },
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

const FORMAL_OCCASIONS: Occasion[] = ['business', 'festive', 'evening'];
const CORE: Category[] = ['tops', 'bottoms', 'dresses', 'outerwear'];
/** Gewicht eines Teils in der Farbbewertung. */
const CATEGORY_COLOR_WEIGHT: Record<Category, number> = {
  tops: 1,
  bottoms: 1,
  dresses: 1,
  outerwear: 0.85,
  shoes: 0.6,
  accessories: 0.45,
};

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

function targetRange(occasion: Occasion, prefs: StylePrefs): [number, number] {
  const [lo, hi] = OCCASION_INFO[occasion].formality;
  const bias = prefs.formalityBias[occasion] ?? 0;
  return [lo + bias, hi + bias];
}

function distanceToRange(v: number, [lo, hi]: [number, number]): number {
  return v < lo ? lo - v : v > hi ? v - hi : 0;
}

interface Reason {
  text: string;
  priority: number;
}

/**
 * Bewertet ein konkretes Outfit (0..100) und liefert Titel und Begründungen.
 * `today` (YYYY-MM-DD) steuert die Frische-Logik; Standard: heute.
 */
export function scoreOutfit(items: Garment[], occasion: Occasion, prefs: StylePrefs, today?: string): OutfitScore {
  const day = today ?? isoDate();
  const formal = FORMAL_OCCASIONS.includes(occasion);
  const occLabel = OCCASION_INFO[occasion].label;
  const reasons: Reason[] = [];
  let pts = 74;

  if (!items.length) return { score: 0, reasons: [], title: 'Outfit' };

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
      text: `${COLOR_INFO[a].label} und ${COLOR_INFO[b].label}: klassische Kombination`,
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
  const tonalItems = items.filter((g) => g.category !== 'accessories');
  const tonalMains = tonalItems.map(mainColor).filter((c): c is ColorName => !!c);
  let tonal: (typeof TONE_GROUPS)[number] | undefined;
  if (tonalMains.length >= 2) {
    tonal = TONE_GROUPS.find((grp) => tonalMains.every((c) => grp.colors.includes(c)));
    if (tonal && !tonal.mono) {
      pts += 5;
      reasons.push({ text: `Ton in Ton in ${tonal.label}`, priority: 8 });
    } else if (tonal?.mono) {
      pts += 2;
    }
  }

  // ── 4. Muster: höchstens ein stark gemustertes Teil ───────────────────
  const patterned = items.filter((g) => g.category !== 'accessories' && STRONG_PATTERNS.includes(g.pattern));
  if (patterned.length > 1) {
    pts -= 12 * (patterned.length - 1);
  } else if (patterned.length === 1) {
    const others = items.filter((g) => g !== patterned[0] && g.category !== 'accessories');
    const calm = others.every((g) => g.pattern === 'solid' && (!mainColor(g) || isNeutral(mainColor(g)!)));
    if (calm) {
      pts += 3;
      reasons.push({ text: 'Ein Musterteil, ruhig ergänzt', priority: 5 });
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
      const label = cat === 'shoes' ? 'Schuhe greifen' : 'Accessoire greift';
      reasons.push({ text: `${label} ${COLOR_INFO[mc].label} wieder auf`, priority: isNeutral(mc) ? 3 : 6 });
    }
  }

  // ── 6. Formalität: Stimmigkeit und Anlass ─────────────────────────────
  const formalItems = items.filter((g) => g.category !== 'accessories');
  const fs = formalItems.map((g) => g.formality);
  const spread = Math.max(...fs) - Math.min(...fs);
  if (spread > 1) pts -= 5 * (spread - 1);
  const coreF = coreItems.length ? coreItems.map((g) => g.formality) : fs;
  const meanF = coreF.reduce((a, b) => a + b, 0) / coreF.length;
  const dist = distanceToRange(meanF, targetRange(occasion, prefs));
  pts -= dist * 7;

  // ── 7. Anlass-Tags der Teile ──────────────────────────────────────────
  const mismatches = formalItems.filter((g) => !g.occasions.includes(occasion)).length;
  pts -= mismatches * 3;
  if (mismatches === 0 && dist < 0.5) {
    pts += 3;
    reasons.push({ text: `Passt zu ${occLabel}`, priority: 7 });
  } else if (dist < 0.5) {
    reasons.push({ text: `Stimmig für ${occLabel}`, priority: 4 });
  }

  // ── 8. Frische: kürzlich getragen / lange nicht getragen / Favoriten ──
  let longUnworn = false;
  for (const g of items) {
    if (g.lastWornAt) {
      const d = daysBetween(g.lastWornAt, day);
      if (d <= 1) pts -= g.category === 'accessories' || g.category === 'shoes' ? 2 : 14;
      else if (d <= 3) pts -= g.category === 'accessories' || g.category === 'shoes' ? 1 : 7;
      else if (d >= 30 && CORE.includes(g.category)) {
        pts += 1.5;
        longUnworn = true;
      }
    }
  }
  if (longUnworn) reasons.push({ text: 'Lange nicht getragen', priority: 6.5 });
  const favs = items.filter((g) => g.favorite).length;
  if (favs) {
    pts += Math.min(4, favs * 2);
    reasons.push({ text: 'Mit deinem Lieblingsteil', priority: 5.5 });
  }

  // ── 9. Gelerntes Stilprofil ───────────────────────────────────────────
  const prefPts = preferencePoints(items, prefs);
  pts += prefPts;
  if (prefPts >= 2.5) reasons.push({ text: 'Passt zu deinem Stil', priority: 8.5 });

  // ── Fallback-Begründungen ─────────────────────────────────────────────
  if (accents.size === 0) reasons.push({ text: 'Neutrale Basis, leicht kombinierbar', priority: 4.5 });
  else if (accents.size === 1 && !bestClassic)
    reasons.push({ text: `${COLOR_INFO[[...accents][0]].label} als Farbakzent`, priority: 4 });

  const score = Math.round(clamp(pts, 0, 100));
  const title = outfitTitle(items, accents, tonal, patterned.length, bestClassic);
  const top = reasons
    .sort((a, b) => b.priority - a.priority)
    .map((r) => r.text)
    .filter((t, i, arr) => arr.indexOf(t) === i)
    .slice(0, 3);
  return { score, reasons: top, title };
}

function outfitTitle(
  items: Garment[],
  accents: Set<ColorName>,
  tonal: (typeof TONE_GROUPS)[number] | undefined,
  patternCount: number,
  classic: [ColorName, ColorName] | undefined,
): string {
  if (patternCount === 1) return 'Muster im Mittelpunkt';
  if (tonal && !tonal.mono) return 'Ton in Ton';
  if (tonal?.mono) return 'Monochrom';
  if (accents.size === 0) return items.some((g) => g.category === 'dresses') ? 'Schlicht & elegant' : 'Neutral & clean';
  if (accents.size === 1) return 'Klassisch mit Akzent';
  if (classic && (!isNeutral(classic[0]) || !isNeutral(classic[1]))) return 'Farbenfroh kombiniert';
  return 'Mutiger Farbmix';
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
const CAP: Record<Category, number> = { tops: 14, bottoms: 14, dresses: 12, outerwear: 5, shoes: 8, accessories: 5 };
/** Mindestanzahl, unter der der Anlass-Filter gelockert wird. */
const MIN_CANDIDATES: Record<Category, number> = { tops: 3, bottoms: 3, dresses: 2, outerwear: 1, shoes: 2, accessories: 1 };
/** Anzahl Basen (Oberteil+Unterteil / Kleid), die vollständig ausgebaut werden. */
const BASE_POOL = 60;

function emptyBuckets(): Record<Category, Garment[]> {
  return { tops: [], bottoms: [], dresses: [], outerwear: [], shoes: [], accessories: [] };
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
  occasion: Occasion,
  range: [number, number],
): Garment[] {
  const strict = list.filter((g) => g.occasions.includes(occasion));
  if (strict.length >= MIN_CANDIDATES[cat]) return strict;
  const relaxed = list.filter((g) => !g.occasions.includes(occasion) && distanceToRange(g.formality, range) <= 1);
  const out = [...strict, ...relaxed];
  if (cat === 'accessories') return strict; // Accessoires nur, wenn sie zum Anlass getaggt sind
  if (out.length >= MIN_CANDIDATES[cat] || cat === 'outerwear') return out;
  // Letzte Stufe: alles, was es gibt (die Bewertung bestraft unpassende Teile).
  return list;
}

/** Einzelbewertung eines Teils für die Vorauswahl je Kategorie. */
function garmentPreScore(g: Garment, occasion: Occasion, range: [number, number], prefs: StylePrefs, today: string): number {
  let s = 0;
  if (g.occasions.includes(occasion)) s += 3;
  s -= distanceToRange(g.formality, range) * 2.5;
  if (g.lastWornAt) {
    const d = daysBetween(g.lastWornAt, today);
    if (d <= 1) s -= 6;
    else if (d <= 3) s -= 3;
    else if (d >= 30) s += 0.5;
  } else {
    s += 0.3;
  }
  if (g.favorite) s += 1;
  s += (prefs.garment[g.id] ?? 0) * 1.2;
  if (g.styleTags.length) {
    s += (g.styleTags.reduce((a, t) => a + (prefs.styleTag[t] ?? 0), 0) / g.styleTags.length) * 1.5;
  }
  return s;
}

type OuterMode = 'required' | 'optional' | 'none';
function outerwearMode(season: Season, occasion: Occasion): OuterMode {
  if (occasion === 'lounge' || occasion === 'sporty') return season === 'winter' ? 'optional' : 'none';
  if (season === 'autumn' || season === 'winter') return 'required';
  if (occasion === 'business' || occasion === 'business_casual' || season === 'spring') return 'optional';
  return 'none';
}

interface Candidate {
  items: Garment[];
  key: string;
  result: OutfitScore;
  rank: number;
}

export function suggestOutfits(garments: Garment[], prefs: StylePrefs, opts: SuggestOptions): OutfitSuggestion[] {
  const count = opts.count ?? 6;
  if (count <= 0 || !garments.length) return [];
  const occasion = opts.occasion;
  const today = opts.today ?? isoDate();
  const season = opts.season ?? seasonOf(parseIso(today));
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
      return { g, s: garmentPreScore(g, occasion, range, prefs, today) + j * 1.5 };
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
    .map((items) => ({ items, s: scoreOutfit(items, occasion, prefs, today).score + rand() * 4 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, BASE_POOL);

  const oMode = anchor?.category === 'outerwear' ? 'required' : outerwearMode(season, occasion);
  const forceAccessory = anchor?.category === 'accessories';
  const candidates: Candidate[] = [];

  for (const { items: base } of rankedBases) {
    // Schuhe: Pflicht, wenn vorhanden.
    let best = base;
    let bestScore = scoreOutfit(base, occasion, prefs, today);
    if (pools.shoes.length) {
      let sBest: Garment[] | undefined;
      let sScore: OutfitScore | undefined;
      for (const s of pools.shoes) {
        const it = [...base, s];
        const r = scoreOutfit(it, occasion, prefs, today);
        if (!sScore || r.score + (jitter.get(s.id) ?? 0) > sScore.score) {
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
        const r = scoreOutfit(it, occasion, prefs, today);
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
    // Höchstens ein Accessoire, nur wenn es nicht schadet.
    if (pools.accessories.length) {
      let aBest: Garment[] | undefined;
      let aScore: OutfitScore | undefined;
      for (const a of pools.accessories) {
        const it = [...best, a];
        const r = scoreOutfit(it, occasion, prefs, today);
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
    if (exclude.has(key)) continue;
    candidates.push({ items: best, key, result: bestScore, rank: bestScore.score + rand() * 3 });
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

  return chosen
    .map((c) => ({
      key: c.key,
      garmentIds: sortForDisplay(c.items).map((g) => g.id),
      occasion,
      score: c.result.score,
      reasons: c.result.reasons,
      title: c.result.title,
    }))
    .sort((a, b) => b.score - a.score);
}

const DISPLAY_ORDER: Category[] = ['outerwear', 'tops', 'dresses', 'bottoms', 'shoes', 'accessories'];
function sortForDisplay(items: Garment[]): Garment[] {
  return [...items].sort((a, b) => DISPLAY_ORDER.indexOf(a.category) - DISPLAY_ORDER.indexOf(b.category));
}

function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

// ═══════════════════════════════════════════════════════════════════════════
// LERNEN AUS FEEDBACK
// ═══════════════════════════════════════════════════════════════════════════

/** Schrittweiten je Bewertung. „Getragen“ zählt stärker als „gefällt mir“. */
const FEEDBACK_DELTA = {
  worn: { garment: 0.6, pair: 0.4, tag: 0.25 },
  like: { garment: 0.4, pair: 0.3, tag: 0.18 },
  dislike: {
    colors: { garment: -0.1, pair: -0.8, tag: 0 },
    style: { garment: -0.3, pair: -0.1, tag: -0.45 },
    occasion: { garment: -0.1, pair: 0, tag: 0 },
    other: { garment: -0.2, pair: -0.15, tag: -0.1 },
  },
} as const;
const BIAS_STEP = 0.25;

function bump(map: Record<string, number>, keys: Iterable<string>, delta: number): Record<string, number> {
  if (!delta) return map;
  const out = { ...map };
  for (const k of keys) {
    const v = clamp((out[k] ?? 0) + delta, -PREF_LIMIT, PREF_LIMIT);
    if (Math.abs(v) < 1e-6) delete out[k];
    else out[k] = Math.round(v * 1000) / 1000;
  }
  return out;
}

/** Wendet eine Bewertung auf das Stilprofil an und liefert ein NEUES Profil. */
export function applyFeedback(prefs: StylePrefs, feedback: OutfitFeedback, garments: Garment[]): StylePrefs {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const items = feedback.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  const delta =
    feedback.verdict === 'dislike' ? FEEDBACK_DELTA.dislike[feedback.reason ?? 'other'] : FEEDBACK_DELTA[feedback.verdict];

  const tags = new Set(items.flatMap((g) => g.styleTags));
  let formalityBias = prefs.formalityBias;
  if (feedback.verdict === 'dislike' && feedback.reason === 'occasion' && feedback.occasion && items.length) {
    const occ = feedback.occasion;
    const core = items.filter((g) => g.category !== 'accessories');
    const mean = core.reduce((a, g) => a + g.formality, 0) / (core.length || 1);
    const [lo, hi] = OCCASION_INFO[occ].formality;
    const mid = (lo + hi) / 2;
    // Zu schick → lässiger wünschen, zu lässig → schicker wünschen.
    const step = mean >= hi ? -BIAS_STEP : mean <= lo ? BIAS_STEP : mean > mid ? -BIAS_STEP / 2 : BIAS_STEP / 2;
    const next = clamp((prefs.formalityBias[occ] ?? 0) + step, -BIAS_LIMIT, BIAS_LIMIT);
    formalityBias = { ...prefs.formalityBias, [occ]: Math.round(next * 1000) / 1000 };
  }

  return {
    garment: bump(prefs.garment, feedback.garmentIds, delta.garment),
    colorPair: bump(prefs.colorPair, mainColorPairs(items), delta.pair),
    styleTag: bump(prefs.styleTag, tags, delta.tag),
    formalityBias,
    feedbackCount: prefs.feedbackCount + 1,
  };
}

/** Liefert einen deutschen Hinweis, falls für Vorschläge Teile fehlen, sonst null. */
export function missingForOutfits(garments: Garment[]): string | null {
  const b = bucketize(garments);
  if (canFormBase(b)) return null;
  if (!garments.length)
    return 'Füge zuerst Kleidungsstücke hinzu: mindestens ein Oberteil und eine Hose oder einen Rock – oder ein Kleid.';
  if (b.tops.length && !b.bottoms.length)
    return 'Für Outfits fehlt noch eine Hose oder ein Rock (oder ein Kleid). Füge eines hinzu.';
  if (b.bottoms.length && !b.tops.length) return 'Für Outfits fehlt noch ein Oberteil (oder ein Kleid). Füge eines hinzu.';
  return 'Für Outfits brauchst du mindestens ein Oberteil und eine Hose oder einen Rock – oder ein Kleid.';
}

import { COLOR_INFO } from './catalog';
import { decayPrefs, PREF_LIMIT } from './outfitEngine';
import { STYLE_WORDS, styleLabel, styleWordOf } from './styleWords';
import type { ColorName, Garment, OccasionId, StylePrefs, StyleQuizAnswers } from './types';

/**
 * Stilprofil für Menschen: Stil-Quiz als Startwert und die Übersicht „Dein Stil“.
 * Rein rechnerisch aus dem gelernten Profil (`StylePrefs`), ohne KI.
 */

const DAY_MS = 86_400_000;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round3 = (v: number) => Math.round(v * 1000) / 1000;

// ═══════════════════════════════════════════════════════════════════════════
// STIL-QUIZ
// ═══════════════════════════════════════════════════════════════════════════

const QUIZ_LIKE = 1.2;
const QUIZ_DISLIKE = -1.2;
const QUIZ_COLOR = 1;
const QUIZ_AVOID_COLOR = -1.2;
/** Alltag lässig/schick verschiebt die Formalität der Alltags-Anlässe. */
const QUIZ_EVERYDAY: Record<NonNullable<StyleQuizAnswers['everyday']>, Partial<Record<OccasionId, number>>> = {
  casual: { casual: -0.25, business_casual: -0.25 },
  mixed: {},
  smart: { casual: 0.5, business_casual: 0.25, date: 0.25 },
};

function add(map: Record<string, number>, keys: Iterable<string>, delta: number): Record<string, number> {
  const out = { ...map };
  for (const k of keys) {
    const v = round3(clamp((out[k] ?? 0) + delta, -PREF_LIMIT, PREF_LIMIT));
    if (Math.abs(v) < 1e-6) delete out[k];
    else out[k] = v;
  }
  return out;
}

function tagsOf(ids: readonly string[]): string[] {
  return [...new Set(ids.flatMap((id) => STYLE_WORDS.find((w) => w.id === id)?.tags ?? []))];
}

function applyQuiz(prefs: StylePrefs, a: StyleQuizAnswers, sign: 1 | -1): StylePrefs {
  let styleTag = add(prefs.styleTag, tagsOf(a.likes), QUIZ_LIKE * sign);
  styleTag = add(styleTag, tagsOf(a.dislikes), QUIZ_DISLIKE * sign);
  let color = add(prefs.color ?? {}, a.colors, QUIZ_COLOR * sign);
  color = add(color, a.avoidColors, QUIZ_AVOID_COLOR * sign);
  const formalityBias = { ...prefs.formalityBias };
  for (const [occ, d] of Object.entries(a.everyday ? QUIZ_EVERYDAY[a.everyday] : {}) as [OccasionId, number][]) {
    const v = round3(clamp((formalityBias[occ] ?? 0) + d * sign, -1, 1));
    if (Math.abs(v) < 1e-6) delete formalityBias[occ];
    else formalityBias[occ] = v;
  }
  return { ...prefs, styleTag, color, formalityBias };
}

/**
 * Startwerte aus dem Stil-Quiz einrechnen. Gab es schon ein Quiz, werden dessen Startwerte vorher
 * herausgerechnet (Wiederholen ersetzt, statt zu verdoppeln).
 */
export function seedFromQuiz(prefs: StylePrefs, answers: StyleQuizAnswers, previous?: StyleQuizAnswers): StylePrefs {
  const base = decayPrefs(prefs, answers.at);
  return applyQuiz(previous ? applyQuiz(base, previous, -1) : base, answers, 1);
}

// ═══════════════════════════════════════════════════════════════════════════
// „DEIN STIL“
// ═══════════════════════════════════════════════════════════════════════════

export interface StyleOverview {
  /** Wie sicher das Profil ist: neu (kaum Signale), lernt, sicher. */
  stage: 'new' | 'learning' | 'confident';
  signals: number;
  /** Bis zu drei Stil-Wörter (Anzeigenamen), stärkstes zuerst. */
  words: string[];
  /** Stil-Wörter, die sie meidet. */
  avoid: string[];
  colors: ColorName[];
  avoidColors: ColorName[];
  pairs: [ColorName, ColorName][];
  /** Am häufigsten gewählte Teile (IDs, nur aktive). */
  pieces: string[];
  /** Je Anlass: lieber schicker oder lässiger als üblich. */
  leanings: { occasion: OccasionId; lean: 'smarter' | 'casual' }[];
  /** Teile mit gelernter Wohlfühl-Temperatur. */
  weather: { garmentId: string; temp: number }[];
  /** Veränderung seit einem früheren Stand (mind. drei Wochen alt). */
  change?: { since: number; up: string[]; down: string[] };
}

/** Gewicht je Stil-Wort: Tags desselben Worts zusammengefasst (Maximum, nicht Summe). */
function wordScores(styleTag: Record<string, number>): Map<string, number> {
  const out = new Map<string, number>();
  for (const [tag, w] of Object.entries(styleTag)) {
    const label = styleWordOf(tag)?.label ?? styleLabel(tag);
    const cur = out.get(label);
    if (cur == null || Math.abs(w) > Math.abs(cur)) out.set(label, w);
  }
  return out;
}

function top<K>(entries: [K, number][], n: number, positive: boolean, min: number): K[] {
  return entries
    .filter(([, w]) => (positive ? w >= min : w <= -min))
    .sort((a, b) => (positive ? b[1] - a[1] : a[1] - b[1]))
    .slice(0, n)
    .map(([k]) => k);
}

const MIN_WORD = 0.4;
const MIN_COLOR = 0.4;

export function styleOverview(prefs: StylePrefs, garments: readonly Garment[], now: number): StyleOverview {
  const words = wordScores(prefs.styleTag);
  const active = new Set(garments.filter((g) => !g.archivedAt).map((g) => g.id));
  const colorEntries = Object.entries(prefs.color ?? {}).filter(([c]) => c in COLOR_INFO) as [ColorName, number][];

  // Lieblingsfarben: gelernt, sonst aus dem Getragenen (Hauptfarbe nach Trage-Häufigkeit).
  let colors = top(colorEntries, 4, true, MIN_COLOR);
  if (!colors.length) {
    const worn = new Map<ColorName, number>();
    for (const g of garments) {
      const c = g.colors[0]?.name;
      if (c && !g.archivedAt && g.wearCount > 0) worn.set(c, (worn.get(c) ?? 0) + g.wearCount);
    }
    colors = top([...worn], 4, true, 2);
  }

  const pairs = top(Object.entries(prefs.colorPair), 3, true, 0.5)
    .map((k) => k.split('|') as [ColorName, ColorName])
    .filter(([a, b]) => COLOR_INFO[a] && COLOR_INFO[b]);

  const pieces = top(
    Object.entries(prefs.garment).filter(([id]) => active.has(id)),
    6,
    true,
    0.5,
  );

  const leanings = (Object.entries(prefs.formalityBias) as [OccasionId, number][])
    .filter(([, b]) => Math.abs(b) >= 0.25)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 3)
    .map(([occasion, b]) => ({ occasion, lean: b > 0 ? ('smarter' as const) : ('casual' as const) }));

  const weather = Object.entries(prefs.tempWorn ?? {})
    .filter(([id, st]) => active.has(id) && st.n >= 3)
    .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([garmentId, st]) => ({ garmentId, temp: Math.round(st.mean) }))
    .sort((a, b) => a.temp - b.temp);

  // Veränderung: jüngster Stand, der mindestens drei Wochen alt ist.
  let change: StyleOverview['change'];
  const snap = [...(prefs.history ?? [])].reverse().find((h) => now - h.at >= 21 * DAY_MS);
  if (snap) {
    // Gleiches Vergessen auf beide Seiten, damit nur echte Verschiebungen zählen.
    const nowWords = wordScores(decayPrefs(prefs, now).styleTag);
    const before = wordScores(snap.styleTag);
    const labels = new Set([...nowWords.keys(), ...before.keys()]);
    const diffs: [string, number][] = [...labels].map((l) => [l, (nowWords.get(l) ?? 0) - (before.get(l) ?? 0)]);
    const up = top(diffs.filter(([l]) => (nowWords.get(l) ?? 0) > 0), 2, true, 0.4);
    const down = top(diffs, 2, false, 0.4);
    if (up.length || down.length) change = { since: snap.at, up, down };
  }

  const signals = prefs.feedbackCount;
  return {
    stage: signals < 5 && !words.size ? 'new' : signals < 20 ? 'learning' : 'confident',
    signals,
    words: top([...words], 3, true, MIN_WORD),
    avoid: top([...words], 3, false, MIN_WORD),
    colors,
    avoidColors: top(colorEntries, 3, false, MIN_COLOR),
    pairs,
    pieces,
    leanings,
    weather,
    change,
  };
}

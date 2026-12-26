import { COLOR_INFO } from './catalog';
import { paidFor } from './quantity';
import { addDays, daysBetween } from './rotation';
import type { ColorName, Garment, WearEntry } from './types';
import { t } from '../i18n';

/**
 * Gewohnheit und Auswertung: Trage-Serie, Wochenübersicht, Ziele und „Dein Schrank in Zahlen“.
 * Reine Rechnung aus Trage-Log und Bestand, ohne eigenen Speicher – nichts kann auseinanderlaufen.
 */

/** Ziele für die Trage-Serie (Tage in Folge). */
export const STREAK_GOALS = [3, 7, 14, 30, 60, 100, 200, 365] as const;
/** Ziele für die Größe des Schranks: Ab etwa 25 Teilen werden die Vorschläge richtig abwechslungsreich. */
export const WARDROBE_GOALS = [10, 25, 50, 100, 150, 250] as const;
/** Zeitraum für „genutzt“. */
export const USAGE_DAYS = 30;

export interface WeekDay {
  date: string;
  logged: boolean;
  today: boolean;
  future: boolean;
}

export interface Streak {
  /** Tage in Folge bis heute (oder bis gestern, solange heute noch offen ist). */
  current: number;
  longest: number;
  loggedToday: boolean;
  /** Serie läuft, aber heute fehlt noch der Eintrag. */
  atRisk: boolean;
  /** Nächstes Ziel und was bis dahin fehlt. */
  nextGoal: number;
  toGoal: number;
  /** Laufende Woche, Montag bis Sonntag. */
  week: WeekDay[];
  /** Tage mit Eintrag insgesamt. */
  daysLogged: number;
}

function weekdayMon(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return (new Date(y, m - 1, d).getDay() + 6) % 7;
}

export function nextGoal(value: number, goals: readonly number[]): number {
  return goals.find((g) => g > value) ?? goals[goals.length - 1];
}

export function wearStreak(wearLog: readonly Pick<WearEntry, 'date'>[], today: string): Streak {
  // Einträge in der Zukunft (verstellte Uhr) zählen nicht.
  const days = new Set(wearLog.map((w) => w.date).filter((d) => d <= today));
  const loggedToday = days.has(today);

  let current = 0;
  for (let d = loggedToday ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) current++;

  let longest = 0;
  let run = 0;
  let prev: string | undefined;
  for (const d of [...days].sort()) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = d;
  }

  const monday = addDays(today, -weekdayMon(today));
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    return { date, logged: days.has(date), today: date === today, future: date > today };
  });

  const goal = nextGoal(current, STREAK_GOALS);
  return {
    current,
    longest,
    loggedToday,
    atRisk: current > 0 && !loggedToday,
    nextGoal: goal,
    toGoal: Math.max(0, goal - current),
    week,
    daysLogged: days.size,
  };
}

/** Kurzer Satz zur Serie für die Karte auf „Heute“. */
export function streakMessage(s: Streak): string {
  if (s.loggedToday) {
    if (s.current === 1) return t('Der Anfang ist gemacht. Morgen wird daraus eine Serie.');
    if (s.toGoal === 0) return t('Stärker geht es kaum. Weiter so.');
    return s.toGoal === 1 ? t('Morgen erreichst du {nextGoal} Tage in Folge.', { nextGoal: s.nextGoal }) : t('Noch {toGoal} Tage bis {nextGoal} in Folge.', { toGoal: s.toGoal, nextGoal: s.nextGoal });
  }
  if (s.atRisk) return t('Trag ein, was du heute anhast, damit deine Serie weiterläuft.');
  if (s.longest > 1) return t('Dein Rekord liegt bei {longest} Tagen. Heute beginnt eine neue Serie.', { longest: s.longest });
  return t('Trag ein, was du heute anhast. So lernt die App deinen Stil und dein Schrank wird messbar.');
}

export interface Insights {
  /** Teile im Schrank (ohne Aussortiertes). */
  total: number;
  /** Davon in den letzten 30 Tagen getragen. */
  usedRecently: number;
  /** Anteil 0–1. */
  usage: number;
  neverWorn: number;
  /** Getragene Outfits insgesamt. */
  outfitsLogged: number;
  /** Summe aller Trage-Einsätze einzelner Teile. */
  wears: number;
  /** Durchschnittliche Kosten pro Tragen über alle Teile mit Preis, die getragen wurden. */
  costPerWear?: number;
  /** Meistgetragene Farbe (nach Einsätzen gewichtet). */
  topColor?: { name: ColorName; label: string; hex: string; share: number };
  /** Nächstes Ziel für die Schrankgröße. */
  sizeGoal: number;
}

type InsightFields = Pick<Garment, 'archivedAt' | 'lastWornAt' | 'wearCount' | 'price' | 'quantity' | 'colors'>;

export function wardrobeInsights(garments: readonly InsightFields[], wearLog: readonly Pick<WearEntry, 'date'>[], today: string): Insights {
  const active = garments.filter((g) => !g.archivedAt);
  const since = addDays(today, -USAGE_DAYS);
  const usedRecently = active.filter((g) => g.lastWornAt && g.lastWornAt > since).length;

  let paid = 0;
  let paidWears = 0;
  let wears = 0;
  const colorWears = new Map<ColorName, number>();
  // Auch Aussortiertes zählt in die Bilanz: Das Geld ist ausgegeben, die Einsätze sind passiert.
  for (const g of garments) {
    wears += g.wearCount;
    if (g.wearCount > 0 && g.price != null && g.price > 0) {
      paid += paidFor(g);
      paidWears += g.wearCount;
    }
    const main = g.colors[0]?.name as ColorName | undefined;
    if (main && g.wearCount > 0 && COLOR_INFO[main]) colorWears.set(main, (colorWears.get(main) ?? 0) + g.wearCount);
  }
  const top = [...colorWears.entries()].sort((a, b) => b[1] - a[1])[0];

  return {
    total: active.length,
    usedRecently,
    usage: active.length ? usedRecently / active.length : 0,
    neverWorn: active.filter((g) => g.wearCount === 0).length,
    outfitsLogged: wearLog.length,
    wears,
    costPerWear: paidWears ? paid / paidWears : undefined,
    topColor: top && wears ? { name: top[0], label: COLOR_INFO[top[0]].label, hex: COLOR_INFO[top[0]].hex, share: top[1] / wears } : undefined,
    sizeGoal: nextGoal(active.length, WARDROBE_GOALS),
  };
}

/**
 * Zuletzt getragene, unterschiedliche Kombinationen (neueste zuerst) – Auswahl zum Nachtragen
 * eines vergessenen Tages.
 */
export function recentCombos(wearLog: readonly Pick<WearEntry, 'garmentIds' | 'occasion' | 'date'>[], limit = 8): Pick<WearEntry, 'garmentIds' | 'occasion'>[] {
  const seen = new Set<string>();
  const list: Pick<WearEntry, 'garmentIds' | 'occasion'>[] = [];
  for (const w of [...wearLog].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = [...w.garmentIds].sort().join('|');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push({ garmentIds: w.garmentIds, occasion: w.occasion });
    if (list.length >= limit) break;
  }
  return list;
}

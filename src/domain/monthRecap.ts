import { COLOR_INFO, isoDate, seasonOf } from './catalog';
import { wearStreak } from './habit';
import { wardrobeValue, type WardrobeValue } from './resale';
import { paidFor } from './quantity';
import { activeGarments } from './rotation';
import type { ColorName, Garment, WearEntry } from './types';

/**
 * Monatsrückblick „Dein Monat im Schrank“: reine Rechnung aus Trage-Log und Bestand.
 * Kein Zwischenspeicher – jeder Aufruf rechnet neu, damit nachgetragene Tage sofort zählen.
 * Die Stufe (`tier`) entscheidet hier, was die Oberfläche zeigt: Dünne Monate bekommen eine
 * kurze, ermutigende Fassung statt einer Bilanz voller kleiner Zahlen.
 */

export type RecapTier = 'empty' | 'thin' | 'full';

/** Ab so vielen Tagen mit Eintrag gibt es den vollen Rückblick. */
export const FULL_RECAP_DAYS = 4;
/** Rückblick-Hinweis erscheint in den ersten Tagen des neuen Monats. */
export const RECAP_OFFER_DAYS = 7;
/** Kurzfassung zeigt alle getragenen Teile als Kacheln, höchstens drei Reihen. */
const THIN_PIECES = 9;
/** Nutzungsanteil erst ab dieser Schrankgröße (sonst wirkt der Anteil zufällig). */
const USAGE_MIN_TOTAL = 5;
/** „Bester Kauf“ erst ab so vielen Einsätzen insgesamt. */
const BEST_VALUE_MIN_WEARS = 3;
/** „Lieblinge mit Pause“: ab so vielen Einsätzen (oder als Favorit markiert). */
const FORGOTTEN_MIN_WEARS = 3;

export interface MonthRecap {
  /** 'YYYY-MM' */
  month: string;
  tier: RecapTier;
  /** Der Monat läuft noch (Zwischenstand). */
  running: boolean;
  /** Einträge im Monat. */
  outfits: number;
  daysLogged: number;
  /** Verschiedene getragene Teile (nur noch vorhandene). */
  piecesWorn: number;
  /** Meistgetragene Teile, nur noch vorhandene: höchstens fünf, in der Kurzfassung alle (bis neun). */
  topPieces: { id: string; wears: number }[];
  /** Meistgetragene Hauptfarbe, nach Einsätzen im Monat gewichtet. */
  topColor?: { name: ColorName; label: string; hex: string; share: number };
  /** Längste Serie innerhalb des Monats. */
  longestRun: number;
  /** Anteil des damaligen Schranks, der im Monat getragen wurde (nur ab fünf Teilen). */
  usage?: { worn: number; total: number; share: number };
  /** Im Monat getragenes Teil mit den niedrigsten Kosten pro Tragen (über alle Einsätze bisher). */
  bestValue?: { id: string; costPerWear: number };
  /** Lieblingsteile, die im Monat Pause hatten (höchstens drei). */
  forgotten: string[];
  /** Im Monat neu hinzugekommene Teile (ohne Demo). */
  newPieces: string[];
  /** Geschätzter Schrankwert, Stand heute – nur für den laufenden oder gerade beendeten Monat. */
  value?: WardrobeValue;
  /** Vormonat, nur wenn dieser Monat mehr Tage hat (nie als Rückschritt). */
  previous?: { outfits: number; daysLogged: number };
}

/** 'YYYY-MM' eines ISO-Datums. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

/** Monat verschieben, über Jahresgrenzen hinweg. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  const year = Math.floor(index / 12);
  return `${year}-${String(index - year * 12 + 1).padStart(2, '0')}`;
}

/** Erster und letzter Tag eines Monats (Schaltjahre inklusive). */
export function monthRange(month: string): { first: string; last: string } {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { first: `${month}-01`, last: `${month}-${String(days).padStart(2, '0')}` };
}

/** Gültige Monatskennung 'YYYY-MM' (Routenparameter). */
export function isMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Einträge eines Monats bis einschließlich heute. */
function entriesOf<T extends Pick<WearEntry, 'date'>>(wearLog: readonly T[], month: string, today: string): T[] {
  const { first, last } = monthRange(month);
  const end = last < today ? last : today;
  return wearLog.filter((w) => w.date >= first && w.date <= end);
}

function tierOf(daysLogged: number): RecapTier {
  if (daysLogged === 0) return 'empty';
  return daysLogged < FULL_RECAP_DAYS ? 'thin' : 'full';
}

/** Nur die Stufe eines Monats – günstig genug für Kalender und Hinweise. */
export function recapTier(wearLog: readonly Pick<WearEntry, 'date'>[], month: string, today: string): RecapTier {
  return tierOf(new Set(entriesOf(wearLog, month, today).map((w) => w.date)).size);
}

export function monthRecap(garments: readonly Garment[], wearLog: readonly WearEntry[], month: string, today: string): MonthRecap {
  const { first, last } = monthRange(month);
  const running = first <= today && today <= last;
  const entries = entriesOf(wearLog, month, today);
  const days = new Set(entries.map((w) => w.date));
  const tier = tierOf(days.size);
  const byId = new Map(garments.map((g) => [g.id, g]));

  // Einsätze je Teil im Monat; gelöschte Teile zählen im Outfit, aber nicht als Teil.
  const wears = new Map<string, number>();
  for (const w of entries) for (const id of new Set(w.garmentIds)) if (byId.has(id)) wears.set(id, (wears.get(id) ?? 0) + 1);

  const topPieces = [...wears.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, tier === 'thin' ? THIN_PIECES : 5)
    .map(([id, n]) => ({ id, wears: n }));

  let wearSum = 0;
  const colorWears = new Map<ColorName, number>();
  for (const [id, n] of wears) {
    wearSum += n;
    const main = byId.get(id)!.colors[0]?.name;
    if (main && COLOR_INFO[main]) colorWears.set(main, (colorWears.get(main) ?? 0) + n);
  }
  const top = [...colorWears.entries()].sort((a, b) => b[1] - a[1])[0];
  const topColor = top ? { name: top[0], label: COLOR_INFO[top[0]].label, hex: COLOR_INFO[top[0]].hex, share: top[1] / wearSum } : undefined;

  // Schrank im Monat: bis Monatsende angelegt und nicht schon vor Monatsbeginn aussortiert.
  // Was im Monat getragen wurde, gehörte dazu – auch wenn es erst später erfasst wurde.
  const day = (ms: number) => isoDate(new Date(ms));
  const created = (g: Garment) => day(g.createdAt);
  const owned = garments.filter((g) => wears.has(g.id) || (created(g) <= last && !(g.archivedAt && day(g.archivedAt) < first)));
  const wornOwned = owned.filter((g) => wears.has(g.id)).length;
  const usage = owned.length >= USAGE_MIN_TOTAL ? { worn: wornOwned, total: owned.length, share: wornOwned / owned.length } : undefined;

  let bestValue: MonthRecap['bestValue'];
  for (const id of wears.keys()) {
    const g = byId.get(id)!;
    if (g.price == null || g.price <= 0 || g.wearCount < BEST_VALUE_MIN_WEARS) continue;
    const cpw = paidFor(g) / g.wearCount;
    if (!bestValue || cpw < bestValue.costPerWear) bestValue = { id, costPerWear: cpw };
  }

  // Lieblinge mit Pause: dieselbe Saison-Regel wie bei den Ladenhütern (Monatsmitte zählt).
  const [y, m] = month.split('-').map(Number);
  const season = seasonOf(new Date(y, m - 1, 15));
  const forgotten = activeGarments(garments)
    .filter(
      (g) =>
        (g.wearCount >= FORGOTTEN_MIN_WEARS || g.favorite) &&
        !!g.lastWornAt &&
        g.lastWornAt < first &&
        !wears.has(g.id) &&
        (!g.seasons.length || g.seasons.includes(season)),
    )
    .sort((a, b) => b.wearCount - a.wearCount || (a.id < b.id ? -1 : 1))
    .slice(0, 3)
    .map((g) => g.id);

  const newPieces = garments
    .filter((g) => !g.demo && monthOf(created(g)) === month && created(g) <= today)
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((g) => g.id);

  const showValue = running || month === shiftMonth(monthOf(today), -1);

  const prev = entriesOf(wearLog, shiftMonth(month, -1), today);
  const prevDays = new Set(prev.map((w) => w.date)).size;
  const previous = prevDays > 0 && days.size > prevDays ? { outfits: prev.length, daysLogged: prevDays } : undefined;

  return {
    month,
    tier,
    running,
    outfits: entries.length,
    daysLogged: days.size,
    piecesWorn: wears.size,
    topPieces,
    topColor,
    longestRun: wearStreak(entries, running ? today : last).longest,
    usage,
    bestValue,
    forgotten,
    newPieces,
    value: showValue ? wardrobeValue(activeGarments(garments)) : undefined,
    previous,
  };
}

/**
 * Monat, für den der Rückblick-Hinweis gerade angeboten wird: der Vormonat, in den ersten sieben
 * Tagen des neuen Monats, wenn dort etwas eingetragen ist und der Rückblick noch nicht gesehen wurde.
 */
export function recapOffer(wearLog: readonly Pick<WearEntry, 'date'>[], today: string, seen: string | undefined): string | undefined {
  if (Number(today.slice(8, 10)) > RECAP_OFFER_DAYS) return undefined;
  const prev = shiftMonth(monthOf(today), -1);
  if (seen && seen >= prev) return undefined;
  return recapTier(wearLog, prev, today) === 'empty' ? undefined : prev;
}

/** Monate mit Einträgen bis heute, neueste zuerst. */
export function recapMonths(wearLog: readonly Pick<WearEntry, 'date'>[], today: string): string[] {
  return [...new Set(wearLog.filter((w) => w.date <= today).map((w) => monthOf(w.date)))].sort().reverse();
}

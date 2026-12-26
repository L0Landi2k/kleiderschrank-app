import { addDays, daysBetween } from './rotation';
import { BLAZER, KNIT } from './styling';
import type { Category, Garment, PlannedOutfit, WearEntry } from './types';

/**
 * Wäsche: Was nach dem Tragen gewaschen wird, fehlt ein paar Tage in den Vorschlägen; Sakko, Mantel und
 * Schuhe bleiben verfügbar. Ohne Abfrage: gerechnet aus Trage-Log und Art des Teils, die Nutzerin kann
 * korrigieren („Ist wieder sauber“ = `cleanAt`, „In die Wäsche“ = `laundryAt`).
 */

/** So viele Tage nach dem Tragen fehlt ein Teil, das in die Wäsche muss (waschen, trocknen, bügeln). */
export const LAUNDRY_DAYS = 5;
/** Wählbar in der Wäsche-Liste: „Ich wasche etwa alle …“ (`Profile.laundryDays`). */
export const LAUNDRY_RHYTHMS = [3, 5, 7] as const;
/** Nach so langer Pause zählt ein mehrmals tragbares Teil wieder als frisch. */
const FRESH_AFTER_DAYS = 14;

type KindFields = Pick<Garment, 'category' | 'subcategory' | 'name'>;
type LaundryFields = KindFields & Pick<Garment, 'id' | 'lastWornAt' | 'cleanAt' | 'laundryAt'>;

// Art und Name stehen in der App-Sprache, daher die gängigen Wörter aller Sprachen.
const JEANS = /jeans|denim|vaquero|spijkerbroek|dżins|kot pantolon/i;
const ACTIVE = /leggings|legíny|legginsy|malla|tayt|radler|cycling|trainingshose|sporthose|sportshorts|laufhose|laufshorts|yoga|gym|running/i;
const LEGWEAR = /strumpf|socke|tights|stocking|sock|collant|calcet|medias|calze|calzin|panty|kousen|rajstop|skarpet|meias|çorap/i;

/** Nach wie vielen Trage-Tagen das Teil in die Wäsche kommt; `Infinity` = kommt nicht regelmäßig in die Wäsche. */
export function wearsPerWash(g: KindFields): number {
  const s = `${g.subcategory} ${g.name}`;
  switch (g.category) {
    case 'tops':
      if (BLAZER.test(s)) return Infinity;
      return KNIT.test(s) ? 3 : 1;
    case 'dresses':
      return KNIT.test(s) ? 3 : 1;
    case 'bottoms':
      if (ACTIVE.test(s)) return 1;
      return JEANS.test(s) ? 5 : 3;
    case 'accessories':
      return LEGWEAR.test(s) ? 1 : Infinity;
    default:
      return Infinity;
  }
}

export interface LaundryInfo {
  /** Tag, an dem das Teil in die Wäsche kam (YYYY-MM-DD). */
  since: string;
  /** Ab diesem Tag kommt es wieder in Vorschläge. */
  backOn: string;
  /** Von der Nutzerin selbst gemeldet (sonst aus dem Tragen gerechnet). */
  marked: boolean;
  /** Wie oft seit der letzten Wäsche getragen (0 = selbst gemeldet). */
  wears: number;
}

/**
 * Ist das Teil am Tag `day` in der Wäsche? Es zählt nur, was vor `day` getragen wurde: Am Trage-Tag selbst
 * bleiben die Vorschläge stehen, ab dem nächsten Tag fehlt das Teil.
 */
export function laundryState(g: LaundryFields, wornOn: readonly string[], day: string, pause: number = LAUNDRY_DAYS): LaundryInfo | null {
  const dates = [...new Set(g.lastWornAt ? [...wornOn, g.lastWornAt] : wornOn)].filter((d) => d < day && (!g.cleanAt || d > g.cleanAt)).sort();
  const last = dates[dates.length - 1];
  const info = (since: string, marked: boolean, wears: number): LaundryInfo | null => {
    const backOn = addDays(since, pause + 1);
    return day < backOn ? { since, backOn, marked, wears } : null;
  };
  // Selbst gemeldet: gilt sofort. Wird es danach getragen, war es offenbar wieder sauber.
  if (g.laundryAt && g.laundryAt <= day && !(last && last > g.laundryAt)) {
    const marked = info(g.laundryAt, true, 0);
    if (marked) return marked;
  }
  const limit = wearsPerWash(g);
  if (!Number.isFinite(limit)) return null;
  let worn = 0;
  let prev: string | undefined;
  for (const d of dates) {
    // Voll getragen und trotzdem wieder an, oder lange Pause: dazwischen war es in der Wäsche.
    if (worn >= limit || (prev && daysBetween(prev, d) > FRESH_AFTER_DAYS)) worn = 0;
    worn++;
    prev = d;
  }
  return last && worn >= limit ? info(last, false, worn) : null;
}

type Worn = Pick<WearEntry, 'date' | 'garmentIds'>;

/** Alle Teile, die am Tag `day` in der Wäsche sind. */
export function laundryOn(garments: readonly LaundryFields[], worn: readonly Worn[], day: string, pause: number = LAUNDRY_DAYS): Map<string, LaundryInfo> {
  const dates = new Map<string, string[]>();
  for (const w of worn) {
    if (w.date >= day) continue;
    for (const id of w.garmentIds) {
      const list = dates.get(id);
      if (list) list.push(w.date);
      else dates.set(id, [w.date]);
    }
  }
  const out = new Map<string, LaundryInfo>();
  for (const g of garments) {
    const info = laundryState(g, dates.get(g.id) ?? [], day, pause);
    if (info) out.set(g.id, info);
  }
  return out;
}

/**
 * Trage-Log plus Pläne ab heute: Was für heute oder morgen geplant ist, ist am Tag danach ebenfalls getragen.
 * Tage mit echtem Eintrag zählen nur mit dem, was wirklich getragen wurde.
 */
export function wornOrPlanned(wearLog: readonly Worn[], planned: readonly Pick<PlannedOutfit, 'date' | 'garmentIds'>[], today: string): Worn[] {
  const logged = new Set(wearLog.filter((w) => w.date >= today).map((w) => w.date));
  return [...wearLog, ...planned.filter((p) => p.date >= today && !logged.has(p.date))];
}

/** Am längsten nicht getragen zuerst: am ehesten wieder sauber. */
export function byLikelyClean(a: Pick<Garment, 'lastWornAt'>, b: Pick<Garment, 'lastWornAt'>): number {
  return (a.lastWornAt ?? '') < (b.lastWornAt ?? '') ? -1 : (a.lastWornAt ?? '') > (b.lastWornAt ?? '') ? 1 : 0;
}

/** So viele Teile je Kategorie bleiben für den Koffer mindestens zur Wahl, notfalls aus der Wäsche. */
const TRIP_MIN: Partial<Record<Category, number>> = { tops: 4, bottoms: 2, dresses: 1 };

/** Bestand für den Koffer: ohne Wäsche, aber nie so knapp, dass keine Reise mehr zu packen ist. `keep` bleibt immer. */
export function packablePool(garments: readonly Garment[], laundry: ReadonlyMap<string, LaundryInfo>, keep: ReadonlySet<string> = new Set()): Garment[] {
  if (!laundry.size) return [...garments];
  const drop = new Set<string>();
  const left = new Map<Category, number>();
  for (const g of garments) left.set(g.category, (left.get(g.category) ?? 0) + 1);
  // Zuletzt getragene fallen zuerst weg.
  for (const g of garments.filter((x) => laundry.has(x.id) && !keep.has(x.id)).sort((a, b) => byLikelyClean(b, a))) {
    const n = left.get(g.category) ?? 0;
    if (n <= (TRIP_MIN[g.category] ?? 0)) continue;
    drop.add(g.id);
    left.set(g.category, n - 1);
  }
  return garments.filter((g) => !drop.has(g.id));
}

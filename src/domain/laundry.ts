import { quantityOf } from './quantity';
import { addDays, daysBetween } from './rotation';
import { BLAZER, KNIT } from './styling';
import type { Category, Garment, PlannedOutfit, WearEntry } from './types';

/**
 * Wäsche: Was nach dem Tragen gewaschen wird, fehlt ein paar Tage in den Vorschlägen; Sakko, Mantel und
 * Schuhe bleiben verfügbar. Ohne Abfrage: gerechnet aus Trage-Log und Art des Teils, die Nutzerin kann
 * korrigieren („Ist wieder sauber“ = `cleanAt`, „In die Wäsche“ = `laundryAt`). Wer ein Teil mehrfach besitzt
 * (`Garment.quantity`), zieht das nächste Exemplar an: Es pausiert erst, wenn alle in der Wäsche sind.
 */

/** So viele Tage nach dem Tragen fehlt ein Teil, das in die Wäsche muss (waschen, trocknen, bügeln). */
export const LAUNDRY_DAYS = 5;
/** Wählbar in der Wäsche-Liste: „Ich wasche etwa alle …“ (`Profile.laundryDays`). */
export const LAUNDRY_RHYTHMS = [3, 5, 7] as const;
/** Nach so langer Pause zählt ein mehrmals tragbares Teil wieder als frisch. */
const FRESH_AFTER_DAYS = 14;

type KindFields = Pick<Garment, 'category' | 'subcategory' | 'name'>;
type LaundryFields = KindFields & Pick<Garment, 'id' | 'lastWornAt' | 'cleanAt' | 'laundryAt' | 'quantity'>;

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
  /** Wie oft das Exemplar seit der letzten Wäsche getragen wurde (0 = selbst gemeldet). */
  wears: number;
}

/** Trage-Tage vor `day`, die seit der letzten Wäsche zählen (nach „Ist wieder sauber“ und „In die Wäsche“). */
function openWears(g: LaundryFields, wornOn: readonly string[], day: string): string[] {
  const all = g.lastWornAt ? [...wornOn, g.lastWornAt] : wornOn;
  const washed = g.laundryAt && g.laundryAt <= day ? g.laundryAt : undefined;
  return [...new Set(all)].filter((d) => d < day && (!g.cleanAt || d > g.cleanAt) && (!washed || d > washed)).sort();
}

/** Tage, an denen die Exemplare in die Wäsche kamen, die am Tag `day` noch dort sind (ältestes zuerst). */
function inWash(g: LaundryFields, dates: readonly string[], day: string, pause: number): string[] {
  const limit = wearsPerWash(g);
  if (!Number.isFinite(limit)) return [];
  const copies = quantityOf(g);
  let dirty: string[] = [];
  let worn = 0;
  let prev: string | undefined;
  for (const d of dates) {
    dirty = dirty.filter((since) => d <= addDays(since, pause));
    // Alle in der Wäsche und trotzdem wieder an: Das älteste Exemplar war schon sauber.
    if (dirty.length >= copies) dirty.shift();
    // Lange Pause: Das angefangene Exemplar war zwischendurch in der Wäsche.
    if (prev && daysBetween(prev, d) > FRESH_AFTER_DAYS) worn = 0;
    if (++worn >= limit) {
      dirty.push(d);
      worn = 0;
    }
    prev = d;
  }
  return dirty.filter((since) => day <= addDays(since, pause));
}

/** Selbst gemeldet („In die Wäsche“ meint alle Exemplare). Danach getragen: war offenbar wieder sauber. */
function markedOn(g: LaundryFields, dates: readonly string[], day: string, pause: number): string | undefined {
  return g.laundryAt && g.laundryAt <= day && !dates.length && day <= addDays(g.laundryAt, pause) ? g.laundryAt : undefined;
}

/** Wie viele Exemplare am Tag `day` in der Wäsche sind (für „1 von 3 in der Wäsche“). */
export function copiesInWash(g: LaundryFields, wornOn: readonly string[], day: string, pause: number = LAUNDRY_DAYS): number {
  const dates = openWears(g, wornOn, day);
  return markedOn(g, dates, day, pause) ? quantityOf(g) : inWash(g, dates, day, pause).length;
}

/**
 * Ist das Teil am Tag `day` in der Wäsche? Es zählt nur, was vor `day` getragen wurde: Am Trage-Tag selbst
 * bleiben die Vorschläge stehen, ab dem nächsten Tag fehlt das Teil. Mehrere Exemplare: erst, wenn keines mehr
 * sauber ist, und nur bis das erste zurück ist.
 */
export function laundryState(g: LaundryFields, wornOn: readonly string[], day: string, pause: number = LAUNDRY_DAYS): LaundryInfo | null {
  const dates = openWears(g, wornOn, day);
  const marked = markedOn(g, dates, day, pause);
  if (marked) return { since: marked, backOn: addDays(marked, pause + 1), marked: true, wears: 0 };
  const dirty = inWash(g, dates, day, pause);
  if (dirty.length < quantityOf(g)) return null;
  return { since: dirty[0], backOn: addDays(dirty[0], pause + 1), marked: false, wears: wearsPerWash(g) };
}

/** So viele Exemplare braucht der Koffer für `days` Trage-Tage, höchstens so viele, wie da sind. */
export function copiesToPack(g: KindFields & Pick<Garment, 'quantity'>, days: number): number {
  return Math.max(1, Math.min(quantityOf(g), Math.ceil(days / wearsPerWash(g))));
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

import type { Category, Season } from './types';

/**
 * Welche Teile werden sofort ans Studio-Modell angepasst, welche erst beim ersten Gebrauch?
 *
 * Anpassen kostet je Teil ca. 10 ct (einmal). Häufige Teile sollen sofort bereitstehen, seltene dürfen beim
 * ersten Antippen ein paar Sekunden brauchen („Wird vorbereitet“). Im ersten Jahr landen schätzungsweise 30 bis
 * 40 % der Teile nie im Studio oder in einem Vorschlag; die passen wir gar nicht erst an.
 *
 * Sofort: die ersten 20 Teile eines Schranks (gemischt über die Kategorien), kürzlich getragene, Favoriten, Teile
 * in gespeicherten oder geplanten Outfits, kürzlich vorgeschlagene und zur Saison passende, die in den letzten
 * 12 Monaten getragen wurden. Alles andere bei Bedarf (Studio, Vorschlagskarte, Anprobe).
 */

/** So viele Teile eines Schranks werden immer sofort angepasst (Studio vom ersten Tag an spielbar). */
export const FIRST_ITEMS_EAGER = 20;
/** Getragen innerhalb dieser Tage: sofort (egal welche Saison). */
const RECENT_WEAR_DAYS = 90;
/** Getragen innerhalb eines Jahres und zur aktuellen Saison passend: sofort. */
const SEASON_WEAR_DAYS = 365;
/** Vorgeschlagen innerhalb dieser Tage (heute/gestern): sofort. */
const RECENT_SUGGESTED_DAYS = 1;

/** Kategorien, aus denen das Studio ein Outfit baut (Schmuck/Taschen/Accessoires kommen danach). */
const MIX_ORDER: readonly Category[] = ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'bags', 'accessories', 'jewelry'];

export interface FitDemandItem {
  id: string;
  category: Category;
  createdAt: number;
  wearCount: number;
  favorite?: boolean;
  seasons: Season[];
}

export interface FitDemandContext {
  /** Heute (YYYY-MM-DD). */
  today: string;
  season: Season;
  /** Letzter Trage-Tag je Teil (YYYY-MM-DD) aus dem Tagebuch. */
  lastWorn: Readonly<Record<string, string>>;
  /** Letzter Vorschlags-Tag je Teil (YYYY-MM-DD). */
  lastSuggested?: Readonly<Record<string, string>>;
  /** Teile in gespeicherten Outfits und in geplanten Outfits ab heute. */
  inOutfits: ReadonlySet<string>;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Die ersten `n` Teile (nach Aufnahme), reihum über die Kategorien gemischt. */
export function firstMixed(items: readonly FitDemandItem[], n: number = FIRST_ITEMS_EAGER): string[] {
  const byCategory = new Map<Category, FitDemandItem[]>();
  for (const item of [...items].sort((a, b) => a.createdAt - b.createdAt)) {
    const list = byCategory.get(item.category) ?? [];
    list.push(item);
    byCategory.set(item.category, list);
  }
  const order = [...MIX_ORDER, ...[...byCategory.keys()].filter((c) => !MIX_ORDER.includes(c))];
  const out: string[] = [];
  for (let round = 0; out.length < n; round++) {
    let added = false;
    for (const c of order) {
      const item = byCategory.get(c)?.[round];
      if (!item) continue;
      added = true;
      out.push(item.id);
      if (out.length >= n) break;
    }
    if (!added) break;
  }
  return out;
}

/** IDs der Teile, die jetzt gebraucht werden oder bald gebraucht werden könnten. `items` = alle aktiven Teile. */
export function fitDemand(items: readonly FitDemandItem[], ctx: FitDemandContext): Set<string> {
  const demand = new Set(firstMixed(items));
  for (const item of items) {
    const worn = ctx.lastWorn[item.id];
    const age = worn ? daysBetween(worn, ctx.today) : null;
    const inSeason = !item.seasons.length || item.seasons.includes(ctx.season);
    const suggested = ctx.lastSuggested?.[item.id];
    if (
      item.favorite ||
      ctx.inOutfits.has(item.id) ||
      // Getragen, aber nicht im Tagebuch (z. B. Zähler aus einer Sicherung): lieber sofort.
      (item.wearCount > 0 && age == null) ||
      (age != null && age <= RECENT_WEAR_DAYS) ||
      (age != null && age <= SEASON_WEAR_DAYS && inSeason) ||
      (suggested != null && daysBetween(suggested, ctx.today) <= RECENT_SUGGESTED_DAYS)
    ) {
      demand.add(item.id);
    }
  }
  return demand;
}

/** Letzter Trage-Tag je Teil aus dem Tagebuch. */
export function lastWornByGarment(log: readonly { date: string; garmentIds: readonly string[] }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of log) for (const id of entry.garmentIds) if (!out[id] || out[id] < entry.date) out[id] = entry.date;
  return out;
}

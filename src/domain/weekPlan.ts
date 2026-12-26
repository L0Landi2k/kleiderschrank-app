import { outfitKey, suggestOutfits, type SuggestOptions } from './outfitEngine';
import { laundryOn } from './laundry';
import type { OccasionRule } from './occasions';
import type { Category, CustomOccasion, Garment, OccasionId, StylePrefs, WearEntry } from './types';

/**
 * Woche vorausplanen: je Tag ein Outfit aus dem eigenen Schrank, mit Wetter und Anlass des Tages.
 * Anders als beim Koffer (wenige Teile, viel Wiederholung) soll sich zu Hause möglichst wenig
 * wiederholen: Oberteile und Kleider möglichst nur einmal, Hosen und Röcke möglichst selten.
 * Jacken, Schuhe, Taschen und Schmuck dürfen sich wiederholen (wie im echten Leben).
 */

export interface WeekDayInput {
  date: string;
  occasion: OccasionId | OccasionRule;
  weather?: SuggestOptions['weather'];
  /** Schon geplantes Outfit: bleibt, seine Teile zählen als vergeben. */
  keep?: string[];
}

export interface WeekPlanOptions {
  customOccasions?: readonly CustomOccasion[];
  bagMode?: SuggestOptions['bagMode'];
  lastSuggested?: SuggestOptions['lastSuggested'];
  seed?: number;
  /** Getragenes (Trage-Log): Was in der Wäsche ist, wird nicht verplant. */
  laundryDays?: number;
  worn?: readonly Pick<WearEntry, 'date' | 'garmentIds'>[];
}

/** Gewicht einer Wiederholung je Kategorie: ein zweites Mal dasselbe Oberteil fällt mehr auf als dieselbe Jeans. */
const REPEAT_WEIGHT: Partial<Record<Category, number>> = { tops: 2, dresses: 2, bottoms: 1 };
const MAIN: ReadonlySet<Category> = new Set(Object.keys(REPEAT_WEIGHT) as Category[]);

function mainIds(ids: readonly string[], byId: ReadonlyMap<string, Garment>): string[] {
  return ids.filter((id) => {
    const g = byId.get(id);
    return !!g && MAIN.has(g.category);
  });
}

/** Gewichtete Zahl der Hauptteile, die schon in der Woche vorkommen (weniger ist besser). */
function overlap(ids: readonly string[], used: ReadonlySet<string>, byId: ReadonlyMap<string, Garment>): number {
  return mainIds(ids, byId)
    .filter((id) => used.has(id))
    .reduce((sum, id) => sum + (REPEAT_WEIGHT[byId.get(id)!.category] ?? 0), 0);
}

/** Bestes Outfit für einen Tag: höchste Bewertung unter denen mit den wenigsten Wiederholungen. */
function pickDay(
  garments: Garment[],
  prefs: StylePrefs,
  day: WeekDayInput,
  used: ReadonlySet<string>,
  byId: ReadonlyMap<string, Garment>,
  opts: WeekPlanOptions & { excludeKeys?: readonly string[]; seed: number },
): string[] | undefined {
  const list = suggestOutfits(garments, prefs, {
    occasion: day.occasion,
    customOccasions: opts.customOccasions,
    bagMode: opts.bagMode,
    lastSuggested: opts.lastSuggested,
    weather: day.weather,
    today: day.date,
    excludeKeys: [...(opts.excludeKeys ?? [])],
    seed: opts.seed,
    count: 20,
    unavailableIds: new Set(laundryOn(garments, opts.worn ?? [], day.date, opts.laundryDays).keys()),
  });
  if (!list.length) return undefined;
  // Liste ist nach Bewertung sortiert: das erste mit minimaler Überschneidung nehmen.
  let best = list[0];
  let bestOverlap = overlap(best.garmentIds, used, byId);
  for (const s of list) {
    if (bestOverlap === 0) break;
    const o = overlap(s.garmentIds, used, byId);
    if (o < bestOverlap) {
      best = s;
      bestOverlap = o;
    }
  }
  return best.garmentIds;
}

/** Plant alle Tage ohne festes Outfit. Ergebnis: Datum → Teile (Tage ohne möglichen Vorschlag fehlen). */
export function planWeek(garments: Garment[], prefs: StylePrefs, days: readonly WeekDayInput[], opts: WeekPlanOptions = {}): Record<string, string[]> {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const used = new Set<string>();
  const usedKeys: string[] = [];
  const result: Record<string, string[]> = {};
  for (const d of days) {
    if (d.keep?.length) {
      result[d.date] = d.keep;
      for (const id of mainIds(d.keep, byId)) used.add(id);
      usedKeys.push(outfitKey(d.keep));
    }
  }
  days.forEach((d, i) => {
    if (d.keep?.length) return;
    // Die schon verplanten Tage der Woche zählen wie getragen.
    const worn = [...(opts.worn ?? []), ...Object.entries(result).map(([date, garmentIds]) => ({ date, garmentIds }))];
    const ids = pickDay(garments, prefs, d, used, byId, { ...opts, worn, excludeKeys: usedKeys, seed: (opts.seed ?? 1) * 31 + i });
    if (!ids) return;
    result[d.date] = ids;
    for (const id of mainIds(ids, byId)) used.add(id);
    usedKeys.push(outfitKey(ids));
  });
  return result;
}

/**
 * „Anderes Outfit“ für einen Tag der Woche: nächster Vorschlag, der sich möglichst nicht mit den
 * übrigen Tagen überschneidet. `shown`: Schlüssel, die für diesen Tag schon zu sehen waren.
 */
export function swapDay(
  garments: Garment[],
  prefs: StylePrefs,
  day: WeekDayInput,
  others: readonly string[][],
  shown: readonly string[],
  opts: WeekPlanOptions = {},
): string[] | undefined {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const used = new Set(others.flatMap((ids) => mainIds(ids, byId)));
  const exclude = [...shown, ...others.map((ids) => outfitKey(ids))];
  return (
    pickDay(garments, prefs, day, used, byId, { ...opts, excludeKeys: exclude, seed: (opts.seed ?? 1) * 17 + shown.length }) ??
    // Alles gezeigt: wieder von vorn, nur die anderen Tage bleiben ausgeschlossen.
    pickDay(garments, prefs, day, used, byId, { ...opts, excludeKeys: others.map((ids) => outfitKey(ids)), seed: (opts.seed ?? 1) * 17 + shown.length })
  );
}

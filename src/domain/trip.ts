import { outfitKey, RAIN_UNSUITABLE_SHOES, suggestOutfits, type SuggestOptions } from './outfitEngine';
import { matchesAnyTerm, resolveOccasion } from './occasions';
import { addDays } from './rotation';
import {
  CATEGORIES,
  type Category,
  type CustomOccasion,
  type Garment,
  type Occasion,
  type OccasionId,
  type StylePrefs,
  type Trip,
  type TripDay,
  type TripExtra,
} from './types';
import { feltTemperature, isWet, seasonalAdvice, weatherAdvice, weatherFor, type DayWeather, type WeatherAdvice } from './weather';

/**
 * Koffer packen: reine Funktionen ohne Netz und Speicher.
 *
 * Eine Reise hat je Tag einen Anlass, ein Wetter (Vorhersage oder Jahreszeit am Ziel) und ein Outfit.
 * Die Outfits stammen aus der normalen Outfit-Engine, werden aber als „Kapsel“ gewählt: möglichst
 * wenige Teile, die sich oft wiederverwenden lassen (Schuhe, Jacken, Taschen am sparsamsten).
 * Die Kapsel wird einmal gebaut und gespeichert; die Anzeige ruft die Engine nie auf.
 */

/** So viele Tage werden höchstens geplant. */
export const TRIP_MAX_DAYS = 14;
/** So weit reicht die Vorhersage (Tage ab heute, heute eingeschlossen). */
export const FORECAST_DAYS = 16;
/** So viele Reisen bleiben gespeichert (die ältesten vergangenen fallen weg). */
export const TRIP_KEEP = 20;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Reisetage von `start` bis `end` (eingeschlossen), höchstens `TRIP_MAX_DAYS`. */
export function tripDates(start: string, end: string): string[] {
  if (!ISO.test(start)) return [];
  const last = ISO.test(end) && end >= start ? end : start;
  const out: string[] = [];
  for (let d = start; d <= last && out.length < TRIP_MAX_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Volle Länge der Reise in Tagen (ohne Deckel). */
export function tripLength(start: string, end: string): number {
  if (!ISO.test(start) || !ISO.test(end) || end < start) return 1;
  let n = 1;
  for (let d = start; d < end && n < 400; d = addDays(d, 1)) n++;
  return n;
}

/** Letzter Tag, für den es schon eine echte Vorhersage gibt. */
export function forecastReach(today: string): string {
  return addDays(today, FORECAST_DAYS - 1);
}

/** Anlässe, die auf einer Reise meist nur einmal vorkommen (ein Abendessen, eine Feier). */
const ONCE: readonly Occasion[] = ['evening', 'festive'];

/**
 * Anlass je Tag: die gewählten Anlässe reihum; Abend und Festlich höchstens einmal, und zwar gegen
 * Ende der Reise (vorletzter Tag), nicht am Anreisetag.
 */
export function dayOccasions(dates: readonly string[], occasions: readonly OccasionId[]): OccasionId[] {
  const list = [...new Set(occasions)];
  const once = list.filter((o) => (ONCE as readonly string[]).includes(o));
  const base = list.filter((o) => !(ONCE as readonly string[]).includes(o));
  const n = dates.length;
  const out: OccasionId[] = dates.map((_, i) => (base.length ? base[i % base.length] : 'casual'));
  once.forEach((o, k) => {
    const pos = n >= 2 ? n - 2 - k : 0;
    if (pos >= 0 && pos < n && k < n) out[pos] = o;
  });
  return out;
}

/** Wetter-Rat für einen Reisetag: aus der Vorhersage, sonst nach Jahreszeit am Ziel. */
export function tripDayAdvice(day: Pick<TripDay, 'date' | 'weather'>, lat: number): WeatherAdvice {
  return day.weather ? weatherAdvice(day.weather) : seasonalAdvice(day.date, lat);
}

/** Die Engine-Angabe zum Wetter eines Reisetags. */
export function tripDayWeather(day: Pick<TripDay, 'date' | 'weather'>, lat: number): NonNullable<SuggestOptions['weather']> {
  const a = tripDayAdvice(day, lat);
  return { season: a.season, outer: a.outer, rain: a.rain };
}

/** Neue Reisetage ohne Outfits: Anlass reihum, Wetter aus der Vorhersage, wo vorhanden. */
export function planTripDays(dates: readonly string[], occasions: readonly OccasionId[], forecast: readonly DayWeather[] = []): TripDay[] {
  const occ = dayOccasions(dates, occasions);
  return dates.map((date, i) => {
    const weather = weatherFor(forecast, date);
    return { date, occasion: occ[i], garmentIds: [], weather, source: weather ? 'forecast' : 'season' };
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// KAPSEL
// ═══════════════════════════════════════════════════════════════════════════

export interface CapsuleInput {
  date: string;
  occasion: OccasionId;
  weather?: SuggestOptions['weather'];
  /** Von Hand gewählter Tag: bleibt so, seine Teile zählen zur Kapsel. */
  lockedIds?: string[];
}

export interface CapsuleOptions {
  customOccasions?: readonly CustomOccasion[];
  bagMode?: SuggestOptions['bagMode'];
  seed?: number;
  /** Schon gepackte (abgehakte) Teile: kosten nichts, werden also bevorzugt wiederverwendet. */
  keep?: readonly string[];
}

export interface Capsule {
  /** In der Reihenfolge der Eingabe; Lücken haben leere `garmentIds`. */
  days: { date: string; garmentIds: string[] }[];
  /** Alle Teile der Kapsel (Vereinigung). */
  pieces: string[];
  /** Tage ohne passendes Outfit. */
  gaps: string[];
}

/** Abzug je neuem Teil: Schuhe und Jacken sind im Koffer am teuersten, Oberteile am billigsten. */
const NEW_PIECE_PENALTY: Record<Category, number> = {
  shoes: 18,
  outerwear: 20,
  bags: 12,
  bottoms: 10,
  dresses: 8,
  tops: 3,
  jewelry: 3,
  accessories: 3,
};

/** Höchstzahl je Kategorie im Koffer. */
export const CAPSULE_CAPS: Partial<Record<Category, number>> = { shoes: 3, outerwear: 2, bags: 2 };

/** Teile, die nicht an zwei Tagen hintereinander vorkommen sollen. */
const BASE_TOPS: readonly Category[] = ['tops', 'dresses'];

interface PickContext {
  pool: Garment[];
  prefs: StylePrefs;
  byId: Map<string, Garment>;
  date: string;
  occasion: OccasionId;
  weather?: SuggestOptions['weather'];
  opts: CapsuleOptions;
  seed: number;
  /** Schon verplante Teile (andere Tage). */
  used: ReadonlySet<string>;
  usedKeys: ReadonlySet<string>;
  /** Oberteile/Kleider der Nachbartage. */
  neighbourTops: ReadonlySet<string>;
  excludeKeys?: readonly string[];
}

/** Tagespool: Kategorien am Deckel nur noch mit verplanten Teilen; bei Regen ohne offene Schuhe. */
function dayPool(ctx: PickContext, avoidNeighbours: boolean): Garment[] {
  const count = new Map<Category, number>();
  for (const id of ctx.used) {
    const g = ctx.byId.get(id);
    if (g) count.set(g.category, (count.get(g.category) ?? 0) + 1);
  }
  let pool = ctx.pool.filter((g) => {
    const cap = CAPSULE_CAPS[g.category];
    if (cap != null && (count.get(g.category) ?? 0) >= cap && !ctx.used.has(g.id)) return false;
    if (avoidNeighbours && ctx.neighbourTops.has(g.id)) return false;
    return true;
  });
  if (ctx.weather?.rain) {
    const closed = pool.filter((g) => g.category === 'shoes' && !matchesAnyTerm(g, RAIN_UNSUITABLE_SHOES));
    if (closed.length) pool = pool.filter((g) => g.category !== 'shoes' || closed.includes(g));
  }
  return pool;
}

/** Passt ein Vorschlag zum Wetter? (Jacke, wo sie Pflicht ist; keine offenen Schuhe im Regen.) */
function fitsWeather(items: Garment[], ctx: PickContext, pool: Garment[]): boolean {
  const w = ctx.weather;
  if (!w) return true;
  const rule = resolveOccasion(ctx.occasion, ctx.opts.customOccasions);
  // Jacke: wo sie Pflicht ist, und bei Regen auch dann, wenn sie nur „optional“ wäre.
  const needsOuter = (w.outer === 'required' && !rule.relaxed) || (w.rain && w.outer !== 'none');
  if (needsOuter && pool.some((g) => g.category === 'outerwear')) {
    if (!items.some((g) => g.category === 'outerwear')) return false;
  }
  if (w.rain && items.some((g) => g.category === 'shoes' && matchesAnyTerm(g, RAIN_UNSUITABLE_SHOES))) return false;
  return true;
}

function newPieceCost(ids: readonly string[], ctx: PickContext): number {
  const keep = new Set(ctx.opts.keep ?? []);
  let p = 0;
  for (const id of ids) {
    if (ctx.used.has(id) || keep.has(id)) continue;
    const g = ctx.byId.get(id);
    if (g) p += NEW_PIECE_PENALTY[g.category];
  }
  return p;
}

/**
 * Bestes Outfit für einen Tag: Engine-Vorschläge, bewertet mit Punktzahl minus Abzug für neue Teile.
 * Stufen: streng (kein Oberteil vom Vortag, kein Outfit doppelt) → Oberteil vom Nachbartag erlaubt →
 * ein Outfit darf sich wiederholen (nur bei sehr kleinem Schrank). Ohne Treffer: undefined.
 */
function pickOutfit(ctx: PickContext): string[] | undefined {
  const stages: { avoidNeighbours: boolean; allowRepeat: boolean }[] = [
    { avoidNeighbours: true, allowRepeat: false },
    { avoidNeighbours: false, allowRepeat: false },
    { avoidNeighbours: true, allowRepeat: true },
  ];
  for (const stage of stages) {
    const pool = dayPool(ctx, stage.avoidNeighbours);
    const exclude = [...(ctx.excludeKeys ?? []), ...(stage.allowRepeat ? [] : ctx.usedKeys)];
    const list = suggestOutfits(pool, ctx.prefs, {
      occasion: ctx.occasion,
      customOccasions: ctx.opts.customOccasions,
      weather: ctx.weather,
      today: ctx.date,
      count: 12,
      seed: ctx.seed,
      bagMode: ctx.opts.bagMode,
      excludeKeys: exclude,
    });
    const excluded = new Set(exclude);
    const candidates = list.filter((s) => !excluded.has(s.key));
    if (!candidates.length) continue;
    const items = (s: (typeof candidates)[number]) => s.garmentIds.map((id) => ctx.byId.get(id)).filter((g): g is Garment => !!g);
    const fitting = candidates.filter((s) => fitsWeather(items(s), ctx, pool));
    const pickFrom = fitting.length ? fitting : candidates;
    let best: (typeof candidates)[number] | undefined;
    let bestVal = -Infinity;
    for (const s of pickFrom) {
      const v = s.score - newPieceCost(s.garmentIds, ctx);
      if (v > bestVal) {
        bestVal = v;
        best = s;
      }
    }
    if (best) return best.garmentIds;
  }
  return undefined;
}

function topsOf(ids: readonly string[] | undefined, byId: Map<string, Garment>): string[] {
  return (ids ?? []).filter((id) => {
    const g = byId.get(id);
    return !!g && BASE_TOPS.includes(g.category);
  });
}

/** Schwierige Tage zuerst: formelle Anlässe, Jacken-Pflicht, Regen. Von Hand gewählte Tage vorab. */
function constraint(d: CapsuleInput, customs: readonly CustomOccasion[] | undefined): number {
  if (d.lockedIds?.length) return 100;
  const rule = resolveOccasion(d.occasion, customs);
  return (rule.formal ? 8 : 0) + (rule.formality[0] >= 3 ? 4 : 0) + (d.weather?.outer === 'required' ? 2 : 0) + (d.weather?.rain ? 1 : 0);
}

/**
 * Baut die Kapsel für alle Tage (deterministisch je `seed`). Deckel: höchstens 3 Paar Schuhe,
 * 2 Jacken, 2 Taschen. Dasselbe Oberteil nie an zwei Tagen hintereinander, dasselbe Outfit nie doppelt
 * (außer der Schrank gibt nichts anderes her). Tage ohne Vorschlag landen in `gaps`.
 */
export function buildCapsule(garments: Garment[], prefs: StylePrefs, days: readonly CapsuleInput[], opts: CapsuleOptions = {}): Capsule {
  const pool = garments.filter((g) => !g.archivedAt);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const seed = opts.seed ?? 1;
  const assigned = new Map<string, string[]>();
  const used = new Set<string>();
  const usedKeys = new Set<string>();

  const order = days.map((d, i) => ({ d, i })).sort((a, b) => constraint(b.d, opts.customOccasions) - constraint(a.d, opts.customOccasions) || a.i - b.i);

  for (const { d, i } of order) {
    let ids: string[] | undefined;
    if (d.lockedIds?.length) {
      ids = d.lockedIds.filter((id) => byId.has(id));
    } else {
      const neighbourTops = new Set([...topsOf(assigned.get(addDays(d.date, -1)), byId), ...topsOf(assigned.get(addDays(d.date, 1)), byId)]);
      ids = pickOutfit({
        pool,
        prefs,
        byId,
        date: d.date,
        occasion: d.occasion,
        weather: d.weather,
        opts,
        seed: seed * 101 + i,
        used,
        usedKeys,
        neighbourTops,
      });
    }
    if (!ids?.length) continue;
    assigned.set(d.date, ids);
    for (const id of ids) used.add(id);
    usedKeys.add(outfitKey(ids));
  }

  const out = days.map((d) => ({ date: d.date, garmentIds: assigned.get(d.date) ?? [] }));
  return {
    days: out,
    pieces: [...new Set(out.flatMap((d) => d.garmentIds))],
    gaps: out.filter((d) => !d.garmentIds.length).map((d) => d.date),
  };
}

/** Eingaben der Kapsel aus einer Reise (von Hand gewählte Tage bleiben fest). */
export function capsuleInputs(trip: Pick<Trip, 'days' | 'city'>): CapsuleInput[] {
  return trip.days.map((d) => ({
    date: d.date,
    occasion: d.occasion,
    weather: tripDayWeather(d, trip.city.lat),
    lockedIds: d.locked && d.garmentIds.length ? d.garmentIds : undefined,
  }));
}

/**
 * Füllt die Tage einer Reise mit einer neuen Kapsel (gepackte Teile und feste Tage bleiben).
 * `prefer`: weitere Teile, die nichts kosten sollen (z. B. der bisherige Koffer beim Anpassen).
 */
export function fillTrip(
  trip: Trip,
  garments: Garment[],
  prefs: StylePrefs,
  opts: Omit<CapsuleOptions, 'seed' | 'keep'> = {},
  prefer: readonly string[] = [],
): Trip {
  const capsule = buildCapsule(garments, prefs, capsuleInputs(trip), { ...opts, seed: trip.seed, keep: [...trip.packed, ...prefer] });
  const days = trip.days.map((d, i) => ({ ...d, garmentIds: capsule.days[i].garmentIds }));
  return { ...trip, days, extras: refreshExtras(trip.extras, defaultExtras(days, trip.city.lat)) };
}

/**
 * „Anderes Outfit“ für einen Tag: nächster Vorschlag, der möglichst Teile nutzt, die ohnehin
 * mitkommen (andere Tage oder schon gepackt). `excludeKeys`: schon gezeigte Outfits dieses Tages.
 */
export function nextOutfitFor(
  garments: Garment[],
  prefs: StylePrefs,
  trip: Pick<Trip, 'days' | 'packed' | 'city'>,
  date: string,
  opts: Omit<CapsuleOptions, 'keep'> & { excludeKeys?: readonly string[] } = {},
): string[] | undefined {
  const day = trip.days.find((d) => d.date === date);
  if (!day) return undefined;
  const pool = garments.filter((g) => !g.archivedAt);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const others = trip.days.filter((d) => d.date !== date);
  const used = new Set(others.flatMap((d) => d.garmentIds));
  const usedKeys = new Set(others.filter((d) => d.garmentIds.length).map((d) => outfitKey(d.garmentIds)));
  const byDate = new Map(others.map((d) => [d.date, d.garmentIds]));
  const neighbourTops = new Set([...topsOf(byDate.get(addDays(date, -1)), byId), ...topsOf(byDate.get(addDays(date, 1)), byId)]);
  const exclude = [...(opts.excludeKeys ?? [])];
  if (day.garmentIds.length) exclude.push(outfitKey(day.garmentIds));
  return pickOutfit({
    pool,
    prefs,
    byId,
    date,
    occasion: day.occasion,
    weather: tripDayWeather(day, trip.city.lat),
    opts: { ...opts, keep: trip.packed },
    seed: (opts.seed ?? 1) * 101 + exclude.length * 7 + 3,
    used,
    usedKeys,
    neighbourTops,
    excludeKeys: exclude,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// PACKLISTE
// ═══════════════════════════════════════════════════════════════════════════

export interface PackItem {
  garment: Garment;
  /** An wie vielen Tagen das Teil getragen wird. */
  days: number;
  packed: boolean;
}

/** Teile der Reise nach Kategorie, je Gruppe die meistgetragenen zuerst. Gelöschte Teile fehlen. */
export function packGroups(trip: Pick<Trip, 'days' | 'packed'>, garments: readonly Garment[]): { category: Category; items: PackItem[] }[] {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const counts = new Map<string, number>();
  for (const d of trip.days) for (const id of new Set(d.garmentIds)) counts.set(id, (counts.get(id) ?? 0) + 1);
  const packed = new Set(trip.packed);
  const groups: { category: Category; items: PackItem[] }[] = [];
  for (const category of CATEGORIES) {
    const items: PackItem[] = [];
    for (const [id, days] of counts) {
      const g = byId.get(id);
      if (g && g.category === category) items.push({ garment: g, days, packed: packed.has(id) });
    }
    if (!items.length) continue;
    items.sort((a, b) => b.days - a.days || a.garment.name.localeCompare(b.garment.name, 'de'));
    groups.push({ category, items });
  }
  return groups;
}

/** Alle Teile der Reise (Vereinigung über die Tage). */
export function tripPieces(trip: Pick<Trip, 'days'>): string[] {
  return [...new Set(trip.days.flatMap((d) => d.garmentIds))];
}

/** Fortschritt der Packliste: Teile plus „Außerdem“. */
export function packProgress(trip: Pick<Trip, 'days' | 'packed' | 'extras'>): { done: number; total: number } {
  const pieces = tripPieces(trip);
  const packed = new Set(trip.packed);
  const done = pieces.filter((id) => packed.has(id)).length + trip.extras.filter((e) => e.packed).length;
  return { done, total: pieces.length + trip.extras.length };
}

/** Ab dieser gefühlten Höchsttemperatur kommt die Sonnenbrille mit. */
const SUNGLASSES_FROM = 24;

/**
 * Vorschläge für „Außerdem“: wenige, sinnvolle Dinge. Über Nacht: Unterwäsche und Socken (je Tag),
 * Schlafsachen, Kulturbeutel. Dazu Regenschirm bei Regen und Sonnenbrille bei Wärme.
 */
export function defaultExtras(days: readonly TripDay[], lat = 50): TripExtra[] {
  const out: TripExtra[] = [];
  const n = days.length;
  if (n >= 2) {
    out.push({ id: 'x_underwear', label: `Unterwäsche und Socken (${n}×)`, packed: false });
    out.push({ id: 'x_sleep', label: 'Schlafsachen', packed: false });
    out.push({ id: 'x_toiletries', label: 'Kulturbeutel', packed: false });
  }
  if (days.some((d) => d.weather && isWet(d.weather))) out.push({ id: 'x_umbrella', label: 'Regenschirm', packed: false });
  const hot = days.some((d) => (d.weather ? feltTemperature(d.weather) >= SUNGLASSES_FROM : seasonalAdvice(d.date, lat).season === 'summer'));
  if (hot) out.push({ id: 'x_sunglasses', label: 'Sonnenbrille', packed: false });
  return out;
}

/**
 * Gleicht „Außerdem“ mit neuen Vorschlägen ab: Eigenes und Abgehaktes bleibt, nicht mehr passende
 * Vorschläge ohne Haken fallen weg, neue kommen dazu (Beschriftung wird aktualisiert).
 */
export function refreshExtras(current: readonly TripExtra[], defaults: readonly TripExtra[]): TripExtra[] {
  const fresh = new Map(defaults.map((e) => [e.id, e]));
  const out: TripExtra[] = [];
  for (const e of current) {
    const d = fresh.get(e.id);
    if (d) {
      out.push({ ...e, label: d.label });
      fresh.delete(e.id);
    } else if (!e.id.startsWith('x_') || e.packed) out.push(e);
  }
  return [...out, ...fresh.values()];
}

// ═══════════════════════════════════════════════════════════════════════════
// REISEN VERWALTEN
// ═══════════════════════════════════════════════════════════════════════════

/** Entfernt gelöschte Teile aus allen Reisen (Tage ohne Teile werden zur Lücke). */
export function dropGarmentsFromTrips(trips: readonly Trip[], removed: ReadonlySet<string>): Trip[] {
  return trips.map((t) => {
    const touched = t.packed.some((id) => removed.has(id)) || t.days.some((d) => d.garmentIds.some((id) => removed.has(id)));
    if (!touched) return t;
    return {
      ...t,
      packed: t.packed.filter((id) => !removed.has(id)),
      days: t.days.map((d) => (d.garmentIds.some((id) => removed.has(id)) ? { ...d, garmentIds: d.garmentIds.filter((id) => !removed.has(id)) } : d)),
    };
  });
}

/** Nächste Reise, die läuft oder innerhalb von `withinDays` beginnt (die früheste zuerst). */
export function upcomingTrip(trips: readonly Trip[], today: string, withinDays = 14): Trip | undefined {
  const limit = addDays(today, withinDays);
  return [...trips].filter((t) => t.end >= today && t.start <= limit).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))[0];
}

/** Sortiert: kommende/laufende nach Start, vergangene danach (neueste zuerst). */
export function sortTrips(trips: readonly Trip[], today: string): { upcoming: Trip[]; past: Trip[] } {
  const upcoming = trips.filter((t) => t.end >= today).sort((a, b) => (a.start < b.start ? -1 : 1));
  const past = trips.filter((t) => t.end < today).sort((a, b) => (a.end > b.end ? -1 : 1));
  return { upcoming, past };
}

/** Speichert eine Reise (ersetzt gleiche ID) und behält höchstens `TRIP_KEEP`: zuerst fallen die ältesten vergangenen. */
export function upsertTrip(trips: readonly Trip[], trip: Trip, today: string): Trip[] {
  const list = [...trips.filter((t) => t.id !== trip.id), trip];
  if (list.length <= TRIP_KEEP) return list;
  const removable = list
    .filter((t) => t.end < today && t.id !== trip.id)
    .sort((a, b) => (a.end < b.end ? -1 : 1))
    .slice(0, list.length - TRIP_KEEP)
    .map((t) => t.id);
  return list.filter((t) => !removable.includes(t.id));
}

// ═══════════════════════════════════════════════════════════════════════════
// NEUE VORHERSAGE
// ═══════════════════════════════════════════════════════════════════════════

const WARMTH = { winter: 0, autumn: 1, spring: 1, summer: 2 } as const;

/**
 * true, wenn die neue Vorhersage den Koffer betrifft: anderes Jacken-Bedürfnis, Regen oder eine
 * andere Wärmestufe (Winter / Übergang / Sommer). Ein Grad hin oder her zählt nicht.
 */
export function weatherChanged(days: readonly TripDay[], fresh: readonly DayWeather[], lat: number): boolean {
  return changedDays(days, fresh, lat).length > 0;
}

/** Tage, bei denen die neue Vorhersage den Rat ändert. */
export function changedDays(days: readonly TripDay[], fresh: readonly DayWeather[], lat: number): string[] {
  const out: string[] = [];
  for (const d of days) {
    const w = weatherFor(fresh, d.date);
    if (!w) continue;
    const a = tripDayAdvice(d, lat);
    const b = weatherAdvice(w);
    if (a.outer !== b.outer || a.rain !== b.rain || WARMTH[a.season] !== WARMTH[b.season]) out.push(d.date);
  }
  return out;
}

/** Übernimmt die Vorhersage in die Tage (Outfits bleiben unverändert). */
export function applyForecast(days: readonly TripDay[], fresh: readonly DayWeather[]): TripDay[] {
  return days.map((d) => {
    const w = weatherFor(fresh, d.date);
    return w ? { ...d, weather: w, source: 'forecast' as const } : d;
  });
}

/** Kurzfassung einer Vorhersage für den Hinweis: „um 14°, an 2 Tagen Regen“. */
export function forecastHeadline(days: readonly DayWeather[]): string {
  if (!days.length) return '';
  const max = days.map((d) => d.tempMax);
  const lo = Math.round(Math.min(...max));
  const hi = Math.round(Math.max(...max));
  const temp = lo === hi ? `${hi}°` : `${lo}° bis ${hi}°`;
  const wet = days.filter((d) => isWet(d)).length;
  const rain = wet === 0 ? 'trocken' : wet === days.length ? (wet === 1 ? 'Regen' : 'jeden Tag Regen') : wet === 1 ? 'an einem Tag Regen' : `an ${wet} Tagen Regen`;
  return `${temp}, ${rain}`;
}

/** Was sich an den Teilen geändert hat (für „Neu dabei / Nicht mehr nötig“). */
export function piecesDiff(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const a = new Set(before);
  const b = new Set(after);
  return { added: after.filter((id) => !a.has(id)), removed: before.filter((id) => !b.has(id)) };
}

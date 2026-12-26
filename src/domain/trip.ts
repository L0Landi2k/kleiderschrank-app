import { outfitKey, RAIN_UNSUITABLE_SHOES, sortForDisplay, suggestOutfits, type SuggestOptions } from './outfitEngine';
import { matchesAnyTerm, resolveOccasion } from './occasions';
import { addDays } from './rotation';
import {
  CATEGORIES,
  type Category,
  type CustomOccasion,
  type Garment,
  type Occasion,
  type OccasionId,
  type Season,
  type StylePrefs,
  type Trip,
  type TripDay,
  type TripExtra,
  type TripLeg,
} from './types';
import { feltTemperature, isWet, seasonalAdvice, weatherAdvice, weatherFor, type DayWeather, type WeatherAdvice } from './weather';
import { t, tp, locale } from '../i18n';
import { latOn, withLegs } from './tripStops';
import { accessoryHarmony, accessoryKind, dayAccessoryNeeds, GLOVES_UNTIL, pickAccessories, SUNGLASSES_FROM, type AccessoryKind } from './tripAccessories';
import { checklistExtras, garmentLiters, isLayerPiece, luggageCaps, packFill, type TripKind, type TripLuggage } from './packing';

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
 * `fixed` (Datum → Anlass, z. B. aus dem Kalender: „Hochzeit am Samstag“) steht fest; ein dort schon
 * gesetzter Einmal-Anlass wird nicht ein zweites Mal verteilt, der Rest verteilt sich auf die freien Tage.
 */
export function dayOccasions(
  dates: readonly string[],
  occasions: readonly OccasionId[],
  fixed: Readonly<Record<string, OccasionId>> = {},
  /** Einmal-Anlässe, die hier öfter vorkommen dürfen (Reiseart „Ausgehen & Feiern“: Abend reihum). */
  repeat: readonly OccasionId[] = [],
): OccasionId[] {
  const list = [...new Set(occasions)];
  const fixedSet = new Set(dates.map((d) => fixed[d]).filter((o): o is OccasionId => !!o));
  const isOnce = (o: OccasionId) => (ONCE as readonly string[]).includes(o) && !repeat.includes(o);
  const once = list.filter((o) => isOnce(o) && !fixedSet.has(o));
  const base = list.filter((o) => !isOnce(o));
  const free = dates.map((d, i) => (fixed[d] ? -1 : i)).filter((i) => i >= 0);
  const n = free.length;
  const out: OccasionId[] = dates.map((d) => fixed[d] ?? 'casual');
  free.forEach((idx, k) => {
    out[idx] = base.length ? base[k % base.length] : 'casual';
  });
  once.forEach((o, k) => {
    const pos = n >= 2 ? n - 2 - k : 0;
    if (pos >= 0 && pos < n && k < n) out[free[pos]] = o;
  });
  return out;
}

/** Breitengrad fürs Wetter nach Jahreszeit: fest oder je Datum (Reise mit mehreren Orten). */
export type TripLat = number | ((date: string) => number);

function latAt(lat: TripLat, date: string): number {
  return typeof lat === 'function' ? lat(date) : lat;
}

/** Breitengrad je Reisetag (der Ort, an dem man an dem Tag ist). */
export function tripLat(trip: Pick<Trip, 'city'> & Partial<Pick<Trip, 'start' | 'stops'>>): TripLat {
  if (!trip.stops?.length || !trip.start) return trip.city.lat;
  const t = { city: trip.city, start: trip.start, stops: trip.stops };
  return (date: string) => latOn(t, date);
}

/** Wetter-Rat für einen Reisetag: aus der Vorhersage, sonst nach Jahreszeit am Ziel. */
export function tripDayAdvice(day: Pick<TripDay, 'date' | 'weather'>, lat: TripLat): WeatherAdvice {
  return day.weather ? weatherAdvice(day.weather) : seasonalAdvice(day.date, latAt(lat, day.date));
}

/** Die Engine-Angabe zum Wetter eines Reisetags. */
export function tripDayWeather(day: Pick<TripDay, 'date' | 'weather'>, lat: TripLat): NonNullable<SuggestOptions['weather']> {
  const a = tripDayAdvice(day, lat);
  return { season: a.season, outer: a.outer, rain: a.rain };
}

/** Neue Reisetage ohne Outfits: Anlass reihum, Wetter aus der Vorhersage, wo vorhanden. */
export function planTripDays(
  dates: readonly string[],
  occasions: readonly OccasionId[],
  forecast: readonly DayWeather[] = [],
  fixed: Readonly<Record<string, OccasionId>> = {},
  repeat: readonly OccasionId[] = [],
  /** Einzelwetter je Ort an Tagen mit Ortswechsel. */
  legs: Readonly<Record<string, TripLeg[]>> = {},
): TripDay[] {
  const occ = dayOccasions(dates, occasions, fixed, repeat);
  return dates.map((date, i) => {
    const weather = weatherFor(forecast, date);
    return {
      date,
      occasion: occ[i],
      garmentIds: [],
      weather,
      source: weather ? 'forecast' : 'season',
      ...(weather && legs[date] ? { legs: legs[date] } : {}),
    };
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
  /** Für diesen Tag selbst gewählte Teile: gehören zu jedem Vorschlag. */
  pins?: string[];
  /** Bisheriges Outfit – Rückfall, wenn sich um die gewählten Teile herum nichts findet. */
  current?: string[];
}

export interface CapsuleOptions {
  customOccasions?: readonly CustomOccasion[];
  bagMode?: SuggestOptions['bagMode'];
  seed?: number;
  /** Schon gepackte (abgehakte) Teile: kosten nichts, werden also bevorzugt wiederverwendet. */
  keep?: readonly string[];
  /** Länge der Reise in Tagen (ab drei Tagen ist das zweite Paar Schuhe frei). Standard: Zahl der Eingabetage. */
  tripDays?: number;
  /** Deckel je Kategorie (Standard `CAPSULE_CAPS`; kleines Gepäck = strenger). */
  caps?: Partial<Record<Category, number>>;
  /** Abzug je Liter für neue Teile (0 = Platz egal). Kleines Gepäck rechnet mit höheren Werten. */
  volumeWeight?: number;
  /** Höchstanteil der Tage je Ober-/Unterteil (Standard 0,6); bei wenig Platz darf öfter wiederholt werden. */
  maxShare?: number;
  /** Für die Reise herausgenommene Teile: kommen in keinen Vorschlag. */
  exclude?: readonly string[];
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
export const CAPSULE_CAPS: Partial<Record<Category, number>> = {
  shoes: 3,
  outerwear: 2,
  bags: 2,
};

/** Ab so vielen Reisetagen kostet das zweite Paar Schuhe nichts (ein Paar für alles wirkt unglaubwürdig). */
const SECOND_SHOES_FROM_DAYS = 3;

/**
 * Schuhe, die bei Regen im Koffer nichts taugen: offene Schuhe wie in der Engine, dazu luftige
 * Materialien (perforiert, Canvas, Mesh, Leinen) – auf Reisen gibt es keine Ausweichschuhe zu Hause.
 */
export const TRIP_RAIN_UNSUITABLE_SHOES: readonly string[] = [
  ...RAIN_UNSUITABLE_SHOES,
  'perforiert',
  'canvas',
  'mesh',
  'leinen',
  'stoffschuh',
  'nubuk',
  'wildleder',
  'velours',
];

/** Jacken, die Regen abkönnen; gibt es eine, kommt sie an Regentagen statt Blazer und Strick mit. */
export const RAIN_OUTERWEAR: readonly string[] = [
  'nylon',
  'regen',
  'trench',
  'parka',
  'wasserdicht',
  'windbreaker',
  'softshell',
  'funktion',
  'anorak',
  'wachs',
  'gummi',
];

/** Abend und Festlich (auch eigene Anlässe, die sie einschließen): Schuhe und Tasche gehören zum Anlass. */
function isDressy(occasion: OccasionId, customs: readonly CustomOccasion[] | undefined): boolean {
  const rule = resolveOccasion(occasion, customs);
  return (ONCE as readonly string[]).includes(rule.id) || rule.includes.some((o) => ONCE.includes(o));
}

/** Ober- und Unterteile: an höchstens so vielen Tagen (Anteil der Reise), damit es nicht eintönig wird. */
const MAX_SHARE_PER_PIECE = 0.6;
const LIMITED: readonly Category[] = ['tops', 'bottoms', 'dresses'];

/** Teile, die nicht an zwei Tagen hintereinander vorkommen sollen. */
const BASE_TOPS: readonly Category[] = ['tops', 'dresses'];

// ── Selbst gewählte Teile ────────────────────────────────────────────────

/** Schließen sich zwei Teile in einem Outfit aus? (Zwei Hosen, Kleid und Oberteil, zwei Schals.) */
export function conflicts(a: Garment, b: Garment): boolean {
  if (a.category === 'jewelry' || b.category === 'jewelry') return false;
  if (a.category === 'accessories' && b.category === 'accessories') {
    const kind = accessoryKind(a);
    return !!kind && kind === accessoryKind(b);
  }
  if (a.category === b.category) return true;
  const base = (g: Garment) => g.category === 'tops' || g.category === 'bottoms';
  return (a.category === 'dresses' && base(b)) || (b.category === 'dresses' && base(a));
}

/** Setzt `pins` in ein Outfit ein; was sich mit ihnen ausschließt, fällt heraus. */
export function applyPins(ids: readonly string[], pins: readonly string[], byId: ReadonlyMap<string, Garment>): string[] {
  let items = ids.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  for (const id of pins) {
    const pin = byId.get(id);
    if (pin) items = [...items.filter((g) => g.id !== id && !conflicts(g, pin)), pin];
  }
  return sortForDisplay(items).map((g) => g.id);
}

/** Vollständig angezogen: Kleid oder Ober- und Unterteil. */
export function isCompleteOutfit(ids: readonly string[], byId: ReadonlyMap<string, Garment>): boolean {
  const cats = new Set(ids.map((id) => byId.get(id)?.category));
  return cats.has('dresses') || (cats.has('tops') && cats.has('bottoms'));
}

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
  /** Länge der Reise in Tagen. */
  tripDays: number;
  /** An wie vielen anderen Tagen ein Teil schon verplant ist. */
  useCount: ReadonlyMap<string, number>;
  /** Selbst gewählte Teile dieses Tages. */
  pins?: readonly string[];
}

function pinsOf(ctx: PickContext): Garment[] {
  return (ctx.pins ?? []).map((id) => ctx.byId.get(id)).filter((g): g is Garment => !!g && !g.archivedAt);
}

/** Tagespool: Kategorien am Deckel nur noch mit verplanten Teilen; bei Regen ohne offene Schuhe. */
function dayPool(ctx: PickContext, avoidNeighbours: boolean, limitUse: boolean): Garment[] {
  const maxUse = Math.max(2, Math.ceil(ctx.tripDays * (ctx.opts.maxShare ?? MAX_SHARE_PER_PIECE)));
  const caps = ctx.opts.caps ?? CAPSULE_CAPS;
  const count = new Map<Category, number>();
  for (const id of ctx.used) {
    const g = ctx.byId.get(id);
    if (g) count.set(g.category, (count.get(g.category) ?? 0) + 1);
  }
  let pool = ctx.pool.filter((g) => {
    const cap = caps[g.category];
    if (cap != null && (count.get(g.category) ?? 0) >= cap && !ctx.used.has(g.id)) return false;
    if (avoidNeighbours && ctx.neighbourTops.has(g.id)) return false;
    if (limitUse && LIMITED.includes(g.category) && (ctx.useCount.get(g.id) ?? 0) >= maxUse) return false;
    return true;
  });
  if (ctx.weather?.rain) {
    const closed = pool.filter((g) => g.category === 'shoes' && !matchesAnyTerm(g, TRIP_RAIN_UNSUITABLE_SHOES));
    if (closed.length) pool = pool.filter((g) => g.category !== 'shoes' || closed.includes(g));
    // Regenjacke (zur Jahreszeit passend) statt Strickblazer – am Abend darf es die schönere Jacke sein.
    if (!isDressy(ctx.occasion, ctx.opts.customOccasions)) {
      const season = ctx.weather.season;
      const proof = pool.filter(
        (g) => g.category === 'outerwear' && matchesAnyTerm(g, RAIN_OUTERWEAR) && (!g.seasons.length || g.seasons.includes(season)),
      );
      if (proof.length) pool = pool.filter((g) => g.category !== 'outerwear' || proof.includes(g));
    }
  }
  const pins = pinsOf(ctx);
  if (pins.length) {
    // Selbst Gewähltes steht fest: nichts daneben anbieten, was sich ausschließt, und nicht an Saison oder
    // Anlass scheitern lassen (sonst würde die Engine den Filter auch für die übrigen Teile aufgeben).
    pool = pool.filter((g) => !pins.some((p) => p.id === g.id || conflicts(p, g)));
    pool.push(...pins.map((g) => ({ ...g, seasons: [], occasions: [...new Set([...g.occasions, ctx.occasion])] })));
  }
  return pool;
}

/** Passt ein Vorschlag zum Wetter? (Jacke, wo sie Pflicht ist; keine offenen Schuhe im Regen.) */
function fitsWeather(items: Garment[], ctx: Pick<PickContext, 'weather' | 'occasion' | 'opts'>, pool: readonly Garment[]): boolean {
  const w = ctx.weather;
  if (!w) return true;
  const rule = resolveOccasion(ctx.occasion, ctx.opts.customOccasions);
  // Jacke: wo sie Pflicht ist, und bei Regen auch dann, wenn sie nur „optional“ wäre.
  const needsOuter = (w.outer === 'required' && !rule.relaxed) || (w.rain && w.outer !== 'none');
  if (needsOuter && pool.some((g) => g.category === 'outerwear')) {
    if (!items.some((g) => g.category === 'outerwear')) return false;
  }
  if (w.rain && items.some((g) => g.category === 'shoes' && matchesAnyTerm(g, TRIP_RAIN_UNSUITABLE_SHOES))) return false;
  return true;
}

/** Jahreszeiten gleicher Wärme (Übergang): Frühling und Herbst sind austauschbar. */
const SAME_WARMTH: Record<Season, readonly Season[]> = {
  winter: ['winter'],
  spring: ['spring', 'autumn'],
  autumn: ['autumn', 'spring'],
  summer: ['summer'],
};

/**
 * Passt ein schon gewähltes Outfit noch zum (neuen) Wetter? Jacke wo nötig, keine luftigen Schuhe
 * im Regen und keine Teile, die nur für eine andere Wärmestufe getaggt sind.
 */
export function outfitFitsWeather(
  garmentIds: readonly string[],
  garments: readonly Garment[],
  occasion: OccasionId,
  weather: NonNullable<SuggestOptions['weather']>,
  customOccasions?: readonly CustomOccasion[],
): boolean {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const items = garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  if (!items.length) return false;
  const pool = garments.filter((g) => !g.archivedAt);
  const ok = SAME_WARMTH[weather.season];
  if (items.some((g) => g.seasons.length && !g.seasons.some((s) => ok.includes(s)))) return false;
  const ctx = { weather, occasion, opts: { customOccasions } } as Pick<PickContext, 'weather' | 'occasion' | 'opts'>;
  return fitsWeather(items, ctx, pool);
}

/**
 * Abzug für Teile, die neu in den Koffer kämen. Ausnahmen: Am Abend kosten Schuhe und Tasche nichts
 * (Clutch und Stiefel statt Slipper und Shopper), und ab drei Tagen ist das zweite Paar Schuhe frei.
 */
function newPieceCost(ids: readonly string[], ctx: PickContext): number {
  const keep = new Set(ctx.opts.keep ?? []);
  const dressy = isDressy(ctx.occasion, ctx.opts.customOccasions);
  let shoesPacked = 0;
  for (const id of new Set([...ctx.used, ...keep])) if (ctx.byId.get(id)?.category === 'shoes') shoesPacked++;
  const perLiter = ctx.opts.volumeWeight ?? 0;
  let p = 0;
  for (const id of ids) {
    if (ctx.used.has(id) || keep.has(id)) continue;
    const g = ctx.byId.get(id);
    if (!g) continue;
    // Platz kostet immer, auch bei den Ausnahmen unten (kleines Gepäck: lieber wiederholen).
    p += perLiter * garmentLiters(g);
    if (dressy && (g.category === 'shoes' || g.category === 'bags')) continue;
    if (g.category === 'shoes' && shoesPacked < 2 && ctx.tripDays >= SECOND_SHOES_FROM_DAYS) continue;
    p += NEW_PIECE_PENALTY[g.category];
  }
  return p;
}

/**
 * Bestes Outfit für einen Tag: Engine-Vorschläge, bewertet mit Punktzahl minus Abzug für neue Teile.
 * Stufen: streng (kein Oberteil vom Vortag, kein Teil an zu vielen Tagen, kein Outfit doppelt) →
 * Oberteil vom Nachbartag erlaubt → Teile beliebig oft → ein Outfit darf sich wiederholen (nur bei
 * sehr kleinem Schrank). Ohne Treffer: undefined.
 */
function pickOutfit(ctx: PickContext): string[] | undefined {
  const stages: {
    avoidNeighbours: boolean;
    limitUse: boolean;
    allowRepeat: boolean;
  }[] = [
    { avoidNeighbours: true, limitUse: true, allowRepeat: false },
    { avoidNeighbours: false, limitUse: true, allowRepeat: false },
    { avoidNeighbours: true, limitUse: false, allowRepeat: false },
    { avoidNeighbours: true, limitUse: false, allowRepeat: true },
  ];
  const pins = pinsOf(ctx);
  const pinIds = pins.map((g) => g.id);
  const anchor = pins.find((g) => LIMITED.includes(g.category)) ?? pins[0];
  for (const stage of stages) {
    const pool = dayPool(ctx, stage.avoidNeighbours, stage.limitUse);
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
      anchorGarmentId: anchor?.id,
    });
    const excluded = new Set(exclude);
    const full = pinIds.length
      ? list.map((s) => {
          const garmentIds = applyPins(s.garmentIds, pinIds, ctx.byId);
          return { ...s, garmentIds, key: outfitKey(garmentIds) };
        })
      : list;
    const candidates = full.filter((s) => !excluded.has(s.key));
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
  if (d.pins?.length) return 50;
  const rule = resolveOccasion(d.occasion, customs);
  return (rule.formal ? 8 : 0) + (rule.formality[0] >= 3 ? 4 : 0) + (d.weather?.outer === 'required' ? 2 : 0) + (d.weather?.rain ? 1 : 0);
}

/**
 * Baut die Kapsel für alle Tage (deterministisch je `seed`). Deckel: höchstens 3 Paar Schuhe,
 * 2 Jacken, 2 Taschen. Dasselbe Oberteil nie an zwei Tagen hintereinander, dasselbe Outfit nie doppelt
 * (außer der Schrank gibt nichts anderes her). Tage ohne Vorschlag landen in `gaps`.
 */
export function buildCapsule(garments: Garment[], prefs: StylePrefs, days: readonly CapsuleInput[], opts: CapsuleOptions = {}): Capsule {
  const excluded = new Set(opts.exclude ?? []);
  const pool = garments.filter((g) => !g.archivedAt && !excluded.has(g.id) && !accessoryKind(g));
  const byId = new Map(garments.map((g) => [g.id, g]));
  const seed = opts.seed ?? 1;
  const assigned = new Map<string, string[]>();
  const used = new Set<string>();
  const usedKeys = new Set<string>();
  const useCount = new Map<string, number>();

  const order = days
    .map((d, i) => ({ d, i }))
    .sort((a, b) => constraint(b.d, opts.customOccasions) - constraint(a.d, opts.customOccasions) || a.i - b.i);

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
        tripDays: opts.tripDays ?? days.length,
        useCount,
        pins: d.pins,
      });
      // Um das selbst Gewählte herum fand sich nichts: bisheriges Outfit mit diesen Teilen behalten.
      if (!ids && d.pins?.length) ids = applyPins((d.current ?? []).filter((id) => !excluded.has(id)), d.pins, byId);
    }
    if (!ids?.length) continue;
    assigned.set(d.date, ids);
    for (const id of ids) {
      used.add(id);
      useCount.set(id, (useCount.get(id) ?? 0) + 1);
    }
    usedKeys.add(outfitKey(ids));
  }

  const out = days.map((d) => ({
    date: d.date,
    garmentIds: assigned.get(d.date) ?? [],
  }));
  return {
    days: out,
    pieces: [...new Set(out.flatMap((d) => d.garmentIds))],
    gaps: out.filter((d) => !d.garmentIds.length).map((d) => d.date),
  };
}

/** Eingaben der Kapsel aus einer Reise (von Hand gewählte Tage bleiben fest). */
export function capsuleInputs(trip: Pick<Trip, 'days' | 'city'> & Partial<Pick<Trip, 'start' | 'stops'>>): CapsuleInput[] {
  return trip.days.map((d) => ({
    date: d.date,
    occasion: d.occasion,
    weather: tripDayWeather(d, tripLat(trip)),
    lockedIds: d.locked && d.garmentIds.length ? d.garmentIds : undefined,
    pins: d.pins,
    current: d.garmentIds,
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
  const inputs = capsuleInputs(trip);
  const base: CapsuleOptions = {
    ...opts,
    seed: trip.seed,
    keep: [...trip.packed, ...prefer, ...(trip.extraIds ?? [])],
    exclude: trip.excludedIds,
  };
  const byId = new Map(garments.map((g) => [g.id, g]));
  const resolve = (ids: readonly string[]) => ids.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  // „Für alle Fälle“ und zusätzlich Eingepacktes braucht auch Platz.
  const reserve = [...new Set([...(trip.reserveIds ?? []), ...(trip.extraIds ?? [])])];
  const accessoriesFor = (dayIds: string[][]) =>
    tripAccessories({ ...trip, days: trip.days.map((d, i) => ({ ...d, garmentIds: dayIds[i] })) }, garments, prefs);

  let capsule: Capsule;
  let extras: TripExtra[];
  let accessories: string[];
  const extrasFor = (dayIds: string[][], acc: readonly string[], layers: readonly string[] = []) =>
    refreshExtras(
      trip.extras,
      defaultExtras(
        trip.days.map((d, i) => ({ ...d, garmentIds: dayIds[i] })),
        tripLat(trip),
        {
          kinds: trip.kinds,
          luggage: trip.luggage,
          pieces: resolve([...dayIds.flat(), ...layers, ...reserve, ...acc]),
          skipped: trip.slotsSkipped,
        },
      ),
    );

  if (!trip.luggage) {
    capsule = buildCapsule(garments, prefs, inputs, base);
    accessories = accessoriesFor(capsule.days.map((d) => d.garmentIds));
    extras = extrasFor(
      capsule.days.map((d) => d.garmentIds),
      accessories,
    );
  } else {
    // Packmaß: erst wie gewohnt, dann mit steigendem Platz-Abzug, bis es passt. Passt es nie,
    // bleibt die kleinste Variante (die Oberfläche zeigt, wie viel zu viel ist).
    const luggage = trip.luggage;
    let best: { capsule: Capsule; extras: TripExtra[]; accessories: string[]; free: number } | undefined;
    for (const [w, share] of PACK_STEPS) {
      const c = buildCapsule(garments, prefs, inputs, {
        ...base,
        caps: luggageCaps(luggage.size),
        volumeWeight: w,
        maxShare: share,
      });
      const dayIds = c.days.map((d) => d.garmentIds);
      const acc = accessoriesFor(dayIds);
      const ex = extrasFor(dayIds, acc);
      const fill = packFill(luggage, resolve([...new Set([...c.pieces, ...reserve, ...acc])]), ex);
      // Lücken wiegen schwerer als ein voller Koffer: nie Tage leer lassen, nur um Platz zu sparen.
      const better =
        !best || c.gaps.length < best.capsule.gaps.length || (c.gaps.length === best.capsule.gaps.length && best.free < 0 && fill.free > best.free);
      if (better) best = { capsule: c, extras: ex, accessories: acc, free: fill.free };
      if (fill.free >= 0 && c.gaps.length <= best!.capsule.gaps.length) {
        best = { capsule: c, extras: ex, accessories: acc, free: fill.free };
        break;
      }
    }
    capsule = best!.capsule;
    extras = best!.extras;
    accessories = best!.accessories;
  }

  const days = trip.days.map((d, i) => ({
    ...d,
    garmentIds: capsule.days[i].garmentIds,
  }));
  const out = new Set(trip.excludedIds ?? []);
  const layer = trip.slotsSkipped?.includes('layer')
    ? undefined
    : pickLayer(
        trip,
        days,
        garments.filter((g) => !out.has(g.id) || days.some((d) => d.garmentIds.includes(g.id))),
        prefs,
        reserve,
      );
  let layerIds = layer ? [layer.id] : [];
  if (layer && trip.luggage) {
    // Die Extra-Schicht nur, wenn sie noch reinpasst.
    const fill = packFill(trip.luggage, resolve([...new Set([...capsule.pieces, ...reserve, ...accessories, layer.id])]), extras);
    if (fill.free < 0) layerIds = [];
  }
  if (layerIds.length)
    extras = extrasFor(
      days.map((d) => d.garmentIds),
      accessories,
      layerIds,
    );
  return { ...trip, days, extras, layerIds, accessoryIds: accessories };
}

// ── Accessoires fürs Wetter ───────────────────────────────────────────────

type AccessoryTrip = Pick<Trip, 'days' | 'city'> & Partial<Pick<Trip, 'start' | 'stops' | 'accessoryIds' | 'extraIds' | 'excludedIds' | 'slotsSkipped' | 'packed'>>;

/**
 * Mütze, Schal, Sonnenbrille … wählt nicht die Outfit-Engine (sie legt höchstens ein Accessoire dazu, ohne aufs
 * Wetter zu schauen), sondern diese Funktion für die ganze Reise: aus dem Schrank, zu den Outfits der Tage, an denen man sie braucht.
 */
export function tripAccessories(trip: AccessoryTrip, garments: readonly Garment[], prefs?: StylePrefs): string[] {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const lat = tripLat(trip);
  const out = new Set(trip.excludedIds ?? []);
  const skip = new Set((trip.slotsSkipped ?? []) as AccessoryKind[]);
  // Von Hand Eingepacktes und im Outfit Getragenes deckt seine Art schon ab.
  for (const id of [...(trip.extraIds ?? []), ...trip.days.flatMap((d) => d.garmentIds)]) {
    const g = byId.get(id);
    const kind = g && accessoryKind(g);
    if (kind) skip.add(kind);
  }
  return pickAccessories({
    days: trip.days
      .filter((d) => d.garmentIds.length)
      .map((d) => ({
        needs: dayAccessoryNeeds(d, tripDayAdvice(d, lat)),
        outfit: d.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g),
      })),
    pool: garments.filter((g) => !out.has(g.id)),
    prefs,
    skip,
    current: trip.accessoryIds,
    packed: trip.packed,
  }).map((g) => g.id);
}

/** Accessoires, die an einem Reisetag zum Outfit dazukommen („Dazu: Schal, Mütze“). */
export function dayAccessories(trip: AccessoryTrip, day: TripDay, garments: readonly Garment[]): Garment[] {
  if (!day.garmentIds.length) return [];
  const byId = new Map(garments.map((g) => [g.id, g]));
  const lat = tripLat(trip);
  const needs = (d: TripDay) => dayAccessoryNeeds(d, tripDayAdvice(d, lat));
  const today = needs(day);
  const worn = day.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  const own = new Set(trip.extraIds ?? []);
  return [...new Set([...(trip.extraIds ?? []), ...(trip.accessoryIds ?? [])])]
    .map((id) => byId.get(id))
    .filter((g): g is Garment => {
      const kind = g && accessoryKind(g);
      if (!g || !kind || worn.some((w) => conflicts(w, g))) return false;
      // Selbst eingepackt, obwohl das Wetter es nirgends verlangt: dann als Mode-Accessoire an jedem Tag.
      return today.includes(kind) || (own.has(g.id) && !trip.days.some((d) => needs(d).includes(kind)));
    });
}

/** Passt ein Accessoire farblich zu den Outfits, zu denen es getragen wird? (Für die Begründung in der Liste.) */
export function accessoryMatches(trip: AccessoryTrip, g: Garment, garments: readonly Garment[]): boolean {
  const byId = new Map(garments.map((x) => [x.id, x]));
  const days = trip.days.filter((d) => dayAccessories(trip, d, garments).some((x) => x.id === g.id));
  if (!days.length) return false;
  const outfit = (d: TripDay) => d.garmentIds.map((id) => byId.get(id)).filter((x): x is Garment => !!x);
  return days.reduce((a, d) => a + accessoryHarmony(g, outfit(d)), 0) / days.length >= 0.35;
}

/** Platz-Abzug je Liter und erlaubter Wiederholungsanteil, Stufe für Stufe enger. */
const PACK_STEPS: readonly (readonly [number, number])[] = [
  [0, MAX_SHARE_PER_PIECE],
  [1, MAX_SHARE_PER_PIECE],
  [2.5, 0.75],
  [5, 0.85],
  [10, 1],
];

/** Braucht die Reise eine Schicht zum Drüberziehen? Nicht im Hochsommer, sonst ja (Abende, Flugzeug, Wetterwechsel). */
function needsLayer(days: readonly TripDay[], lat: TripLat): boolean {
  return days.some((d) => (d.weather ? d.weather.tempMin <= 15 || feltTemperature(d.weather) <= 20 : tripDayAdvice(d, lat).season !== 'summer'));
}

const NEUTRAL_COLORS = new Set(['black', 'white', 'cream', 'beige', 'camel', 'grey', 'navy', 'brown']);

/**
 * Zwiebellook: Ist kein Strickteil dabei, kommt eines zum Drüberziehen mit – möglichst neutral, passend
 * zur Jahreszeit und zur Formalität der Reise. So lässt sich ein Hemd mit Pullover zweimal anders tragen.
 */
export function pickLayer(
  trip: Pick<Trip, 'city' | 'kinds'> & Partial<Pick<Trip, 'start' | 'stops'>>,
  days: readonly TripDay[],
  garments: readonly Garment[],
  prefs?: StylePrefs,
  /** Schon eingepackte Reserve-Teile (ein Strick darunter macht die Extra-Schicht überflüssig). */
  reserve: readonly string[] = [],
): Garment | undefined {
  if (!days.length || !needsLayer(days, tripLat(trip))) return undefined;
  const byId = new Map(garments.map((g) => [g.id, g]));
  const pieces = [...new Set([...days.flatMap((d) => d.garmentIds), ...reserve])].map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  if (pieces.some(isLayerPiece)) return undefined;
  const bases = pieces.filter((g) => g.category === 'tops');
  if (!bases.length) return undefined;
  const seasons = new Set(days.map((d) => tripDayAdvice(d, tripLat(trip)).season));
  const formality = pieces.reduce((a, g) => a + g.formality, 0) / pieces.length;
  const liked = (g: Garment) => prefs?.garment[g.id] ?? 0;
  const candidates = garments.filter(
    (g) => !g.archivedAt && g.category === 'tops' && isLayerPiece(g) && liked(g) > -2 && (!g.seasons.length || g.seasons.some((s) => seasons.has(s))),
  );
  const score = (g: Garment) =>
    (NEUTRAL_COLORS.has(g.colors[0]?.name ?? '') ? 3 : 0) -
    Math.abs(g.formality - formality) +
    (g.favorite ? 1 : 0) +
    Math.max(-1, Math.min(1, liked(g))) -
    garmentLiters(g) * 0.2;
  return candidates.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0];
}

/**
 * „Anderes Outfit“ für einen Tag: nächster Vorschlag, der möglichst Teile nutzt, die ohnehin
 * mitkommen (andere Tage oder schon gepackt). `excludeKeys`: schon gezeigte Outfits dieses Tages.
 */
export function nextOutfitFor(
  garments: Garment[],
  prefs: StylePrefs,
  trip: Pick<Trip, 'days' | 'packed' | 'city'> & Partial<Pick<Trip, 'start' | 'stops' | 'extraIds' | 'excludedIds'>>,
  date: string,
  opts: Omit<CapsuleOptions, 'keep'> & { excludeKeys?: readonly string[] } = {},
): string[] | undefined {
  const day = trip.days.find((d) => d.date === date);
  if (!day) return undefined;
  const excluded = new Set(trip.excludedIds ?? []);
  const pool = garments.filter((g) => !g.archivedAt && !excluded.has(g.id) && !accessoryKind(g));
  const byId = new Map(garments.map((g) => [g.id, g]));
  const others = trip.days.filter((d) => d.date !== date);
  const used = new Set(others.flatMap((d) => d.garmentIds));
  const useCount = new Map<string, number>();
  for (const id of others.flatMap((d) => d.garmentIds)) useCount.set(id, (useCount.get(id) ?? 0) + 1);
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
    weather: tripDayWeather(day, tripLat(trip)),
    opts: { ...opts, keep: [...trip.packed, ...(trip.extraIds ?? [])] },
    seed: (opts.seed ?? 1) * 101 + exclude.length * 7 + 3,
    used,
    usedKeys,
    neighbourTops,
    excludeKeys: exclude,
    tripDays: opts.tripDays ?? trip.days.length,
    useCount,
    pins: day.pins,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// PACKLISTE
// ═══════════════════════════════════════════════════════════════════════════

export interface PackItem {
  garment: Garment;
  /** An wie vielen Tagen das Teil getragen wird (0 = Extra-Schicht ohne festen Tag). */
  days: number;
  packed: boolean;
  /** Zum Drüberziehen eingepackt. */
  layer?: boolean;
  /** „Für alle Fälle“ eingepackt (Regen, Kälte), ohne festen Tag. */
  reserve?: boolean;
  /** Mütze, Schal …: zum Wetter gewählt, `days` = Tage, an denen es dazukommt. */
  accessory?: boolean;
  /** Von der Nutzerin selbst gewählt (bleibt bei Neuberechnungen). */
  own?: boolean;
}

/** Teile der Reise nach Kategorie, je Gruppe die meistgetragenen zuerst. Gelöschte Teile fehlen. */
export function packGroups(
  trip: Pick<Trip, 'days' | 'packed' | 'layerIds' | 'city'> & Partial<Pick<Trip, 'reserveIds' | 'accessoryIds' | 'extraIds' | 'start' | 'stops'>>,
  garments: readonly Garment[],
): { category: Category; items: PackItem[] }[] {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const counts = new Map<string, number>();
  for (const d of trip.days) for (const id of new Set(d.garmentIds)) counts.set(id, (counts.get(id) ?? 0) + 1);
  const accessories = new Set<string>();
  for (const d of trip.days)
    for (const g of dayAccessories(trip, d, garments)) {
      accessories.add(g.id);
      counts.set(g.id, (counts.get(g.id) ?? 0) + 1);
    }
  for (const id of trip.accessoryIds ?? []) if (!counts.has(id)) counts.set(id, 0);
  const extra = new Set(trip.extraIds ?? []);
  for (const id of extra) if (!counts.has(id)) counts.set(id, 0);
  const pinned = new Set([...extra, ...trip.days.flatMap((d) => d.pins ?? [])]);
  const layers = new Set(trip.layerIds ?? []);
  for (const id of layers) if (!counts.has(id)) counts.set(id, 0);
  const reserve = new Set(trip.reserveIds ?? []);
  for (const id of reserve) if (!counts.has(id)) counts.set(id, 0);
  const packed = new Set(trip.packed);
  const groups: { category: Category; items: PackItem[] }[] = [];
  for (const category of CATEGORIES) {
    const items: PackItem[] = [];
    for (const [id, days] of counts) {
      const g = byId.get(id);
      if (g && g.category === category)
        items.push({
          garment: g,
          days,
          packed: packed.has(id),
          layer: layers.has(id) && days === 0,
          reserve: reserve.has(id) && !layers.has(id) && days === 0,
          accessory: accessories.has(id),
          own: pinned.has(id),
        });
    }
    if (!items.length) continue;
    items.sort((a, b) => b.days - a.days || a.garment.name.localeCompare(b.garment.name, locale()));
    groups.push({ category, items });
  }
  return groups;
}

/** Alle Teile der Reise (Vereinigung über die Tage, Extra-Schicht, „Für alle Fälle“, Accessoires und Zusätzliches). */
export function tripPieces(trip: Pick<Trip, 'days' | 'layerIds'> & Partial<Pick<Trip, 'reserveIds' | 'accessoryIds' | 'extraIds'>>): string[] {
  return [
    ...new Set([
      ...trip.days.flatMap((d) => d.garmentIds),
      ...(trip.layerIds ?? []),
      ...(trip.reserveIds ?? []),
      ...(trip.accessoryIds ?? []),
      ...(trip.extraIds ?? []),
    ]),
  ];
}

/** Fortschritt der Packliste: Teile plus „Außerdem“. */
export function packProgress(
  trip: Pick<Trip, 'days' | 'packed' | 'extras' | 'layerIds'> & Partial<Pick<Trip, 'reserveIds' | 'accessoryIds' | 'extraIds'>>,
): { done: number; total: number } {
  const pieces = tripPieces(trip);
  const packed = new Set(trip.packed);
  const done = pieces.filter((id) => packed.has(id)).length + trip.extras.filter((e) => e.packed).length;
  return { done, total: pieces.length + trip.extras.length };
}

/**
 * Checkliste „Außerdem“: Wäsche, Wetter, Reiseart (Bade-Garderobe, Sport, Berge), Pflege, Technik und
 * Papiere – siehe `checklistExtras`. Ohne Reiseart und Gepäck bleibt es bei der Grundausstattung.
 */
export function defaultExtras(
  days: readonly TripDay[],
  lat: TripLat = 50,
  ctx: {
    kinds?: readonly TripKind[];
    luggage?: TripLuggage;
    pieces?: readonly Garment[];
    /** Abgelehnte Accessoire-Arten: auch nicht als Listenpunkt. */
    skipped?: readonly string[];
  } = {},
): TripExtra[] {
  const pieces = ctx.pieces ?? [];
  const wet = days.some((d) => d.weather && isWet(d.weather));
  const hot = days.some((d) => (d.weather ? feltTemperature(d.weather) >= SUNGLASSES_FROM : seasonalAdvice(d.date, latAt(lat, d.date)).season === 'summer'));
  const cold = days.some((d) => (d.weather ? feltTemperature(d.weather) <= GLOVES_UNTIL : seasonalAdvice(d.date, latAt(lat, d.date)).season === 'winter'));
  const covered = new Set((ctx.skipped ?? []) as AccessoryKind[]);
  for (const g of pieces) {
    const kind = accessoryKind(g);
    if (kind) covered.add(kind);
  }
  return checklistExtras({
    covered,
    days: days.length,
    kinds: ctx.kinds ?? [],
    luggage: ctx.luggage,
    wet,
    hot,
    cold,
    hasRainJacket: pieces.some((g) => g.category === 'outerwear' && matchesAnyTerm(g, RAIN_OUTERWEAR)),
    hasSportShoes: pieces.some((g) => g.category === 'shoes' && matchesAnyTerm(g, ['sport', 'lauf', 'running', 'trainer', 'turnschuh'])),
  });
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
      out.push({ ...e, label: d.label, group: d.group, liters: d.liters });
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
    const touched =
      t.packed.some((id) => removed.has(id)) ||
      t.days.some((d) => d.garmentIds.some((id) => removed.has(id))) ||
      (t.layerIds ?? []).some((id) => removed.has(id)) ||
      [...(t.reserveIds ?? []), ...(t.accessoryIds ?? []), ...(t.extraIds ?? []), ...(t.excludedIds ?? [])].some((id) => removed.has(id));
    if (!touched) return t;
    return {
      ...t,
      layerIds: t.layerIds?.filter((id) => !removed.has(id)),
      reserveIds: t.reserveIds?.filter((id) => !removed.has(id)),
      accessoryIds: t.accessoryIds?.filter((id) => !removed.has(id)),
      extraIds: t.extraIds?.filter((id) => !removed.has(id)),
      excludedIds: t.excludedIds?.filter((id) => !removed.has(id)),
      packed: t.packed.filter((id) => !removed.has(id)),
      days: t.days.map((d) => (d.garmentIds.some((id) => removed.has(id)) ? { ...d, garmentIds: d.garmentIds.filter((id) => !removed.has(id)), ...(d.pins ? { pins: d.pins.filter((id) => !removed.has(id)) } : {}) } : d)),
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
export function weatherChanged(days: readonly TripDay[], fresh: readonly DayWeather[], lat: TripLat): boolean {
  return changedDays(days, fresh, lat).length > 0;
}

/** Tage, bei denen die neue Vorhersage den Rat ändert. */
export function changedDays(days: readonly TripDay[], fresh: readonly DayWeather[], lat: TripLat): string[] {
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

/** Übernimmt die Vorhersage in die Tage (Outfits bleiben unverändert). `legs`: Einzelwetter an Wechseltagen. */
export function applyForecast(days: readonly TripDay[], fresh: readonly DayWeather[], legs?: Readonly<Record<string, TripLeg[]>>): TripDay[] {
  const updated = days.map((d) => {
    const w = weatherFor(fresh, d.date);
    return w ? { ...d, weather: w, source: 'forecast' as const } : d;
  });
  return withLegs(updated, legs, new Set(fresh.map((w) => w.date)));
}

/**
 * Was mit einer Vorhersage passiert, die den Rat ändert: Unterwegs wird sie still übernommen (der Koffer
 * ist gepackt), vorher wird gefragt – höchstens einmal am Tag, sonst wartet sie bis morgen.
 */
export function forecastAction(trip: Pick<Trip, 'start' | 'askedOn'>, today: string): 'apply' | 'ask' | 'wait' {
  if (today >= trip.start) return 'apply';
  return trip.askedOn === today ? 'wait' : 'ask';
}

/** „Die Vorhersage ist da“ (erste echte Vorhersage für diese Tage) oder „hat sich geändert“. */
export function forecastNews(days: readonly TripDay[], changed: readonly string[]): 'first' | 'changed' {
  const set = new Set(changed);
  return days.some((d) => set.has(d.date) && d.source === 'forecast') ? 'changed' : 'first';
}

/**
 * „Anpassen“: neue Vorhersage übernehmen und nur Tage neu wählen, deren Outfit nicht mehr zum Wetter
 * passt. Unveränderte und noch passende Tage behalten ihr Outfit; der bisherige Koffer kostet nichts.
 */
export function adaptTripToForecast(
  trip: Trip,
  fresh: readonly DayWeather[],
  changed: readonly string[],
  garments: Garment[],
  prefs: StylePrefs,
  opts: Omit<CapsuleOptions, 'seed' | 'keep'> = {},
  legs?: Readonly<Record<string, TripLeg[]>>,
): Trip {
  const days = applyForecast(trip.days, fresh, legs);
  const set = new Set(changed);
  const lat = tripLat(trip);
  const refit = (d: TripDay) =>
    set.has(d.date) &&
    !d.locked &&
    (!d.garmentIds.length || !outfitFitsWeather(d.garmentIds, garments, d.occasion, tripDayWeather(d, lat), opts.customOccasions));
  const pinned = days.map((d) => (refit(d) || d.locked || !d.garmentIds.length ? d : { ...d, locked: true }));
  const filled = fillTrip({ ...trip, days: pinned }, garments, prefs, opts, tripPieces(trip));
  return {
    ...filled,
    days: filled.days.map((d, i) => ({ ...d, locked: days[i].locked })),
  };
}

/** Kurzfassung einer Vorhersage für den Hinweis: „um 14°, an 2 Tagen Regen“. */
export function forecastHeadline(days: readonly DayWeather[]): string {
  if (!days.length) return '';
  const max = days.map((d) => d.tempMax);
  const lo = Math.round(Math.min(...max));
  const hi = Math.round(Math.max(...max));
  const temp = lo === hi ? `${hi}°` : t('{lo}° bis {hi}°', { lo, hi });
  const wet = days.filter((d) => isWet(d)).length;
  const rain =
    wet === 0
      ? t('trocken')
      : wet === days.length
        ? wet === 1
          ? t('Regen')
          : t('jeden Tag Regen')
        : tp(wet, 'an einem Tag Regen', 'an {count} Tagen Regen');
  return t('{temp}, {rain}', { temp, rain });
}

/** Was sich an den Teilen geändert hat (für „Neu dabei / Nicht mehr nötig“). */
export function piecesDiff(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const a = new Set(before);
  const b = new Set(after);
  return {
    added: after.filter((id) => !a.has(id)),
    removed: before.filter((id) => !b.has(id)),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// KOMBINIEREN AUS DEM KOFFER
// ═══════════════════════════════════════════════════════════════════════════

const CORE: readonly Category[] = ['tops', 'bottoms', 'dresses'];

/** Schlüssel eines Outfits nur aus Ober-/Unterteil bzw. Kleid (andere Schuhe = gleiche Kombi). */
function coreKey(ids: readonly string[], byId: Map<string, Garment>): string {
  return ids
    .filter((id) => {
      const g = byId.get(id);
      return !!g && CORE.includes(g.category);
    })
    .sort()
    .join('|');
}

export interface CapsuleCombos {
  /** Teile im Koffer (mit Extra-Schicht). */
  pieces: number;
  /** Verschiedene Kombinationen aus Ober-/Unterteil bzw. Kleid, die die Engine aus dem Koffer bildet. */
  combos: number;
  /** Kombis, die an keinem Reisetag geplant sind (für spontane Tage), höchstens `limit`. */
  bonus: { garmentIds: string[]; occasion: OccasionId }[];
  /** Zwiebellook: Strickteil → Zahl der Oberteile, über die es passt. */
  layers: { garment: Garment; over: number }[];
}

/**
 * Was der Koffer hergibt: Die Engine kombiniert nur aus den eingepackten Teilen, je Anlass der Reise.
 * So sieht man „aus 9 Teilen werden 14 Outfits“ und bekommt Ideen für spontane Tage.
 */
export function capsuleCombos(
  trip: Pick<Trip, 'days' | 'layerIds' | 'city'> & Partial<Pick<Trip, 'start' | 'stops' | 'accessoryIds' | 'extraIds'>>,
  garments: readonly Garment[],
  prefs: StylePrefs,
  opts: Pick<CapsuleOptions, 'customOccasions' | 'bagMode'> = {},
  limit = 3,
): CapsuleCombos {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const pieces = tripPieces(trip)
    .map((id) => byId.get(id))
    .filter((g): g is Garment => !!g && !g.archivedAt);
  const planned = new Set(trip.days.filter((d) => d.garmentIds.length).map((d) => coreKey(d.garmentIds, byId)));
  const all = new Set(planned);
  const bonus: CapsuleCombos['bonus'] = [];
  const seen = new Set<string>();
  for (const day of trip.days) {
    if (seen.has(day.occasion)) continue;
    seen.add(day.occasion);
    const list = suggestOutfits(pieces, prefs, {
      occasion: day.occasion,
      customOccasions: opts.customOccasions,
      bagMode: opts.bagMode,
      weather: tripDayWeather(day, tripLat(trip)),
      today: day.date,
      count: 24,
      seed: 7,
    });
    for (const s of list) {
      const key = coreKey(s.garmentIds, byId);
      if (!key || all.has(key)) continue;
      all.add(key);
      if (bonus.length < limit) bonus.push({ garmentIds: s.garmentIds, occasion: day.occasion });
    }
  }
  all.delete('');
  const bases = pieces.filter((g) => g.category === 'tops' && !isLayerPiece(g));
  const layers = pieces.filter((g) => g.category === 'tops' && isLayerPiece(g)).map((garment) => ({ garment, over: bases.length }));
  return {
    pieces: pieces.length,
    combos: all.size,
    bonus,
    layers: bases.length ? layers : [],
  };
}

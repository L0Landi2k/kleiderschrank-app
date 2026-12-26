import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { newId } from '@/domain/id';
import { laundryOn, packablePool, wornOrPlanned } from '@/domain/laundry';
import { outfitKey } from '@/domain/outfitEngine';
import { planFor } from '@/domain/planning';
import { activeGarments } from '@/domain/rotation';
import {
  adaptTripToForecast,
  applyForecast,
  changedDays,
  fillTrip,
  forecastAction,
  forecastNews,
  nextOutfitFor,
  forecastReach,
  piecesDiff,
  planTripDays,
  tripDates,
  tripLength,
  tripLat,
  tripPieces,
  type CapsuleOptions,
} from '@/domain/trip';
import { addPiece, finish, planPiece, removePiece, swapPiece, swapScores, undoEdit, withAccessories, type TripEditContext } from '@/domain/tripEdit';
import { reserveSuggestions, type ReserveKind, type ReserveSuggestion } from '@/domain/tripReserve';
import { combineForecasts, datesForPlace, sanitizeStops, tripPlaces } from '@/domain/tripStops';
import type { Garment, OccasionId, StylePrefs, Trip, TripLeg, TripStop } from '@/domain/types';
import type { DayWeather, WeatherCity } from '@/domain/weather';
import { LUGGAGE_LITERS, luggageCaps, OTHER_SHARE_VALUE, type TripKind, type TripLuggage } from '@/domain/packing';
import { fetchForecast } from '@/services/weather';
import { useTrips } from '@/store/trips';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Koffer packen: Reise anlegen (Vorhersage holen, Kapsel bauen) und beim Öffnen die Vorhersage
 * nachladen. Rechnen tut `src/domain/trip.ts`; hier nur Netz und Speicher.
 */

/** Höchstens so oft wird die Vorhersage einer Reise neu geholt. */
const REFRESH_MS = 3 * 60 * 60 * 1000;

function context(
  trip?: Trip,
  /** Gerade gewähltes Teil: darf auch von außerhalb des Schrank-Typs kommen. */
  chosen?: string,
  /** Abreisetag, solange es die Reise noch nicht gibt. */
  start: string | undefined = trip?.start,
): {
  pool: Garment[];
  prefs: StylePrefs;
  opts: Omit<CapsuleOptions, 'seed' | 'keep'>;
} {
  const s = useWardrobe.getState();
  const type = s.profile.wardrobeType;
  const active = activeGarments(s.garments);
  const suggested = forWardrobe(active, type);
  // Selbst Gewähltes gehört dazu, auch wenn die App es von sich aus nicht vorschlagen würde.
  const own = new Set([...(trip ? tripPieces(trip) : []), ...(chosen ? [chosen] : [])]);
  // Was am Abreisetag noch in der Wäsche ist, schlägt die App nicht vor; schon Eingepacktes und Gewähltes bleibt.
  const clean = start
    ? packablePool(suggested, laundryOn(suggested, wornOrPlanned(s.wearLog, s.planned, isoDate()), start, s.profile.laundryDays), own)
    : suggested;
  const known = new Set(suggested.map((g) => g.id));
  return {
    pool: [...clean, ...active.filter((g) => own.has(g.id) && !known.has(g.id))],
    prefs: s.prefs,
    // Wie auf „Heute“: Damen und Individuell mit Tasche, Herren nur, wenn sie zum Anlass passt.
    opts: {
      customOccasions: s.customOccasions,
      bagMode: type === 'men' ? 'optional' : 'preferred',
      // Einzelner Tag („Anderes Outfit“): Gepäckdeckel und ein leiser Platz-Abzug, damit nichts Sperriges dazukommt.
      ...(trip?.luggage ? { caps: luggageCaps(trip.luggage.size), volumeWeight: 1 } : {}),
    },
  };
}

function editContext(trip: Trip, chosen?: string): TripEditContext {
  const { pool, prefs, opts } = context(trip, chosen);
  return { garments: pool, prefs, opts, today: isoDate() };
}

/** „Ausgehen & Feiern“: Abende dürfen öfter vorkommen. */
const repeatFor = (kinds: readonly TripKind[] | undefined): OccasionId[] => (kinds?.includes('party') ? ['evening'] : []);

/** Vorhersage für die Reisetage, die schon in Reichweite liegen; offline oder zu weit weg: leer. */
async function forecastFor(city: Pick<WeatherCity, 'lat' | 'lon'>, dates: readonly string[]): Promise<DayWeather[] | null> {
  const today = isoDate();
  const reach = forecastReach(today);
  const inReach = dates.filter((d) => d >= today && d <= reach);
  if (!inReach.length) return [];
  const days = tripLength(today, inReach[inReach.length - 1]);
  return fetchForecast(city, days);
}

/**
 * Vorhersage für eine Reise mit einem oder mehreren Orten: je Ort nur seine Tage, am Wechseltag beide.
 * null = offline (nichts geladen).
 */
async function tripForecast(
  trip: Pick<Trip, 'city' | 'start' | 'stops'>,
  dates: readonly string[],
): Promise<{ weather: DayWeather[]; legs: Record<string, TripLeg[]> } | null> {
  const places = tripPlaces(trip);
  if (places.length === 1) {
    const f = await forecastFor(trip.city, dates);
    return f ? { weather: f, legs: {} } : null;
  }
  const per = await Promise.all(places.map((p, i) => forecastFor(p.city, datesForPlace(trip, i, dates))));
  if (per.every((f) => f === null)) return null;
  return combineForecasts(trip, dates, per);
}

/** Legt eine Reise an und packt den Koffer. Ohne Netz geht es nach Jahreszeit weiter. */
export async function createTrip(input: {
  city: WeatherCity;
  start: string;
  end: string;
  occasions: OccasionId[];
  /** Feste Anlässe je Datum (aus dem Kalender), z. B. Festlich am Tag der Hochzeit. */
  fixedOccasions?: Record<string, OccasionId>;
  luggage?: TripLuggage;
  kinds?: TripKind[];
  /** Weitere Orte (München → Salzburg), je ab ihrem Datum. */
  stops?: TripStop[];
}): Promise<Trip> {
  const dates = tripDates(input.start, input.end);
  const stops = sanitizeStops(input.stops, input.start, input.end);
  const forecast = await tripForecast({ city: input.city, start: input.start, stops }, dates);
  const base: Trip = {
    id: newId('t_'),
    createdAt: Date.now(),
    city: input.city,
    start: input.start,
    end: input.end,
    occasions: input.occasions.length ? input.occasions : ['casual'],
    days: planTripDays(dates, input.occasions, forecast?.weather ?? [], input.fixedOccasions, repeatFor(input.kinds), forecast?.legs),
    packed: [],
    extras: [],
    weatherAt: forecast?.weather.length ? Date.now() : undefined,
    seed: 1,
    luggage: input.luggage,
    kinds: input.kinds?.length ? input.kinds : undefined,
    ...(stops ? { stops } : {}),
  };
  const { pool, prefs, opts } = context(undefined, undefined, input.start);
  const trip = fillTrip(base, pool, prefs, opts);
  useTrips.getState().saveTrip(trip);
  return trip;
}

/**
 * Wurden die Outfits schon in den Kalender übernommen, ziehen geänderte Tage ihren Plan nach. Ein Plan,
 * den die Nutzerin im Kalender selbst geändert hat, bleibt stehen. Vergangene Tage bleiben unberührt.
 */
function syncAdoptedPlans(before: Trip, after: Trip) {
  if (!after.adoptedAt) return;
  const today = isoDate();
  const { planned, planOutfit, removePlan } = useWardrobe.getState();
  const old = new Map(before.days.map((d) => [d.date, d]));
  for (const d of after.days) {
    if (d.date < today) continue;
    const prev = old.get(d.date);
    const prevKey = prev?.garmentIds.length ? outfitKey(prev.garmentIds) : '';
    const nextKey = d.garmentIds.length ? outfitKey(d.garmentIds) : '';
    if (prevKey === nextKey && prev?.occasion === d.occasion) continue;
    const plan = planFor(planned, d.date);
    // Nur Pläne anfassen, die aus der Reise stammen (oder leere Tage).
    if (plan && outfitKey(plan.garmentIds) !== prevKey) continue;
    if (d.garmentIds.length)
      planOutfit({
        date: d.date,
        garmentIds: d.garmentIds,
        occasion: d.occasion,
      });
    else if (plan) removePlan(plan.id);
  }
}

/** Speichert eine geänderte Reise und zieht übernommene Kalender-Pläne nach. */
function commit(before: Trip, after: Trip) {
  useTrips.getState().saveTrip(after);
  syncAdoptedPlans(before, after);
}

/** „Neu mischen“: neue Kapsel, gepackte Teile und von Hand gewählte Tage bleiben. */
export function reshuffleTrip(trip: Trip): Trip {
  const { pool, prefs, opts } = context(trip);
  const next = fillTrip({ ...trip, seed: trip.seed + 1 }, pool, prefs, opts);
  commit(trip, next);
  return next;
}

/**
 * Gepäck geändert (Größe, Platz für Kosmetik & Co., Flug): Koffer neu packen. Von Hand gewählte Tage
 * und Abgehaktes bleiben; der bisherige Koffer kostet nichts, damit sich nur ändert, was muss.
 */
export function repackTrip(trip: Trip, luggage: TripLuggage): { added: string[]; removed: string[] } {
  const { pool, prefs, opts } = context(trip);
  const smaller = !!trip.luggage && luggageRank(luggage) < luggageRank(trip.luggage);
  // Kleiner geworden: neu ausdenken (sonst hält der alte Koffer fest). Größer: Bestehendes behalten.
  const next = fillTrip({ ...trip, luggage }, pool, prefs, opts, smaller ? [] : tripPieces(trip));
  commit(trip, next);
  return piecesDiff(tripPieces(trip), tripPieces(next));
}

/** Grobe Rangfolge „mehr Platz für Kleidung“. */
function luggageRank(l: TripLuggage): number {
  return LUGGAGE_LITERS[l.size] * (1 - OTHER_SHARE_VALUE[l.other]);
}

/** Neue Vorhersage, die den Koffer betrifft – die Nutzerin entscheidet, ob angepasst wird. */
export interface ForecastUpdate {
  fresh: DayWeather[];
  /** Einzelwetter je Ort an Tagen mit Ortswechsel. */
  legs?: Record<string, TripLeg[]>;
  /** Tage, an denen sich der Rat ändert. */
  changed: string[];
  /** Erste echte Vorhersage für diese Tage oder eine Änderung einer früheren. */
  news: 'first' | 'changed';
}

/**
 * Holt beim Öffnen die Vorhersage nach. Ändert sie nichts am Rat, wird sie still übernommen
 * (nur Anzeige). Unterwegs ebenso – der Koffer ist gepackt, Nachfragen würden nur nerven.
 * Vor der Abreise fragt die Oberfläche „Koffer anpassen?“, höchstens einmal am Tag.
 */
export async function checkTripForecast(trip: Trip, options?: { force?: boolean }): Promise<ForecastUpdate | null> {
  const today = isoDate();
  if (trip.end < today) return null;
  const reach = forecastReach(today);
  const needed = trip.days.some(
    (d) => d.date >= today && d.date <= reach && (d.source !== 'forecast' || !trip.weatherAt || Date.now() - trip.weatherAt > REFRESH_MS),
  );
  if (!needed && !options?.force) return null;
  const loaded = await tripForecast(
    trip,
    trip.days.map((d) => d.date),
  );
  const fresh = loaded?.weather;
  const legs = loaded?.legs;
  if (!fresh?.length) return null;
  const changed = changedDays(trip.days, fresh, tripLat(trip));
  let action = changed.length ? forecastAction(trip, today) : 'apply';
  if (action === 'ask') {
    // Nur fragen, wenn „Anpassen“ wirklich etwas am Koffer ändern würde.
    const { pool, prefs, opts } = context(trip);
    const adapted = adaptTripToForecast(trip, fresh, changed, pool, prefs, opts, legs);
    const same = adapted.days.every((d, i) => d.garmentIds.join('|') === trip.days[i]?.garmentIds.join('|'));
    if (same) action = 'apply';
  }
  if (action === 'apply') {
    useTrips.getState().updateTripWeather(trip.id, applyForecast(trip.days, fresh, legs), Date.now());
    return null;
  }
  if (action === 'wait') return null;
  useTrips.getState().markTrip(trip.id, { askedOn: today });
  return { fresh, legs, changed, news: forecastNews(trip.days, changed) };
}

/** „So lassen“: Wetter übernehmen, Outfits bleiben. */
export function keepTripAsIs(trip: Trip, update: ForecastUpdate) {
  useTrips.getState().updateTripWeather(trip.id, applyForecast(trip.days, update.fresh, update.legs), Date.now());
}

/** „Anpassen“: Wetter übernehmen und betroffene Tage neu packen (feste Tage und Abgehaktes bleiben). */
export function adaptTrip(trip: Trip, update: ForecastUpdate): { added: string[]; removed: string[] } {
  const { pool, prefs, opts } = context(trip);
  // Nur Tage, deren Outfit nicht mehr zum Wetter passt, werden neu gewählt.
  const next: Trip = {
    ...adaptTripToForecast(trip, update.fresh, update.changed, pool, prefs, opts, update.legs),
    weatherAt: Date.now(),
  };
  commit(trip, next);
  return piecesDiff(tripPieces(trip), tripPieces(next));
}

/**
 * „Anderes Outfit“ (optional mit anderem Anlass) für einen Tag. `shown`: schon gezeigte Outfits
 * dieses Tages. Liefert die neuen Teile oder undefined, wenn nichts anderes passt.
 */
export function swapTripDay(trip: Trip, date: string, shown: readonly string[], occasion?: OccasionId): string[] | undefined {
  const { pool, prefs, opts } = context(trip);
  const t = occasion
    ? {
        ...trip,
        days: trip.days.map((d) => (d.date === date ? { ...d, occasion } : d)),
      }
    : trip;
  const ids = nextOutfitFor(pool, prefs, t, date, {
    ...opts,
    seed: trip.seed,
    excludeKeys: shown,
  });
  if (!ids && !occasion) return undefined;
  const changed: Trip = {
    ...t,
    days: t.days.map((d) => (d.date === date ? { ...d, garmentIds: ids ?? (d.pins?.length ? d.garmentIds : []), locked: true } : d)),
  };
  // Schal und Mütze wieder auf die Farben des neuen Outfits abstimmen.
  commit(trip, finish(trip, changed, editContext(trip)));
  return ids;
}

/** Tage, die im Kalender schon einen anderen Plan haben (für die Rückfrage vor dem Ersetzen). */
export function tripPlanConflicts(trip: Trip): number {
  const planned = useWardrobe.getState().planned;
  return trip.days.filter((d) => {
    if (!d.garmentIds.length) return false;
    const p = planFor(planned, d.date);
    return !!p && outfitKey(p.garmentIds) !== outfitKey(d.garmentIds);
  }).length;
}

/** Outfits der Reise in den Kalender übernehmen (Lücken bleiben frei). Liefert die Zahl der Tage. */
export function adoptTripPlans(trip: Trip): number {
  const { planOutfit } = useWardrobe.getState();
  let n = 0;
  for (const d of trip.days) {
    if (!d.garmentIds.length || d.date < isoDate()) continue;
    planOutfit({
      date: d.date,
      garmentIds: d.garmentIds,
      occasion: d.occasion,
    });
    n++;
  }
  // Ab jetzt ziehen Änderungen an der Reise die Pläne nach.
  if (n) useTrips.getState().markTrip(trip.id, { adoptedAt: Date.now() });
  return n;
}

// ═══════════════════════════════════════════════════════════════════════════
// FÜR ALLE FÄLLE
// ═══════════════════════════════════════════════════════════════════════════

/** Vorschläge „Für alle Fälle“ für eine Reise (aus dem Schrank, passend zum Schrank-Typ). */
export function tripReserve(trip: Trip): ReserveSuggestion[] {
  const { pool, prefs } = context(undefined, undefined, trip.start);
  return reserveSuggestions(trip, pool, isoDate(), prefs);
}

/** Vorschlag annehmen: Teil kommt als Reserve in den Koffer, ein Extra auf „Nichts vergessen“. */
export function acceptReserve(trip: Trip, s: ReserveSuggestion) {
  const next: Trip = s.garment
    ? { ...trip, reserveIds: [...new Set([...(trip.reserveIds ?? []), s.garment.id])] }
    : s.extra && !trip.extras.some((e) => e.id === s.extra!.id)
      ? { ...trip, extras: [...trip.extras, { id: s.extra.id, label: s.extra.label, packed: false, group: 'basics', liters: s.extra.liters }] }
      : trip;
  useTrips.getState().saveTrip(next);
}

/** „Nicht nötig“: diese Art kommt für die Reise nicht wieder. */
export function skipReserve(trip: Trip, kind: ReserveKind) {
  useTrips.getState().saveTrip({ ...trip, reserveSkipped: [...new Set([...(trip.reserveSkipped ?? []), kind])] });
}

// ═══════════════════════════════════════════════════════════════════════════
// KOFFER VON HAND ÄNDERN
// ═══════════════════════════════════════════════════════════════════════════

/** Teil gegen ein beliebiges aus dem Schrank tauschen: auf der ganzen Reise oder nur an `date`. */
export function swapTripPiece(trip: Trip, oldId: string, newId: string, date?: string): Trip {
  const next = swapPiece(trip, oldId, newId, editContext(trip, newId), date);
  commit(trip, next);
  return next;
}

/** Teil nicht mitnehmen; Outfits, die es brauchen, bekommen Ersatz. */
export function removeTripPiece(trip: Trip, id: string): Trip {
  const next = removePiece(trip, id, editContext(trip));
  commit(trip, next);
  return next;
}

/** Zusätzliches Teil einpacken; `date` = Tag, an dem es gleich eingeplant wurde. */
export function addTripPiece(trip: Trip, id: string): { trip: Trip; date?: string } {
  const result = addPiece(trip, id, editContext(trip, id));
  commit(trip, result.trip);
  return result;
}

/** Teil an einem bestimmten Tag tragen. */
export function planTripPiece(trip: Trip, id: string, date: string): Trip {
  const next = planPiece(trip, id, date, editContext(trip, id));
  commit(trip, next);
  return next;
}

/** Letzte Änderung zurücknehmen (`before` = Stand davor). */
export function undoTripEdit(before: Trip) {
  const current = useTrips.getState().trips.find((x) => x.id === before.id);
  if (current) commit(current, undoEdit(before, current));
}

/** Punkte je Teil als Ersatz (für die Reihenfolge der Auswahl). */
export function tripSwapScores(trip: Trip, oldId: string, date?: string): Map<string, number> {
  return swapScores(trip, oldId, editContext(trip), date);
}

/** Reisen von vor dieser Funktion: Mütze, Schal und Co. aus dem Schrank einmal nachtragen (nur vor der Abreise). */
export function ensureTripAccessories(trip: Trip) {
  if (trip.accessoryIds || trip.start < isoDate()) return;
  useTrips.getState().saveTrip(withAccessories(trip, editContext(trip)));
}

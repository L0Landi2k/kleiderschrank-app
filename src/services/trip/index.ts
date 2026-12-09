import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { newId } from '@/domain/id';
import { outfitKey } from '@/domain/outfitEngine';
import { planFor } from '@/domain/planning';
import { activeGarments } from '@/domain/rotation';
import {
  applyForecast,
  changedDays,
  fillTrip,
  nextOutfitFor,
  forecastReach,
  piecesDiff,
  planTripDays,
  tripDates,
  tripLength,
  tripPieces,
  type CapsuleOptions,
} from '@/domain/trip';
import type { Garment, OccasionId, StylePrefs, Trip } from '@/domain/types';
import type { DayWeather, WeatherCity } from '@/domain/weather';
import { fetchForecast } from '@/services/weather';
import { useTrips } from '@/store/trips';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Koffer packen: Reise anlegen (Vorhersage holen, Kapsel bauen) und beim Öffnen die Vorhersage
 * nachladen. Rechnen tut `src/domain/trip.ts`; hier nur Netz und Speicher.
 */

/** Höchstens so oft wird die Vorhersage einer Reise neu geholt. */
const REFRESH_MS = 3 * 60 * 60 * 1000;

function context(): { pool: Garment[]; prefs: StylePrefs; opts: Omit<CapsuleOptions, 'seed' | 'keep'> } {
  const s = useWardrobe.getState();
  const type = s.profile.wardrobeType;
  return {
    pool: forWardrobe(activeGarments(s.garments), type),
    prefs: s.prefs,
    // Wie auf „Heute“: Damen und Individuell mit Tasche, Herren nur, wenn sie zum Anlass passt.
    opts: { customOccasions: s.customOccasions, bagMode: type === 'men' ? 'optional' : 'preferred' },
  };
}

/** Vorhersage für die Reisetage, die schon in Reichweite liegen; offline oder zu weit weg: leer. */
async function forecastFor(city: Pick<WeatherCity, 'lat' | 'lon'>, dates: readonly string[]): Promise<DayWeather[] | null> {
  const today = isoDate();
  const reach = forecastReach(today);
  const inReach = dates.filter((d) => d >= today && d <= reach);
  if (!inReach.length) return [];
  const days = tripLength(today, inReach[inReach.length - 1]);
  return fetchForecast(city, days);
}

/** Legt eine Reise an und packt den Koffer. Ohne Netz geht es nach Jahreszeit weiter. */
export async function createTrip(input: { city: WeatherCity; start: string; end: string; occasions: OccasionId[] }): Promise<Trip> {
  const dates = tripDates(input.start, input.end);
  const forecast = await forecastFor(input.city, dates);
  const base: Trip = {
    id: newId('t_'),
    createdAt: Date.now(),
    city: input.city,
    start: input.start,
    end: input.end,
    occasions: input.occasions.length ? input.occasions : ['casual'],
    days: planTripDays(dates, input.occasions, forecast ?? []),
    packed: [],
    extras: [],
    weatherAt: forecast?.length ? Date.now() : undefined,
    seed: 1,
  };
  const { pool, prefs, opts } = context();
  const trip = fillTrip(base, pool, prefs, opts);
  useTrips.getState().saveTrip(trip);
  return trip;
}

/** „Neu mischen“: neue Kapsel, gepackte Teile und von Hand gewählte Tage bleiben. */
export function reshuffleTrip(trip: Trip): Trip {
  const { pool, prefs, opts } = context();
  const next = fillTrip({ ...trip, seed: trip.seed + 1 }, pool, prefs, opts);
  useTrips.getState().saveTrip(next);
  return next;
}

/** Neue Vorhersage, die den Koffer betrifft – die Nutzerin entscheidet, ob angepasst wird. */
export interface ForecastUpdate {
  fresh: DayWeather[];
  /** Tage, an denen sich der Rat ändert. */
  changed: string[];
}

/**
 * Holt beim Öffnen die Vorhersage nach. Ändert sie nichts am Rat, wird sie still übernommen
 * (nur Anzeige). Sonst kommt sie zurück und die Oberfläche fragt: „Koffer anpassen?“
 */
export async function checkTripForecast(trip: Trip, options?: { force?: boolean }): Promise<ForecastUpdate | null> {
  const today = isoDate();
  if (trip.end < today) return null;
  const reach = forecastReach(today);
  const needed = trip.days.some((d) => d.date >= today && d.date <= reach && (d.source !== 'forecast' || !trip.weatherAt || Date.now() - trip.weatherAt > REFRESH_MS));
  if (!needed && !options?.force) return null;
  const fresh = await forecastFor(
    trip.city,
    trip.days.map((d) => d.date),
  );
  if (!fresh?.length) return null;
  const changed = changedDays(trip.days, fresh, trip.city.lat);
  if (!changed.length) {
    useTrips.getState().updateTripWeather(trip.id, applyForecast(trip.days, fresh), Date.now());
    return null;
  }
  return { fresh, changed };
}

/** „So lassen“: Wetter übernehmen, Outfits bleiben. */
export function keepTripAsIs(trip: Trip, update: ForecastUpdate) {
  useTrips.getState().updateTripWeather(trip.id, applyForecast(trip.days, update.fresh), Date.now());
}

/** „Anpassen“: Wetter übernehmen und betroffene Tage neu packen (feste Tage und Abgehaktes bleiben). */
export function adaptTrip(trip: Trip, update: ForecastUpdate): { added: string[]; removed: string[] } {
  const before = tripPieces(trip);
  const days = applyForecast(trip.days, update.fresh);
  const { pool, prefs, opts } = context();
  // Unveränderte Tage halten ihr Outfit, nur die betroffenen werden neu gewählt.
  const changed = new Set(update.changed);
  const pinned = days.map((d) => (changed.has(d.date) || d.locked || !d.garmentIds.length ? d : { ...d, locked: true }));
  // Der bisherige Koffer kostet nichts: getauscht wird nur, was das Wetter verlangt.
  const filled = fillTrip({ ...trip, days: pinned }, pool, prefs, opts, before);
  const next: Trip = {
    ...filled,
    days: filled.days.map((d, i) => ({ ...d, locked: days[i].locked })),
    weatherAt: Date.now(),
  };
  useTrips.getState().saveTrip(next);
  return piecesDiff(before, tripPieces(next));
}

/**
 * „Anderes Outfit“ (optional mit anderem Anlass) für einen Tag. `shown`: schon gezeigte Outfits
 * dieses Tages. Liefert die neuen Teile oder undefined, wenn nichts anderes passt.
 */
export function swapTripDay(trip: Trip, date: string, shown: readonly string[], occasion?: OccasionId): string[] | undefined {
  const { pool, prefs, opts } = context();
  const t = occasion ? { ...trip, days: trip.days.map((d) => (d.date === date ? { ...d, occasion } : d)) } : trip;
  const ids = nextOutfitFor(pool, prefs, t, date, { ...opts, seed: trip.seed, excludeKeys: shown });
  if (!ids && !occasion) return undefined;
  useTrips.getState().setTripDay(trip.id, date, { garmentIds: ids ?? [], locked: true, ...(occasion ? { occasion } : null) });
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
    planOutfit({ date: d.date, garmentIds: d.garmentIds, occasion: d.occasion });
    n++;
  }
  return n;
}

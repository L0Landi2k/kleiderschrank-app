import type { Trip, TripDay, TripLeg, TripStop } from './types';
import { weatherFor, type DayWeather, type WeatherCity } from './weather';

/**
 * Reisen mit mehreren Orten (München → Salzburg): reine Funktionen ohne Netz.
 * Die Reise beginnt in `trip.city`; jede weitere Station gilt ab ihrem Datum. Am Tag des Wechsels ist man
 * an beiden Orten – das Wetter des Tages ist dann die vorsichtige Mischung (kühler, nass, wenn es irgendwo regnet).
 */

/** Höchstens so viele weitere Orte. */
export const MAX_STOPS = 3;

type WithPlaces = Pick<Trip, 'city' | 'start' | 'stops'>;

/** Alle Orte der Reise in Reihenfolge, der erste ab Reisebeginn. */
export function tripPlaces(trip: WithPlaces): TripStop[] {
  return [{ city: trip.city, from: trip.start }, ...(trip.stops ?? [])];
}

/** Ort, an dem man am Ende des Tages ist. */
export function placeOn(trip: WithPlaces, date: string): WeatherCity {
  let city = trip.city;
  for (const s of trip.stops ?? []) if (s.from <= date) city = s.city;
  return city;
}

/** Orte eines Tages: einer, am Wechseltag zwei (Abfahrt, Ankunft). */
export function placesOn(trip: WithPlaces, date: string): WeatherCity[] {
  const stops = trip.stops ?? [];
  const idx = stops.findIndex((s) => s.from === date);
  if (idx < 0) return [placeOn(trip, date)];
  const before = idx === 0 ? trip.city : stops[idx - 1].city;
  return sameCity(before, stops[idx].city) ? [stops[idx].city] : [before, stops[idx].city];
}

/** Breitengrad für die Jahreszeit eines Tages (Südhalbkugel, Tropen). */
export function latOn(trip: WithPlaces, date: string): number {
  return placeOn(trip, date).lat;
}

function sameCity(a: WeatherCity, b: WeatherCity): boolean {
  return Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;
}

/** Überschrift: „München → Salzburg“ (bei mehr als drei Orten gekürzt). */
export function tripTitle(trip: WithPlaces): string {
  const names = tripPlaces(trip).map((p) => p.city.name);
  if (names.length <= 3) return names.join(' → ');
  return `${names[0]} → … → ${names[names.length - 1]}`;
}

/**
 * Vorsichtige Mischung zweier Tageswetter: die kühlere Temperatur, die höhere Regenwahrscheinlichkeit und
 * der nassere Wettercode. So ist das Outfit für beide Orte gewappnet (Schichten lassen sich ausziehen).
 */
export function mergeWeather(list: readonly DayWeather[]): DayWeather | undefined {
  if (!list.length) return undefined;
  if (list.length === 1) return list[0];
  const wettest = [...list].sort((a, b) => b.rainProbability - a.rainProbability)[0];
  const byCode = [...list].sort((a, b) => codeWetness(b.code) - codeWetness(a.code))[0];
  return {
    date: list[0].date,
    tempMax: Math.min(...list.map((w) => w.tempMax)),
    tempMin: Math.min(...list.map((w) => w.tempMin)),
    feelsMax: Math.min(...list.map((w) => w.feelsMax ?? w.tempMax)),
    rainProbability: wettest.rainProbability,
    code: codeWetness(byCode.code) > 0 ? byCode.code : wettest.code,
  };
}

/** Grobe Nässe eines WMO-Codes (0 = trocken), nur zum Vergleichen. */
function codeWetness(code: number): number {
  if (code >= 95) return 5;
  if (code === 65 || code === 82) return 4;
  if (code >= 51) return 3;
  return 0;
}

/**
 * Tageswetter der ganzen Reise aus den Vorhersagen je Ort (`perPlace[i]` gehört zu `tripPlaces(trip)[i]`).
 * Liefert je Datum das Wetter fürs Outfit und an Wechseltagen die Einzelwerte für die Anzeige.
 */
export function combineForecasts(
  trip: WithPlaces,
  dates: readonly string[],
  perPlace: readonly (readonly DayWeather[] | null)[],
): { weather: DayWeather[]; legs: Record<string, TripLeg[]> } {
  const places = tripPlaces(trip);
  const weather: DayWeather[] = [];
  const legs: Record<string, TripLeg[]> = {};
  for (const date of dates) {
    const cities = placesOn(trip, date);
    const found: TripLeg[] = [];
    for (const city of cities) {
      const i = places.findIndex((p) => p.city === city);
      const w = i >= 0 ? weatherFor(perPlace[i] ?? [], date) : undefined;
      if (w) found.push({ name: city.name, weather: w });
    }
    // Nur wenn alle Orte des Tages Wetter haben, sonst wäre die Mischung einseitig.
    if (found.length !== cities.length) continue;
    const merged = mergeWeather(found.map((l) => l.weather));
    if (!merged) continue;
    weather.push(merged);
    if (found.length > 1) legs[date] = found;
  }
  return { weather, legs };
}

/** Daten, für die ein Ort Wetter braucht (seine Tage plus der Wechseltag, an dem man ankommt oder abreist). */
export function datesForPlace(trip: WithPlaces, index: number, dates: readonly string[]): string[] {
  const place = tripPlaces(trip)[index];
  if (!place) return [];
  return dates.filter((d) => placesOn(trip, d).includes(place.city));
}

/** Weitere Orte prüfen: gültige Koordinaten, Datum innerhalb der Reise, aufsteigend, ohne Doppel. */
export function sanitizeStops(raw: unknown, start: string, end: string): TripStop[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: TripStop[] = [];
  for (const s of raw as Partial<TripStop>[]) {
    const c = s?.city;
    if (!c || typeof c.name !== 'string' || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
    if (typeof s.from !== 'string' || s.from <= start || s.from > end) continue;
    if (out.some((o) => o.from === s.from)) continue;
    out.push({ city: c as WeatherCity, from: s.from });
  }
  out.sort((a, b) => (a.from < b.from ? -1 : 1));
  return out.length ? out.slice(0, MAX_STOPS) : undefined;
}

/** Tage mit Einzelwetter je Ort übernehmen (Tage ohne Wechsel verlieren alte `legs`). */
export function withLegs(days: readonly TripDay[], legs: Readonly<Record<string, TripLeg[]>> | undefined, dates?: ReadonlySet<string>): TripDay[] {
  if (!legs) return [...days];
  return days.map((d) => {
    if (dates && !dates.has(d.date)) return d;
    const l = legs[d.date];
    if (l) return { ...d, legs: l };
    if (!d.legs) return d;
    const { legs: _drop, ...rest } = d;
    return rest;
  });
}

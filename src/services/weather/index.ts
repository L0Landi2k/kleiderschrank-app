import { parseForecast, parseGeocoding, type DayWeather, type WeatherCity } from '@/domain/weather';

/**
 * Wetter von Open-Meteo (kostenlos, ohne Schlüssel). Es wird nur der eingegebene Ortsname bzw.
 * die Koordinaten des gewählten Orts geschickt, nie der Gerätestandort.
 * Alle Aufrufe sind defensiv: Zeitlimit, und jeder Fehler wird zu „kein Ergebnis“.
 */

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 8000;

/** Unterscheidet „keine Treffer“ von „nicht erreichbar“ (für die Anzeige der Ortssuche). */
export class WeatherOfflineError extends Error {
  constructor() {
    super('Wetterdienst nicht erreichbar');
  }
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new WeatherOfflineError();
    return await res.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new WeatherOfflineError();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/**
 * Ortssuche. Liefert bis zu fünf Treffer; wirft `WeatherOfflineError`, wenn der Dienst nicht
 * erreichbar ist (die Ortssuche zeigt dann „offline“ statt „nichts gefunden“).
 */
export async function searchCity(query: string, signal?: AbortSignal): Promise<WeatherCity[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const json = await getJson(`${GEOCODING_URL}?name=${encodeURIComponent(q)}&count=5&language=de&format=json`, signal);
  return parseGeocoding(json);
}

/** Vorhersage für heute und die nächsten zwei Tage; bei jedem Fehler `null`. */
export async function fetchForecast(city: Pick<WeatherCity, 'lat' | 'lon'>): Promise<DayWeather[] | null> {
  const params =
    `latitude=${city.lat.toFixed(4)}&longitude=${city.lon.toFixed(4)}` +
    '&daily=temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_probability_max,weather_code' +
    '&timezone=auto&forecast_days=3';
  try {
    const days = parseForecast(await getJson(`${FORECAST_URL}?${params}`));
    return days.length ? days : null;
  } catch {
    return null;
  }
}

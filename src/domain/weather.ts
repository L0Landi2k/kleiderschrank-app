import { seasonOf } from './catalog';
import type { Season } from './types';
import { t as tr, locale } from '../i18n';

/**
 * Wetter für die Outfit-Vorschläge: reine Funktionen ohne Netz und Speicher.
 * Daten kommen von Open-Meteo (Tagesvorhersage); hier werden sie gelesen und in
 * „welche Jahreszeit fühlt sich der Tag an, braucht es eine Jacke, regnet es“ übersetzt.
 */

export interface DayWeather {
  /** YYYY-MM-DD (Ortszeit des gewählten Orts). */
  date: string;
  tempMax: number;
  tempMin: number;
  /** Gefühlte Höchsttemperatur, falls geliefert. */
  feelsMax?: number;
  /** Höchste Regenwahrscheinlichkeit des Tages in Prozent (0–100). */
  rainProbability: number;
  /** WMO-Wettercode. */
  code: number;
}

export interface WeatherCity {
  name: string;
  /** Bundesland/Region. */
  admin?: string;
  country?: string;
  lat: number;
  lon: number;
}

export type OuterNeed = 'required' | 'optional' | 'none';

export interface WeatherAdvice {
  season: Season;
  outer: OuterNeed;
  rain: boolean;
  /** Kurzer deutscher Satz für die Anzeige. */
  line: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// SCHWELLEN (gefühlte Höchsttemperatur, sonst Höchsttemperatur, in °C)
//
//   Jahreszeit:  < 8° Winter · 8–13° Herbst (im Frühjahr: Frühling)
//                14–21° Übergang (März–August: Frühling, sonst Herbst) · ≥ 22° Sommer
//   Jacke:       < 14° Pflicht · 14–18° optional · ab 19° keine (bei Regen bis 23° optional)
//   Regen:       Regenwahrscheinlichkeit ≥ 50 % oder Niederschlags-Code (auch Schnee)
// ═══════════════════════════════════════════════════════════════════════════

export const WEATHER_THRESHOLDS = {
  winterBelow: 8,
  transitionFrom: 14,
  summerFrom: 22,
  jacketRequiredBelow: 14,
  jacketOptionalBelow: 19,
  rainJacketBelow: 24,
  rainProbability: 50,
  /** Sehr kalt: Mantel statt Jacke. */
  freezingBelow: 3,
  /** Sehr warm: „luftig“. */
  hotFrom: 26,
} as const;

const T = WEATHER_THRESHOLDS;

/** WMO-Codes → kurze Bezeichnung. `adj`: Adjektiv (im Satz klein geschrieben). */
const CODE_LABELS: { codes: number[]; label: string; adj?: boolean; wet?: boolean }[] = [
  { codes: [0], label: tr('Sonnig'), adj: true },
  { codes: [1], label: tr('Heiter'), adj: true },
  { codes: [2], label: tr('Leicht bewölkt'), adj: true },
  { codes: [3], label: tr('Bewölkt'), adj: true },
  { codes: [45, 48], label: tr('Nebel') },
  { codes: [51, 53, 55], label: tr('Nieselregen'), wet: true },
  { codes: [56, 57, 66, 67], label: tr('Eisregen'), wet: true },
  { codes: [61, 63], label: tr('Regen'), wet: true },
  { codes: [65], label: tr('Starkregen'), wet: true },
  { codes: [71, 73, 75, 77], label: tr('Schnee'), wet: true },
  { codes: [80, 81, 82], label: tr('Regenschauer'), wet: true },
  { codes: [85, 86], label: tr('Schneeschauer'), wet: true },
  { codes: [95, 96, 99], label: tr('Gewitter'), wet: true },
];

function codeInfo(code: number) {
  return CODE_LABELS.find((c) => c.codes.includes(code));
}

/** Kurze deutsche Wetterbeschreibung zu einem WMO-Code („Regen“, „Sonnig“ …). */
export function weatherLabel(code: number): string {
  return codeInfo(code)?.label ?? tr('Wechselhaft');
}

/** Ionicons-Name passend zum Wetter. */
export function weatherIcon(code: number): string {
  if (code <= 1) return 'sunny-outline';
  if (code === 2) return 'partly-sunny-outline';
  if (code === 3 || code === 45 || code === 48) return 'cloudy-outline';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow-outline';
  if (code >= 95) return 'thunderstorm-outline';
  if (codeInfo(code)?.wet) return 'rainy-outline';
  return 'partly-sunny-outline';
}

/** Temperatur, nach der sich die Kleidung richtet. */
export function feltTemperature(day: Pick<DayWeather, 'tempMax' | 'feelsMax'>): number {
  return day.feelsMax ?? day.tempMax;
}

/** true, wenn es nass wird (Regen, Schnee, hohe Regenwahrscheinlichkeit). */
export function isWet(day: Pick<DayWeather, 'code' | 'rainProbability'>): boolean {
  return day.rainProbability >= T.rainProbability || !!codeInfo(day.code)?.wet;
}

/** Monat (0–11) aus YYYY-MM-DD, ohne Zeitzonen-Umweg. */
function monthOf(iso: string): number {
  const m = Number(iso.slice(5, 7));
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m - 1 : new Date().getMonth();
}

/** Die Jahreszeit, nach der sich der Tag für die Kleidung anfühlt. */
export function weatherSeason(day: Pick<DayWeather, 'date' | 'tempMax' | 'feelsMax'>): Season {
  const t = feltTemperature(day);
  const month = monthOf(day.date);
  if (t >= T.summerFrom) return 'summer';
  if (t < T.winterBelow) return 'winter';
  if (t >= T.transitionFrom) return month >= 2 && month <= 7 ? 'spring' : 'autumn';
  // 8–13°: kühl. Im Frühjahr (März–Mai) bleibt es Frühling, sonst Herbst.
  return seasonOf(new Date(2000, month, 15)) === 'spring' ? 'spring' : 'autumn';
}

/** Jahreszeit, Jacke, Regen und ein kurzer Satz für die Anzeige. */
export function weatherAdvice(day: DayWeather): WeatherAdvice {
  const t = feltTemperature(day);
  const rain = isWet(day);
  const season = weatherSeason(day);
  const outer: OuterNeed =
    t < T.jacketRequiredBelow ? 'required' : t < T.jacketOptionalBelow || (rain && t < T.rainJacketBelow) ? 'optional' : 'none';

  const info = codeInfo(day.code);
  const label = weatherLabel(day.code);
  let condition = info?.adj || !info ? label.toLocaleLowerCase(locale()) : label;
  if (rain && !info?.wet) condition += tr(', Regen wahrscheinlich');

  let tip: string;
  if (outer === 'required') {
    if (t < T.freezingBelow) tip = rain ? tr('heute mit Mantel und festen Schuhen.') : tr('heute mit warmem Mantel.');
    else tip = rain ? tr('heute mit Jacke und festen Schuhen.') : tr('heute mit Jacke.');
  } else if (outer === 'optional') {
    tip = rain ? tr('leichte Jacke und geschlossene Schuhe einplanen.') : tr('eine leichte Jacke schadet nicht.');
  } else if (rain) {
    tip = tr('warm, aber nass: lieber geschlossene Schuhe.');
  } else {
    tip = t >= T.hotFrom ? tr('heute luftig und leicht.') : tr('heute geht es ohne Jacke.');
  }

  return { season, outer, rain, line: tr('{temp}° und {condition}: {tip}', { temp: Math.round(day.tempMax), condition, tip }) };
}

/** Kompakte Zusammenfassung für die Wetterzeile: „6° / 2° · Regen“. */
export function weatherSummary(day: DayWeather): string {
  return `${Math.round(day.tempMax)}° / ${Math.round(day.tempMin)}° · ${weatherLabel(day.code)}`;
}

// ── Open-Meteo lesen ───────────────────────────────────────────────────────

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/**
 * Liest die Tagesvorhersage (`daily.time[]`, `daily.temperature_2m_max[]` …).
 * Unvollständige Tage werden ausgelassen; alles Unerwartete ergibt eine leere Liste.
 */
export function parseForecast(json: unknown): DayWeather[] {
  const daily = (json as { daily?: Record<string, unknown> } | null)?.daily;
  if (!daily || typeof daily !== 'object') return [];
  const time = arr(daily.time);
  const max = arr(daily.temperature_2m_max);
  const min = arr(daily.temperature_2m_min);
  const feels = arr(daily.apparent_temperature_max);
  const rain = arr(daily.precipitation_probability_max);
  const code = arr(daily.weather_code);
  const out: DayWeather[] = [];
  time.forEach((t, i) => {
    const date = str(t);
    const tempMax = num(max[i]);
    const tempMin = num(min[i]);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || tempMax == null || tempMin == null) return;
    out.push({
      date,
      tempMax,
      tempMin,
      feelsMax: num(feels[i]),
      rainProbability: Math.max(0, Math.min(100, num(rain[i]) ?? 0)),
      code: num(code[i]) ?? -1,
    });
  });
  return out;
}

/** Liest die Ortssuche (`results[]` mit name, admin1, country, latitude, longitude). */
export function parseGeocoding(json: unknown): WeatherCity[] {
  const results = arr((json as { results?: unknown } | null)?.results);
  const out: WeatherCity[] = [];
  for (const r of results) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    const name = str(o.name);
    const lat = num(o.latitude);
    const lon = num(o.longitude);
    if (!name || lat == null || lon == null) continue;
    out.push({ name, admin: str(o.admin1), country: str(o.country), lat, lon });
  }
  return out;
}

/** Zweite Zeile eines Suchtreffers: „Nordrhein-Westfalen, Deutschland“. */
export function cityRegion(city: WeatherCity): string {
  return [city.admin, city.country].filter((x) => x && x !== city.name).join(', ');
}

/** Tag zu einem Datum aus der Vorhersage. */
export function weatherFor(days: readonly DayWeather[], date: string): DayWeather | undefined {
  return days.find((d) => d.date === date);
}

// ── Ohne Vorhersage: nach Jahreszeit ─────────────────────────────────────────

/** Breitengrad, bis zu dem es keine ausgeprägten Jahreszeiten gibt (Wendekreise). */
const TROPICS_LAT = 23.5;

/** Kalender-Jahreszeit am Ort: auf der Südhalbkugel umgedreht, in den Tropen immer Sommer. */
export function localSeason(date: string, lat: number): Season {
  if (Math.abs(lat) < TROPICS_LAT) return 'summer';
  const season = seasonOf(new Date(2000, monthOf(date), 15));
  if (lat >= 0) return season;
  const flip: Record<Season, Season> = { spring: 'autumn', summer: 'winter', autumn: 'spring', winter: 'summer' };
  return flip[season];
}

const SEASON_NAME: Record<Season, string> = { spring: tr('Frühling'), summer: tr('Sommer'), autumn: tr('Herbst'), winter: tr('Winter') };

/**
 * Rat für einen Tag ohne Vorhersage (zu weit weg oder offline): nur nach Jahreszeit am Ziel.
 * Kein Regen angenommen; Jacke im Herbst und Winter Pflicht, im Frühling optional.
 */
export function seasonalAdvice(date: string, lat: number): WeatherAdvice {
  const season = localSeason(date, lat);
  const outer: OuterNeed = season === 'winter' || season === 'autumn' ? 'required' : season === 'spring' ? 'optional' : 'none';
  return { season, outer, rain: false, line: tr('Geplant nach Jahreszeit: {seasonName}', { seasonName: SEASON_NAME[season] }) };
}

/** „Winter“, „Sommer“ … für Hinweise. */
export function seasonName(season: Season): string {
  return SEASON_NAME[season];
}

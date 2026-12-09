import { describe, expect, it } from '@jest/globals';

import {
  cityRegion,
  isWet,
  localSeason,
  seasonalAdvice,
  seasonName,
  parseForecast,
  parseGeocoding,
  weatherAdvice,
  weatherFor,
  weatherLabel,
  weatherSeason,
  weatherSummary,
  type DayWeather,
} from '../weather';

/** Antwort von api.open-meteo.com/v1/forecast (gekürzt, wie dokumentiert). */
const FORECAST_FIXTURE = {
  latitude: 50.94,
  longitude: 6.96,
  timezone: 'Europe/Berlin',
  daily_units: { time: 'iso8601', temperature_2m_max: '°C', precipitation_probability_max: '%', weather_code: 'wmo code' },
  daily: {
    time: ['2026-12-01', '2026-12-02', '2026-12-03'],
    temperature_2m_max: [6.4, 9.1, 3.2],
    temperature_2m_min: [2.1, 4.0, -1.5],
    apparent_temperature_max: [3.0, 7.2, -0.4],
    precipitation_probability_max: [85, 20, null],
    weather_code: [61, 3, 71],
  },
};

/** Antwort von geocoding-api.open-meteo.com/v1/search. */
const GEOCODING_FIXTURE = {
  results: [
    { id: 2886242, name: 'Köln', latitude: 50.93333, longitude: 6.95, country_code: 'DE', admin1: 'Nordrhein-Westfalen', country: 'Deutschland' },
    { id: 1, name: 'Köln', latitude: 'kaputt', longitude: 1 },
    { id: 2, name: 'Kölln-Reisiek', latitude: 53.75, longitude: 9.7, country: 'Deutschland' },
  ],
  generationtime_ms: 0.5,
};

const day = (p: Partial<DayWeather>): DayWeather => ({ date: '2026-12-01', tempMax: 10, tempMin: 4, rainProbability: 0, code: 3, ...p });

describe('parseForecast', () => {
  it('liest die Tagesvorhersage', () => {
    const days = parseForecast(FORECAST_FIXTURE);
    expect(days).toHaveLength(3);
    expect(days[0]).toEqual({ date: '2026-12-01', tempMax: 6.4, tempMin: 2.1, feelsMax: 3.0, rainProbability: 85, code: 61 });
    // Fehlende Regenwahrscheinlichkeit zählt als 0.
    expect(days[2].rainProbability).toBe(0);
  });

  it('kommt mit kaputten Antworten zurecht', () => {
    expect(parseForecast(null)).toEqual([]);
    expect(parseForecast({})).toEqual([]);
    expect(parseForecast({ daily: 'x' })).toEqual([]);
    expect(parseForecast({ daily: { time: ['2026-12-01'], temperature_2m_max: [null], temperature_2m_min: [1] } })).toEqual([]);
    const partial = parseForecast({ daily: { time: ['2026-12-01'], temperature_2m_max: [5], temperature_2m_min: [1] } });
    expect(partial).toEqual([{ date: '2026-12-01', tempMax: 5, tempMin: 1, feelsMax: undefined, rainProbability: 0, code: -1 }]);
  });

  it('findet den Tag zum Datum', () => {
    const days = parseForecast(FORECAST_FIXTURE);
    expect(weatherFor(days, '2026-12-02')?.tempMax).toBe(9.1);
    expect(weatherFor(days, '2026-12-09')).toBeUndefined();
  });
});

describe('parseGeocoding', () => {
  it('liest Treffer und überspringt unvollständige', () => {
    const cities = parseGeocoding(GEOCODING_FIXTURE);
    expect(cities).toEqual([
      { name: 'Köln', admin: 'Nordrhein-Westfalen', country: 'Deutschland', lat: 50.93333, lon: 6.95 },
      { name: 'Kölln-Reisiek', admin: undefined, country: 'Deutschland', lat: 53.75, lon: 9.7 },
    ]);
    expect(cityRegion(cities[0])).toBe('Nordrhein-Westfalen, Deutschland');
  });

  it('liefert ohne Treffer eine leere Liste', () => {
    expect(parseGeocoding({ generationtime_ms: 0.2 })).toEqual([]);
    expect(parseGeocoding(undefined)).toEqual([]);
  });
});

describe('weatherLabel', () => {
  it('übersetzt WMO-Codes', () => {
    expect(weatherLabel(0)).toBe('Sonnig');
    expect(weatherLabel(3)).toBe('Bewölkt');
    expect(weatherLabel(63)).toBe('Regen');
    expect(weatherLabel(73)).toBe('Schnee');
    expect(weatherLabel(95)).toBe('Gewitter');
    expect(weatherLabel(1234)).toBe('Wechselhaft');
  });
});

describe('weatherSeason', () => {
  it('richtet sich nach der gefühlten Temperatur', () => {
    expect(weatherSeason(day({ tempMax: 25 }))).toBe('summer');
    expect(weatherSeason(day({ tempMax: 25, feelsMax: 20 }))).toBe('autumn');
    expect(weatherSeason(day({ tempMax: 5 }))).toBe('winter');
    expect(weatherSeason(day({ tempMax: 10 }))).toBe('autumn');
  });

  it('wählt im Übergang nach Kalender Frühling oder Herbst', () => {
    expect(weatherSeason(day({ date: '2026-04-10', tempMax: 17 }))).toBe('spring');
    expect(weatherSeason(day({ date: '2026-07-10', tempMax: 17 }))).toBe('spring');
    expect(weatherSeason(day({ date: '2026-10-10', tempMax: 17 }))).toBe('autumn');
    expect(weatherSeason(day({ date: '2026-04-10', tempMax: 10 }))).toBe('spring');
    // Warmer Wintertag fühlt sich nach Herbst an, nicht nach Winter.
    expect(weatherSeason(day({ date: '2026-12-01', tempMax: 16 }))).toBe('autumn');
  });
});

describe('weatherAdvice', () => {
  it('kalt und nass: Jacke Pflicht, feste Schuhe', () => {
    const a = weatherAdvice(day({ tempMax: 6.4, feelsMax: 3, code: 61, rainProbability: 85 }));
    expect(a).toMatchObject({ season: 'winter', outer: 'required', rain: true });
    expect(a.line).toBe('6° und Regen: heute mit Jacke und festen Schuhen.');
  });

  it('mild: Jacke optional, warm: keine', () => {
    expect(weatherAdvice(day({ tempMax: 16, code: 1 })).outer).toBe('optional');
    const warm = weatherAdvice(day({ tempMax: 27, code: 0, date: '2026-07-01' }));
    expect(warm).toMatchObject({ season: 'summer', outer: 'none', rain: false });
    expect(warm.line).toBe('27° und sonnig: heute luftig und leicht.');
  });

  it('Regenwahrscheinlichkeit zählt auch bei bewölktem Himmel', () => {
    const a = weatherAdvice(day({ tempMax: 20, code: 3, rainProbability: 60 }));
    expect(a.rain).toBe(true);
    expect(a.outer).toBe('optional');
    expect(a.line).toMatch(/^20° und bewölkt, Regen wahrscheinlich: /);
    expect(isWet(day({ code: 2, rainProbability: 10 }))).toBe(false);
  });

  it('sehr kalt: Mantel', () => {
    expect(weatherAdvice(day({ tempMax: 1, code: 71 })).line).toBe('1° und Schnee: heute mit Mantel und festen Schuhen.');
  });

  it('fasst den Tag kurz zusammen', () => {
    expect(weatherSummary(day({ tempMax: 6.4, tempMin: 2.1, code: 61 }))).toBe('6° / 2° · Regen');
  });
});

describe('seasonalAdvice / localSeason', () => {
  it('nimmt die Kalender-Jahreszeit auf der Nordhalbkugel', () => {
    expect(localSeason('2026-12-20', 52.5)).toBe('winter');
    expect(seasonalAdvice('2026-12-20', 52.5)).toMatchObject({ season: 'winter', outer: 'required', rain: false });
  });
  it('dreht die Jahreszeit auf der Südhalbkugel um', () => {
    expect(localSeason('2026-12-20', -33.9)).toBe('summer');
    expect(seasonalAdvice('2026-12-20', -33.9).outer).toBe('none');
    expect(localSeason('2026-07-10', -37.8)).toBe('winter');
    expect(localSeason('2026-04-10', -37.8)).toBe('autumn');
  });
  it('kennt in den Tropen nur Sommer', () => {
    expect(localSeason('2026-01-10', 13.7)).toBe('summer');
    expect(localSeason('2026-07-10', -8.4)).toBe('summer');
  });
  it('sagt ehrlich, dass nach Jahreszeit geplant ist', () => {
    expect(seasonalAdvice('2026-04-10', 48.1).line).toBe('Geplant nach Jahreszeit: Frühling');
    expect(seasonName('autumn')).toBe('Herbst');
  });
});

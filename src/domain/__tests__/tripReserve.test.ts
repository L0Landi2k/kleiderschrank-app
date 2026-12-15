import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { applyForecast, dropGarmentsFromTrips, packGroups, packProgress, planTripDays, tripPieces } from '../trip';
import { coolRisks, rainRisks, reserveSuggestions, RESERVE_UMBRELLA_ID } from '../tripReserve';
import { combineForecasts, datesForPlace, mergeWeather, placeOn, placesOn, sanitizeStops, tripTitle } from '../tripStops';
import type { Garment, Trip, TripDay } from '../types';
import type { DayWeather } from '../weather';

function demoWardrobe(): Garment[] {
  return DEMO_ITEMS.map(({ key, ...fields }, i) => ({
    ...fields,
    id: key,
    createdAt: i,
    imageUri: `${key}.png`,
    favorite: false,
    wearCount: 0,
  }));
}

const MUNICH = { name: 'München', country: 'Deutschland', lat: 48.14, lon: 11.58 };
const SALZBURG = { name: 'Salzburg', country: 'Österreich', lat: 47.8, lon: 13.04 };
const VIENNA = { name: 'Wien', country: 'Österreich', lat: 48.21, lon: 16.37 };

const w = (date: string, extra: Partial<DayWeather> = {}): DayWeather => ({ date, tempMax: 22, tempMin: 14, rainProbability: 5, code: 1, ...extra });

function trip(partial: Partial<Trip> = {}): Trip {
  return {
    id: 't1',
    createdAt: 0,
    city: MUNICH,
    start: '2027-05-10',
    end: '2027-05-11',
    occasions: ['casual'],
    days: [],
    packed: [],
    extras: [],
    seed: 1,
    ...partial,
  };
}

const day = (date: string, garmentIds: string[], weather?: DayWeather): TripDay => ({
  date,
  occasion: 'casual',
  garmentIds,
  weather,
  source: weather ? 'forecast' : 'season',
});

describe('Reise mit mehreren Orten', () => {
  const t2 = trip({ end: '2027-05-12', stops: [{ city: SALZBURG, from: '2027-05-11' }] });

  it('kennt den Ort je Tag und beide Orte am Wechseltag', () => {
    expect(placeOn(t2, '2027-05-10').name).toBe('München');
    expect(placeOn(t2, '2027-05-12').name).toBe('Salzburg');
    expect(placesOn(t2, '2027-05-11').map((c) => c.name)).toEqual(['München', 'Salzburg']);
    expect(placesOn(t2, '2027-05-12').map((c) => c.name)).toEqual(['Salzburg']);
    expect(tripTitle(t2)).toBe('München → Salzburg');
    expect(datesForPlace(t2, 0, ['2027-05-10', '2027-05-11', '2027-05-12'])).toEqual(['2027-05-10', '2027-05-11']);
  });

  it('kürzt lange Titel', () => {
    const many = trip({ stops: [{ city: SALZBURG, from: '2027-05-11' }, { city: VIENNA, from: '2027-05-12' }, { city: MUNICH, from: '2027-05-13' }] });
    expect(tripTitle(many)).toBe('München → … → München');
  });

  it('mischt das Wetter vorsichtig: kühler und nass, wenn es irgendwo regnet', () => {
    const m = mergeWeather([w('2027-05-11', { tempMax: 27, code: 0 }), w('2027-05-11', { tempMax: 15, tempMin: 9, rainProbability: 80, code: 63 })])!;
    expect(m.tempMax).toBe(15);
    expect(m.tempMin).toBe(9);
    expect(m.rainProbability).toBe(80);
    expect(m.code).toBe(63);
  });

  it('nimmt je Ort nur seine Tage und gibt am Wechseltag beide Werte für die Anzeige', () => {
    const munich = [w('2027-05-10', { tempMax: 27 }), w('2027-05-11', { tempMax: 26 }), w('2027-05-12', { tempMax: 25 })];
    const salzburg = [w('2027-05-11', { tempMax: 15, rainProbability: 80, code: 63 }), w('2027-05-12', { tempMax: 14, rainProbability: 90, code: 61 })];
    const { weather, legs } = combineForecasts(t2, ['2027-05-10', '2027-05-11', '2027-05-12'], [munich, salzburg]);
    expect(weather.map((x) => x.tempMax)).toEqual([27, 15, 14]);
    expect(legs['2027-05-11'].map((l) => l.name)).toEqual(['München', 'Salzburg']);
    expect(legs['2027-05-10']).toBeUndefined();
    // Die Tage bekommen Wetter + Einzelwerte, Regen in Salzburg landet im Wetter fürs Outfit.
    const days = planTripDays(['2027-05-10', '2027-05-11', '2027-05-12'], ['casual'], weather, {}, [], legs);
    expect(days[1].legs).toHaveLength(2);
    expect(days[1].weather?.rainProbability).toBe(80);
    expect(days[0].legs).toBeUndefined();
  });

  it('lässt einen Tag ohne Wetter, wenn ein Ort fehlt (keine einseitige Mischung)', () => {
    const { weather } = combineForecasts(t2, ['2027-05-11'], [[w('2027-05-11')], null]);
    expect(weather).toEqual([]);
  });

  it('applyForecast setzt und entfernt Einzelwerte', () => {
    const days = [{ ...day('2027-05-11', []), legs: [{ name: 'x', weather: w('2027-05-11') }] }];
    expect(applyForecast(days, [w('2027-05-11')], {})[0].legs).toBeUndefined();
  });

  it('prüft gespeicherte Stationen', () => {
    expect(
      sanitizeStops(
        [
          { city: SALZBURG, from: '2027-05-12' },
          { city: VIENNA, from: '2027-05-11' },
          { city: SALZBURG, from: '2027-05-10' }, // Reisebeginn: zählt nicht
          { city: { name: 'x', lat: NaN, lon: 1 }, from: '2027-05-11' },
          { city: VIENNA, from: '2027-05-20' }, // nach Reiseende
        ],
        '2027-05-10',
        '2027-05-12',
      )?.map((s) => s.city.name),
    ).toEqual(['Wien', 'Salzburg']);
    expect(sanitizeStops([], '2027-05-10', '2027-05-12')).toBeUndefined();
    expect(sanitizeStops('x', '2027-05-10', '2027-05-12')).toBeUndefined();
  });
});

describe('Für alle Fälle', () => {
  const garments = demoWardrobe();
  const today = '2027-05-08';
  // München sonnig, Salzburg „vielleicht Regen“: Outfits mit Canvas-Sneakern und Slippern, ohne Jacke.
  const base = trip({
    stops: [{ city: SALZBURG, from: '2027-05-11' }],
    days: [
      day('2027-05-10', ['d27', 'd12', 'd21'], w('2027-05-10', { tempMax: 25 })),
      day('2027-05-11', ['d28', 'd12', 'd20'], w('2027-05-11', { tempMax: 20, rainProbability: 35, code: 3 })),
    ],
  });

  it('erkennt möglichen Regen, aber nicht den, den die Kapsel schon bedient', () => {
    expect(rainRisks(base, today).map((r) => r.date)).toEqual(['2027-05-11']);
    const wet = trip({ days: [day('2027-05-11', ['d27'], w('2027-05-11', { rainProbability: 80, code: 61 }))] });
    expect(rainRisks(wet, today)).toEqual([]);
  });

  it('schlägt Regenjacke und geschlossene Schuhe aus dem Schrank vor, mit Begründung', () => {
    const list = reserveSuggestions(base, garments, today);
    expect(list.map((s) => s.kind)).toEqual(['rain', 'shoes']);
    expect(list[0].garment?.id).toBe('d11');
    expect(list[0].reason).toContain('35\u00a0% Regenrisiko');
    expect(list[0].reason).toContain('Salzburg');
    expect(list[1].garment?.id).toBe('d22');
  });

  it('ist still, wenn der Koffer schon gewappnet ist oder abgelehnt wurde', () => {
    const packed = { ...base, reserveIds: ['d11', 'd22'] };
    expect(reserveSuggestions(packed, garments, today)).toEqual([]);
    const skipped = { ...base, reserveSkipped: ['rain', 'shoes'] };
    expect(reserveSuggestions(skipped, garments, today)).toEqual([]);
    const umbrella = { ...base, extras: [{ id: 'x_umbrella', label: 'Regenschirm', packed: false }] };
    expect(reserveSuggestions(umbrella, garments, today).map((s) => s.kind)).toEqual(['shoes']);
  });

  it('nimmt einen Taschenschirm, wenn keine Regenjacke im Schrank ist', () => {
    const noJacket = garments.filter((g) => g.id !== 'd11');
    const [rain] = reserveSuggestions(base, noJacket, today);
    expect(rain.garment).toBeUndefined();
    expect(rain.extra?.id).toBe(RESERVE_UMBRELLA_ID);
  });

  it('weit weg ist die Vorhersage unsicher: schon 15 % zählen, ohne Vorhersage sowieso', () => {
    const far = trip({ days: [day('2027-05-11', ['d27', 'd12', 'd20'], w('2027-05-11', { rainProbability: 18 }))] });
    expect(rainRisks(far, '2027-05-01')).toHaveLength(1);
    expect(rainRisks(far, '2027-05-10')).toHaveLength(0);
    const unknown = trip({ days: [day('2027-05-11', ['d27', 'd12', 'd20'])] });
    expect(rainRisks(unknown, '2027-04-01')[0].detail).toBe('noch keine Vorhersage');
  });

  it('kühle Abende ohne Jacke: etwas zum Drüberziehen', () => {
    const cool = trip({ days: [day('2027-05-11', ['d27', 'd12', 'd22'], w('2027-05-11', { tempMax: 21, tempMin: 8 }))] });
    expect(coolRisks(cool, garments, today)).toHaveLength(1);
    const [s] = reserveSuggestions(cool, garments, today);
    expect(s.kind).toBe('warm');
    expect(s.garment?.category).toBe('tops');
    expect(s.reason).toContain('abends nur 8°');
  });

  it('im Sommer keine Winterstiefel als Regenschuhe, aber die leichte Regenjacke', () => {
    const summer = trip({
      days: [day('2027-07-11', ['d27', 'd12', 'd21'], w('2027-07-11', { tempMax: 27, tempMin: 17, rainProbability: 35 }))],
      start: '2027-07-11',
      end: '2027-07-11',
    });
    const list = reserveSuggestions(
      summer,
      garments.filter((g) => g.id !== 'd22'),
      '2027-07-09',
    );
    expect(list.map((s) => s.garment?.id)).toEqual(['d11']);
  });

  it('nichts für vergangene Reisen', () => {
    expect(reserveSuggestions(base, garments, '2027-06-01')).toEqual([]);
  });

  it('mit Packmaß: sagt, ob es noch passt', () => {
    const tight = { ...base, luggage: { size: 'backpack' as const, other: 'half' as const, flight: false } };
    const list = reserveSuggestions(tight, garments, today);
    expect(list.every((s) => typeof s.fits === 'boolean')).toBe(true);
  });

  it('Reserve-Teile stehen auf der Packliste und verschwinden mit dem Teil', () => {
    const t = { ...base, reserveIds: ['d11'] };
    expect(tripPieces(t)).toContain('d11');
    const item = packGroups(t, garments)
      .flatMap((g) => g.items)
      .find((i) => i.garment.id === 'd11');
    expect(item?.reserve).toBe(true);
    expect(packProgress(t).total).toBe(tripPieces(t).length);
    expect(dropGarmentsFromTrips([t], new Set(['d11']))[0].reserveIds).toEqual([]);
  });
});

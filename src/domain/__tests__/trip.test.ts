import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { suggestOutfits } from '../outfitEngine';
import {
  applyForecast,
  buildCapsule,
  CAPSULE_CAPS,
  dayOccasions,
  defaultExtras,
  dropGarmentsFromTrips,
  fillTrip,
  forecastHeadline,
  nextOutfitFor,
  packGroups,
  packProgress,
  planTripDays,
  refreshExtras,
  tripDates,
  TRIP_MAX_DAYS,
  tripLength,
  upcomingTrip,
  upsertTrip,
  weatherChanged,
  type CapsuleInput,
} from '../trip';
import { EMPTY_PREFS, type CustomOccasion, type Garment, type Trip, type TripDay } from '../types';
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

const LISBON = { name: 'Lissabon', country: 'Portugal', lat: 38.72, lon: -9.14 };

function trip(partial: Partial<Trip> = {}): Trip {
  return {
    id: 't1',
    createdAt: 0,
    city: LISBON,
    start: '2026-12-14',
    end: '2026-12-18',
    occasions: ['casual'],
    days: [],
    packed: [],
    extras: [],
    seed: 1,
    ...partial,
  };
}

const mild = (date: string, extra: Partial<DayWeather> = {}): DayWeather => ({ date, tempMax: 16, tempMin: 10, rainProbability: 10, code: 2, ...extra });

describe('tripDates / tripLength', () => {
  it('liefert alle Tage eingeschlossen', () => {
    expect(tripDates('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
  it('kennt Tagesausflüge', () => {
    expect(tripDates('2026-12-14', '2026-12-14')).toEqual(['2026-12-14']);
    expect(tripLength('2026-12-14', '2026-12-14')).toBe(1);
  });
  it('deckelt bei 14 Tagen', () => {
    expect(tripDates('2026-12-01', '2026-12-31')).toHaveLength(TRIP_MAX_DAYS);
    expect(tripLength('2026-12-01', '2026-12-31')).toBe(31);
  });
  it('ist robust bei verdrehten oder kaputten Daten', () => {
    expect(tripDates('2026-12-14', '2026-12-10')).toEqual(['2026-12-14']);
    expect(tripDates('kaputt', '2026-12-10')).toEqual([]);
  });
});

describe('dayOccasions', () => {
  const dates = tripDates('2026-12-14', '2026-12-18');
  it('verteilt reihum', () => {
    expect(dayOccasions(dates, ['business', 'casual'])).toEqual(['business', 'casual', 'business', 'casual', 'business']);
  });
  it('setzt Abend und Festlich höchstens einmal, nicht am Anreisetag', () => {
    const occ = dayOccasions(dates, ['casual', 'evening']);
    expect(occ.filter((o) => o === 'evening')).toHaveLength(1);
    expect(occ[0]).toBe('casual');
    expect(occ[3]).toBe('evening');
  });
  it('ohne Auswahl: Casual; Tagesausflug zum Abendessen: Abend', () => {
    expect(dayOccasions(dates, [])).toEqual(Array(5).fill('casual'));
    expect(dayOccasions(['2026-12-14'], ['casual', 'evening'])).toEqual(['evening']);
  });
});

describe('buildCapsule', () => {
  const garments = demoWardrobe();
  const byId = new Map(garments.map((g) => [g.id, g]));
  const dates = tripDates('2026-12-14', '2026-12-20');
  const cold = { season: 'autumn' as const, outer: 'required' as const, rain: false };
  const days: CapsuleInput[] = dates.map((date, i) => ({ date, occasion: i % 2 ? 'business_casual' : 'casual', weather: cold }));

  it('füllt alle Tage bei ausreichendem Schrank', () => {
    const c = buildCapsule(garments, EMPTY_PREFS, days, { seed: 1 });
    expect(c.gaps).toEqual([]);
    expect(c.days.every((d) => d.garmentIds.length >= 2)).toBe(true);
  });

  it('hält die Deckel für Schuhe, Jacken und Taschen ein', () => {
    for (const seed of [1, 2, 3, 4]) {
      const c = buildCapsule(garments, EMPTY_PREFS, days, { seed });
      for (const [cat, cap] of Object.entries(CAPSULE_CAPS)) {
        expect(c.pieces.filter((id) => byId.get(id)!.category === cat).length).toBeLessThanOrEqual(cap!);
      }
    }
  });

  it('nimmt nie dasselbe Oberteil an zwei Tagen hintereinander', () => {
    const c = buildCapsule(garments, EMPTY_PREFS, days, { seed: 2 });
    for (let i = 1; i < c.days.length; i++) {
      const tops = (ids: string[]) => ids.filter((id) => ['tops', 'dresses'].includes(byId.get(id)!.category));
      const prev = new Set(tops(c.days[i - 1].garmentIds));
      expect(tops(c.days[i].garmentIds).some((id) => prev.has(id))).toBe(false);
    }
  });

  it('braucht weniger Teile als jeden Tag den besten Einzelvorschlag', () => {
    const c = buildCapsule(garments, EMPTY_PREFS, days, { seed: 1 });
    // Naiv: jeden Tag der beste neue Vorschlag (ohne Wiederholung), ohne Rücksicht auf den Koffer.
    const shown: string[] = [];
    const naive = new Set(
      days.flatMap((d, i) => {
        const s = suggestOutfits(garments, EMPTY_PREFS, { occasion: d.occasion, weather: d.weather, today: d.date, count: 1, seed: i + 1, excludeKeys: shown })[0];
        shown.push(s.key);
        return s.garmentIds;
      }),
    );
    expect(c.pieces.length).toBeLessThan(naive.size);
  });

  it('ist je Startwert reproduzierbar', () => {
    expect(buildCapsule(garments, EMPTY_PREFS, days, { seed: 5 })).toEqual(buildCapsule(garments, EMPTY_PREFS, days, { seed: 5 }));
  });

  it('verwendet schon Gepacktes bevorzugt wieder', () => {
    const keep = ['d21'];
    const warm = dates.map((date) => ({ date, occasion: 'casual' as const, weather: { season: 'summer' as const, outer: 'none' as const, rain: false } }));
    const c = buildCapsule(garments, EMPTY_PREFS, warm, { seed: 1, keep });
    expect(c.pieces).toContain('d21');
  });

  it('nimmt eine Jacke mit, wenn sie Pflicht ist', () => {
    const c = buildCapsule(garments, EMPTY_PREFS, days, { seed: 3 });
    for (const d of c.days) expect(d.garmentIds.some((id) => byId.get(id)!.category === 'outerwear')).toBe(true);
  });

  it('meidet offene Schuhe bei Regen', () => {
    const sandal: Garment = { ...garments.find((g) => g.id === 'd21')!, id: 'sandal', name: 'Sandalen', subcategory: 'Sandalen', favorite: true };
    const rainy = dates.map((date) => ({ date, occasion: 'casual' as const, weather: { season: 'summer' as const, outer: 'none' as const, rain: true } }));
    const c = buildCapsule([...garments, sandal], EMPTY_PREFS, rainy, { seed: 1 });
    expect(c.pieces).not.toContain('sandal');
  });

  it('meldet Lücken statt abzustürzen', () => {
    const tiny = garments.filter((g) => g.id === 'd27' || g.id === 'd13');
    const noJeans: CustomOccasion = {
      id: 'custom_x', createdAt: 0, label: 'Ohne Jeans', icon: 'star', formality: [2, 3], includes: ['casual'], excludeTerms: ['Jeans'], preferTerms: [],
    };
    const c = buildCapsule(tiny, EMPTY_PREFS, [{ date: '2026-12-14', occasion: 'custom_x' }, { date: '2026-12-15', occasion: 'casual' }], {
      seed: 1,
      customOccasions: [noJeans],
    });
    expect(c.gaps).toContain('2026-12-14');
    expect(c.days[1].garmentIds.length).toBeGreaterThan(0);
  });

  it('lässt von Hand gewählte Tage stehen', () => {
    const locked = ['d27', 'd13', 'd20'];
    const c = buildCapsule(garments, EMPTY_PREFS, [{ ...days[0], lockedIds: locked }, ...days.slice(1)], { seed: 1 });
    expect(c.days[0].garmentIds).toEqual(locked);
  });
});

describe('fillTrip / nextOutfitFor', () => {
  const garments = demoWardrobe();
  const base = trip({ days: planTripDays(tripDates('2026-12-14', '2026-12-18'), ['casual'], [mild('2026-12-14')]) });

  it('füllt Tage und Außerdem', () => {
    const t = fillTrip(base, garments, EMPTY_PREFS);
    expect(t.days.every((d) => d.garmentIds.length)).toBe(true);
    expect(t.extras.map((e) => e.id)).toContain('x_underwear');
  });

  it('liefert für einen Tag ein anderes Outfit', () => {
    const t = fillTrip(base, garments, EMPTY_PREFS);
    const next = nextOutfitFor(garments, EMPTY_PREFS, t, '2026-12-15');
    expect(next).toBeDefined();
    expect([...next!].sort()).not.toEqual([...t.days[1].garmentIds].sort());
  });
});

describe('Packliste', () => {
  const garments = demoWardrobe();
  const days: TripDay[] = [
    { date: '2026-12-14', occasion: 'casual', garmentIds: ['d27', 'd13', 'd20'], source: 'season' },
    { date: '2026-12-15', occasion: 'casual', garmentIds: ['d28', 'd13', 'd20'], source: 'season' },
  ];

  it('gruppiert nach Kategorie und zählt Tage', () => {
    const groups = packGroups(trip({ days, packed: ['d13'] }), garments);
    expect(groups.map((g) => g.category)).toEqual(['tops', 'bottoms', 'shoes']);
    const jeans = groups[1].items[0];
    expect(jeans).toMatchObject({ days: 2, packed: true });
  });

  it('zählt Teile und Außerdem im Fortschritt', () => {
    const t = trip({ days, packed: ['d13', 'd99'], extras: [{ id: 'x_sleep', label: 'Schlafsachen', packed: true }, { id: 'c_1', label: 'Buch', packed: false }] });
    expect(packProgress(t)).toEqual({ done: 2, total: 6 });
  });

  it('schlägt Regenschirm und Sonnenbrille nur bei passendem Wetter vor', () => {
    const wet: TripDay[] = [{ ...days[0], weather: mild('2026-12-14', { rainProbability: 80, code: 61 }), source: 'forecast' }, days[1]];
    expect(defaultExtras(wet).map((e) => e.id)).toContain('x_umbrella');
    expect(defaultExtras(days).map((e) => e.id)).not.toContain('x_umbrella');
    const hot: TripDay[] = [{ ...days[0], weather: mild('2026-12-14', { tempMax: 29 }), source: 'forecast' }];
    expect(defaultExtras(hot).map((e) => e.id)).toEqual(['x_sunglasses']);
    expect(defaultExtras(days).map((e) => e.label)).toContain('Unterwäsche und Socken (2×)');
  });

  it('behält beim Abgleich Eigenes und Abgehaktes', () => {
    const current = [
      { id: 'x_umbrella', label: 'Regenschirm', packed: true },
      { id: 'x_sunglasses', label: 'Sonnenbrille', packed: false },
      { id: 'c_1', label: 'Buch', packed: false },
    ];
    const next = refreshExtras(current, [{ id: 'x_sleep', label: 'Schlafsachen', packed: false }]);
    expect(next.map((e) => e.id)).toEqual(['x_umbrella', 'c_1', 'x_sleep']);
  });

  it('entfernt gelöschte Teile aus Reisen', () => {
    const [t] = dropGarmentsFromTrips([trip({ days, packed: ['d13'] })], new Set(['d13']));
    expect(t.packed).toEqual([]);
    expect(t.days[0].garmentIds).toEqual(['d27', 'd20']);
    const untouched = trip({ days });
    expect(dropGarmentsFromTrips([untouched], new Set(['x']))[0]).toBe(untouched);
  });
});

describe('Reisen verwalten', () => {
  it('findet die nächste Reise im Fenster', () => {
    const a = trip({ id: 'a', start: '2026-12-20', end: '2026-12-22' });
    const b = trip({ id: 'b', start: '2026-12-12', end: '2026-12-13' });
    const far = trip({ id: 'far', start: '2027-02-01', end: '2027-02-03' });
    const past = trip({ id: 'past', start: '2026-11-01', end: '2026-11-03' });
    expect(upcomingTrip([a, b, far, past], '2026-12-09')?.id).toBe('b');
    expect(upcomingTrip([a, far], '2026-12-21')?.id).toBe('a');
    expect(upcomingTrip([far, past], '2026-12-09')).toBeUndefined();
  });

  it('behält höchstens 20 Reisen und wirft die ältesten vergangenen raus', () => {
    let list: Trip[] = [];
    for (let i = 0; i < 25; i++) {
      const d = `2026-0${1 + Math.floor(i / 10)}-${String(10 + (i % 10)).padStart(2, '0')}`;
      list = upsertTrip(list, trip({ id: `t${i}`, start: d, end: d }), '2026-12-09');
    }
    expect(list).toHaveLength(20);
    expect(list.some((t) => t.id === 't0')).toBe(false);
    expect(list.some((t) => t.id === 't24')).toBe(true);
  });
});

describe('Vorhersage', () => {
  const days: TripDay[] = [{ date: '2026-12-14', occasion: 'casual', garmentIds: [], weather: mild('2026-12-14'), source: 'forecast' }];

  it('ignoriert ein Grad hin oder her', () => {
    expect(weatherChanged(days, [mild('2026-12-14', { tempMax: 17 })], LISBON.lat)).toBe(false);
  });
  it('meldet Regen oder Kälte', () => {
    expect(weatherChanged(days, [mild('2026-12-14', { rainProbability: 90, code: 63 })], LISBON.lat)).toBe(true);
    expect(weatherChanged(days, [mild('2026-12-14', { tempMax: 5 })], LISBON.lat)).toBe(true);
  });
  it('vergleicht Jahreszeit-Tage mit der neuen Vorhersage', () => {
    const season: TripDay[] = [{ date: '2026-12-14', occasion: 'casual', garmentIds: [], source: 'season' }];
    // Winter am Ziel ohne Vorhersage: Jacke Pflicht. 4° bleibt Winter mit Jacke: keine Änderung.
    expect(weatherChanged(season, [mild('2026-12-14', { tempMax: 4 })], LISBON.lat)).toBe(false);
    expect(weatherChanged(season, [mild('2026-12-14', { tempMax: 20 })], LISBON.lat)).toBe(true);
  });
  it('übernimmt die Vorhersage nach Datum', () => {
    const season: TripDay[] = [
      { date: '2026-12-14', occasion: 'casual', garmentIds: ['a'], source: 'season' },
      { date: '2026-12-30', occasion: 'casual', garmentIds: ['b'], source: 'season' },
    ];
    const next = applyForecast(season, [mild('2026-12-14')]);
    expect(next[0]).toMatchObject({ source: 'forecast', garmentIds: ['a'] });
    expect(next[1].source).toBe('season');
  });
  it('fasst die Vorhersage kurz zusammen', () => {
    expect(forecastHeadline([mild('a', { tempMax: 14, code: 61 })])).toBe('14°, Regen');
    expect(forecastHeadline([mild('a', { tempMax: 12 }), mild('b', { tempMax: 15.4, code: 63 })])).toBe('12° bis 15°, an einem Tag Regen');
  });
});

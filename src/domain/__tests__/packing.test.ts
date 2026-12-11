import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { checklistExtras, garmentLiters, groupExtras, isLayerPiece, packFill, sanitizeKinds, sanitizeLuggage, travelDayPieces } from '../packing';
import { capsuleCombos, dayOccasions, fillTrip, packGroups, packProgress, pickLayer, planTripDays, tripDates, tripPieces } from '../trip';
import { EMPTY_PREFS, type Garment, type Trip } from '../types';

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

const LISBON = {
  name: 'Lissabon',
  country: 'Portugal',
  lat: 38.72,
  lon: -9.14,
};

function trip(partial: Partial<Trip> = {}): Trip {
  const days = planTripDays(tripDates('2026-12-14', '2026-12-18'), ['casual']);
  return {
    id: 't1',
    createdAt: 0,
    city: LISBON,
    start: '2026-12-14',
    end: '2026-12-18',
    occasions: ['casual'],
    days,
    packed: [],
    extras: [],
    seed: 1,
    ...partial,
  };
}

const g = (partial: Partial<Garment>): Garment =>
  ({
    id: 'x',
    category: 'tops',
    subcategory: '',
    name: '',
    styleTags: [],
    colors: [],
    seasons: [],
    occasions: ['casual'],
    formality: 2,
    ...partial,
  }) as Garment;

describe('garmentLiters', () => {
  it('schätzt sperrige Teile größer', () => {
    expect(garmentLiters(g({ category: 'tops', subcategory: 'T-Shirt' }))).toBeLessThan(
      garmentLiters(g({ category: 'tops', subcategory: 'Pullover' })),
    );
    expect(garmentLiters(g({ category: 'shoes', subcategory: 'Sandalen' }))).toBeLessThan(
      garmentLiters(g({ category: 'shoes', subcategory: 'Stiefel' })),
    );
    expect(garmentLiters(g({ category: 'outerwear', subcategory: 'Wollmantel' }))).toBeGreaterThan(
      garmentLiters(g({ category: 'outerwear', subcategory: 'Trenchcoat' })),
    );
    expect(garmentLiters(g({ category: 'bags', bagSize: 'mini' }))).toBeLessThan(garmentLiters(g({ category: 'bags', bagSize: 'large' })));
  });
  it('erkennt Strick zum Drüberziehen', () => {
    expect(isLayerPiece(g({ subcategory: 'Cardigan' }))).toBe(true);
    expect(isLayerPiece(g({ subcategory: 'Bluse' }))).toBe(false);
  });
});

describe('packFill', () => {
  const pieces = [
    g({ id: 'coat', category: 'outerwear', subcategory: 'Mantel' }),
    g({ id: 'jacket', category: 'outerwear', subcategory: 'Jeansjacke' }),
    g({ id: 'boots', category: 'shoes', subcategory: 'Stiefel' }),
    g({ id: 'sneaker', category: 'shoes', subcategory: 'Sneaker' }),
    g({ id: 'tee', category: 'tops', subcategory: 'T-Shirt' }),
  ];
  it('zieht am Reisetag die sperrigste Jacke und die sperrigsten Schuhe an', () => {
    expect(
      travelDayPieces(pieces)
        .map((x) => x.id)
        .sort(),
    ).toEqual(['boots', 'coat']);
    const fill = packFill({ size: 'carry_on', other: 'normal', flight: true }, pieces, [{ id: 'x_sleep', liters: 1 }]);
    expect(fill.capacity).toBe(40);
    expect(fill.other).toBe(10);
    expect(fill.shoes).toBe(4);
    expect(fill.clothes).toBeCloseTo(3.7);
    expect(fill.extras).toBe(1);
    expect(fill.free).toBeCloseTo(30 - 8.7);
  });
  it('halber Koffer für Kosmetik lässt weniger Platz', () => {
    const a = packFill({ size: 'medium', other: 'little', flight: false }, pieces);
    const b = packFill({ size: 'medium', other: 'half', flight: false }, pieces);
    expect(b.budget).toBeLessThan(a.budget);
  });
  it('nimmt kaputte Daten nicht an', () => {
    expect(sanitizeLuggage({ size: 'riesig' })).toBeUndefined();
    expect(sanitizeLuggage({ size: 'backpack', other: '??' })).toEqual({
      size: 'backpack',
      other: 'normal',
      flight: false,
    });
    expect(sanitizeKinds(['beach', 'mars', 'beach'])).toEqual(['beach']);
  });
});

describe('Checkliste', () => {
  const base = {
    days: 4,
    kinds: [],
    wet: false,
    hot: false,
    cold: false,
    hasRainJacket: false,
    hasSportShoes: false,
  } as const;
  const ids = (x: Parameters<typeof checklistExtras>[0]) => checklistExtras(x).map((e) => e.id);
  it('Strand bringt Bade-Garderobe, Wellness den Bademantel', () => {
    expect(ids({ ...base, kinds: ['beach'] })).toEqual(expect.arrayContaining(['x_swim', 'x_beach_towel', 'x_sunscreen', 'x_sunglasses']));
    expect(ids({ ...base, kinds: ['wellness'] })).toEqual(expect.arrayContaining(['x_swim', 'x_robe', 'x_slides']));
    expect(ids(base)).not.toContain('x_swim');
  });
  it('Handgepäck im Flugzeug: Flüssigkeiten-Regel und Bordkarte', () => {
    const list = checklistExtras({
      ...base,
      luggage: { size: 'carry_on', other: 'normal', flight: true },
    });
    expect(list.map((e) => e.id)).toContain('x_liquids');
    expect(list.find((e) => e.id === 'x_tickets')?.label).toBe('Bordkarte und Buchungen');
    expect(
      ids({
        ...base,
        luggage: { size: 'large', other: 'normal', flight: true },
      }),
    ).not.toContain('x_liquids');
  });
  it('Berge: Regenjacke nur, wenn keine im Koffer ist', () => {
    expect(ids({ ...base, kinds: ['mountains'] })).toContain('x_rain_jacket');
    expect(ids({ ...base, kinds: ['mountains'], hasRainJacket: true })).not.toContain('x_rain_jacket');
  });
  it('gruppiert in fester Reihenfolge, Eigenes zuletzt', () => {
    const groups = groupExtras([...checklistExtras({ ...base, kinds: ['beach'] }), { id: 'c_1', label: 'Buch', packed: false }]);
    expect(groups[0].group).toBe('basics');
    expect(groups[groups.length - 1].group).toBeUndefined();
  });
});

describe('Kapsel nach Packmaß', () => {
  const garments = demoWardrobe();
  const byId = new Map(garments.map((x) => [x.id, x]));
  const volume = (t: Trip) => tripPieces(t).length;

  it('kleines Gepäck = weniger Teile, aber kein Tag bleibt leer', () => {
    const small = fillTrip(trip({ luggage: { size: 'backpack', other: 'normal', flight: true } }), garments, EMPTY_PREFS);
    const large = fillTrip(trip({ luggage: { size: 'large', other: 'little', flight: false } }), garments, EMPTY_PREFS);
    expect(small.days.every((d) => d.garmentIds.length)).toBe(true);
    expect(volume(small)).toBeLessThanOrEqual(volume(large));
    const shoes = new Set(small.days.flatMap((d) => d.garmentIds).filter((id) => byId.get(id)?.category === 'shoes'));
    expect(shoes.size).toBeLessThanOrEqual(2);
  });

  it('Rucksack passt (oder kommt so nah wie möglich heran)', () => {
    const small = fillTrip(trip({ luggage: { size: 'backpack', other: 'little', flight: false } }), garments, EMPTY_PREFS);
    const pieces = tripPieces(small).map((id) => byId.get(id)!);
    const fill = packFill(small.luggage!, pieces, small.extras);
    const plain = fillTrip(trip(), garments, EMPTY_PREFS);
    const plainFill = packFill(
      small.luggage!,
      tripPieces(plain).map((id) => byId.get(id)!),
      plain.extras,
    );
    expect(fill.used).toBeLessThanOrEqual(plainFill.used);
  });

  it('Reiseart bringt Extras in die Checkliste', () => {
    const t = fillTrip(
      trip({
        kinds: ['beach'],
        luggage: { size: 'carry_on', other: 'normal', flight: true },
      }),
      garments,
      EMPTY_PREFS,
    );
    expect(t.extras.map((e) => e.id)).toEqual(expect.arrayContaining(['x_swim', 'x_liquids']));
  });

  it('„Ausgehen & Feiern“ plant Abende öfter ein', () => {
    const dates = tripDates('2026-12-14', '2026-12-18');
    expect(dayOccasions(dates, ['casual', 'evening']).filter((o) => o === 'evening')).toHaveLength(1);
    expect(dayOccasions(dates, ['casual', 'evening'], {}, ['evening']).filter((o) => o === 'evening').length).toBeGreaterThan(1);
  });
});

describe('Zwiebellook und Kombis', () => {
  const garments = demoWardrobe();
  const byId = new Map(garments.map((x) => [x.id, x]));

  it('packt im Winter eine Strick-Schicht dazu, wenn keine dabei ist', () => {
    const t = fillTrip(trip(), garments, EMPTY_PREFS);
    const hasKnit = t.days.flatMap((d) => d.garmentIds).some((id) => isLayerPiece(byId.get(id)!));
    if (hasKnit) expect(t.layerIds).toEqual([]);
    else {
      expect(t.layerIds).toHaveLength(1);
      expect(isLayerPiece(byId.get(t.layerIds![0])!)).toBe(true);
      const groups = packGroups(t, garments);
      expect(groups.flatMap((x) => x.items).find((i) => i.garment.id === t.layerIds![0])).toMatchObject({ layer: true, days: 0 });
      expect(packProgress(t).total).toBe(tripPieces(t).length + t.extras.length);
    }
  });

  it('im Hochsommer keine Extra-Schicht', () => {
    const hot = {
      date: '',
      tempMax: 32,
      tempMin: 22,
      rainProbability: 0,
      code: 0,
    };
    const days = planTripDays(
      tripDates('2027-07-14', '2027-07-16'),
      ['casual'],
      ['2027-07-14', '2027-07-15', '2027-07-16'].map((date) => ({
        ...hot,
        date,
      })),
    );
    expect(
      pickLayer(
        { city: LISBON },
        days.map((d) => ({ ...d, garmentIds: ['d27', 'd13'] })),
        garments,
      ),
    ).toBeUndefined();
  });

  it('zählt Kombis aus dem Koffer und schlägt ungeplante vor', () => {
    const t = fillTrip(trip(), garments, EMPTY_PREFS);
    const c = capsuleCombos(t, garments, EMPTY_PREFS);
    const planned = new Set(
      t.days.map((d) =>
        d.garmentIds
          .filter((id) => ['tops', 'bottoms', 'dresses'].includes(byId.get(id)!.category))
          .sort()
          .join('|'),
      ),
    );
    expect(c.combos).toBeGreaterThanOrEqual(planned.size);
    for (const b of c.bonus) {
      expect(b.garmentIds.every((id) => tripPieces(t).includes(id))).toBe(true);
      expect(
        planned.has(
          b.garmentIds
            .filter((id) => ['tops', 'bottoms', 'dresses'].includes(byId.get(id)!.category))
            .sort()
            .join('|'),
        ),
      ).toBe(false);
    }
  });
});

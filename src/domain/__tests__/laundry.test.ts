import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { laundryOn, laundryState, packablePool, wearsPerWash, wornOrPlanned } from '../laundry';
import { suggestOutfits } from '../outfitEngine';
import { addDays } from '../rotation';
import { EMPTY_PREFS, type Category, type Garment } from '../types';
import { planWeek } from '../weekPlan';

const MON = '2026-12-14';
const TUE = '2026-12-15';

let n = 0;
function g(category: Category, subcategory: string, patch: Partial<Garment> = {}): Garment {
  return {
    id: `g${n++}`,
    createdAt: 0,
    imageUri: 'x.png',
    category,
    subcategory,
    name: subcategory,
    colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: [],
    occasions: ['business'],
    formality: 4,
    styleTags: [],
    favorite: false,
    wearCount: 0,
    ...patch,
  } as Garment;
}
const wear = (date: string, ...items: Garment[]) => ({ date, garmentIds: items.map((x) => x.id) });

describe('Wäsche', () => {
  it('kennt, was nach dem Tragen gewaschen wird', () => {
    expect(wearsPerWash(g('tops', 'Hemd'))).toBe(1);
    expect(wearsPerWash(g('dresses', 'Etuikleid'))).toBe(1);
    expect(wearsPerWash(g('dresses', 'Blazerkleid'))).toBe(1);
    expect(wearsPerWash(g('tops', 'Rollkragenpullover'))).toBe(3);
    expect(wearsPerWash(g('bottoms', 'Leggings'))).toBe(1);
    expect(wearsPerWash(g('bottoms', 'Skinny Jeans'))).toBe(5);
    expect(wearsPerWash(g('outerwear', 'Sakko'))).toBe(Infinity);
    expect(wearsPerWash(g('tops', 'Blazer'))).toBe(Infinity);
    expect(wearsPerWash(g('shoes', 'Sneaker'))).toBe(Infinity);
    expect(wearsPerWash(g('accessories', 'Strumpfhose'))).toBe(1);
    expect(wearsPerWash(g('accessories', 'Schal'))).toBe(Infinity);
  });

  it('Hemd fehlt ab dem nächsten Tag für fünf Tage, nicht am Trage-Tag', () => {
    const shirt = g('tops', 'Hemd');
    expect(laundryState(shirt, [MON], MON)).toBeNull();
    expect(laundryState(shirt, [MON], TUE)).toEqual({ since: MON, backOn: '2026-12-20', marked: false, wears: 1 });
    expect(laundryState(shirt, [MON], '2026-12-19')).not.toBeNull();
    expect(laundryState(shirt, [MON], '2026-12-20')).toBeNull();
    // Waschrhythmus aus dem Profil.
    expect(laundryState(shirt, [MON], '2026-12-18', 3)).toBeNull();
    expect(laundryState(shirt, [MON], '2026-12-21', 7)?.backOn).toBe('2026-12-22');
    // Ohne Trage-Log (geteilter Schrank) zählt das letzte Tragen.
    expect(laundryState({ ...shirt, lastWornAt: MON }, [], TUE)).not.toBeNull();
  });

  it('Hose erst nach drei Trage-Tagen, doppelte Einträge am selben Tag zählen einmal', () => {
    const pants = g('bottoms', 'Chino');
    expect(laundryState(pants, [MON, MON, MON], TUE)).toBeNull();
    expect(laundryState(pants, ['2026-12-10', '2026-12-12'], TUE)).toBeNull();
    expect(laundryState(pants, ['2026-12-10', '2026-12-12', MON], TUE)).not.toBeNull();
    // Danach wieder getragen: war gewaschen, zählt von vorn.
    expect(laundryState(pants, ['2026-12-08', '2026-12-10', '2026-12-12', MON], TUE)).toBeNull();
    // Lange Pause dazwischen: frisch.
    expect(laundryState(pants, ['2026-10-01', '2026-10-03', MON], TUE)).toBeNull();
  });

  it('nimmt Meldungen der Nutzerin ernst', () => {
    const shirt = g('tops', 'Hemd');
    expect(laundryState({ ...shirt, cleanAt: MON }, [MON], TUE)).toBeNull();
    expect(laundryState({ ...shirt, cleanAt: '2026-12-13' }, [MON], TUE)).not.toBeNull();
    const coat = g('outerwear', 'Mantel', { laundryAt: MON });
    expect(laundryState(coat, [], MON)).toEqual({ since: MON, backOn: '2026-12-20', marked: true, wears: 0 });
    expect(laundryState(coat, [], '2026-12-20')).toBeNull();
    expect(laundryState(coat, [TUE], '2026-12-16')).toBeNull();
  });

  it('Geplantes zählt für die Tage danach, außer es wurde etwas anderes getragen', () => {
    const a = g('tops', 'Hemd');
    const b = g('tops', 'Bluse');
    const plan = { date: MON, garmentIds: [a.id] };
    expect([...laundryOn([a, b], wornOrPlanned([], [plan], MON), TUE).keys()]).toEqual([a.id]);
    expect([...laundryOn([a, b], wornOrPlanned([wear(MON, b)], [plan], MON), TUE).keys()]).toEqual([b.id]);
    // Alte Pläne, die nie als getragen markiert wurden, zählen nicht.
    expect(wornOrPlanned([], [plan], TUE)).toEqual([]);
  });

  it('Vorschlag am nächsten Tag: Hemd nie, Sakko weiterhin', () => {
    const worn = g('tops', 'Weißes Hemd', { lastWornAt: MON });
    const others = [g('tops', 'Blaues Hemd'), g('tops', 'Bluse'), g('tops', 'Oxfordhemd')];
    const sakko = g('outerwear', 'Sakko', { lastWornAt: MON });
    const pool = [worn, ...others, sakko, g('bottoms', 'Stoffhose', { lastWornAt: MON }), g('bottoms', 'Chino'), g('shoes', 'Loafer', { lastWornAt: MON })];
    const off = new Set(laundryOn(pool, [], TUE).keys());
    expect([...off]).toEqual([worn.id]);
    const list = suggestOutfits(pool, EMPTY_PREFS, { occasion: 'business', today: TUE, unavailableIds: off });
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list.some((s) => s.garmentIds.includes(worn.id))).toBe(false);
    expect(list.every((s) => s.garmentIds.includes(sakko.id))).toBe(true);
    // „Outfit mit diesem Teil“ geht trotzdem.
    const anchored = suggestOutfits(pool, EMPTY_PREFS, { occasion: 'business', today: TUE, unavailableIds: off, anchorGarmentId: worn.id });
    expect(anchored.length && anchored.every((s) => s.garmentIds.includes(worn.id))).toBe(true);
  });

  it('kleiner Schrank: Vorschläge bleiben, das am längsten getragene Hemd kommt zuerst zurück', () => {
    const shirts = [0, 1, 2].map((i) => g('tops', `Hemd ${i}`, { lastWornAt: addDays(MON, -i) }));
    const pool = [...shirts, g('tops', 'Hoodie', { occasions: ['casual'], formality: 1 }), g('bottoms', 'Stoffhose'), g('bottoms', 'Chino'), g('shoes', 'Loafer')];
    const off = new Set(laundryOn(pool, [], TUE).keys());
    expect(off.size).toBe(3);
    const list = suggestOutfits(pool, EMPTY_PREFS, { occasion: 'business', today: TUE, unavailableIds: off });
    expect(list.length).toBeGreaterThanOrEqual(3);
    const ids = list.flatMap((s) => s.garmentIds);
    expect(ids).toContain(shirts[2].id);
    expect(ids).not.toContain(shirts[0].id);
    const only = [shirts[0], pool[4]];
    expect(suggestOutfits(only, EMPTY_PREFS, { occasion: 'business', today: TUE, unavailableIds: off })).toHaveLength(1);
  });

  it('Wochenplan lässt aus, was in der Wäsche ist', () => {
    const wardrobe = DEMO_ITEMS.map(({ key, ...f }, i) => ({ ...f, id: key, createdAt: i, imageUri: 'x', favorite: false, wearCount: 0 })) as Garment[];
    const days = [0, 1, 2].map((i) => ({ date: addDays(TUE, i), occasion: 'business_casual' as const }));
    const free = planWeek(wardrobe, EMPTY_PREFS, days);
    const top = free[TUE].find((id) => wearsPerWash(wardrobe.find((x) => x.id === id)!) === 1);
    expect(top).toBeDefined();
    const plan = planWeek(wardrobe, EMPTY_PREFS, days, { worn: [{ date: MON, garmentIds: [top!] }] });
    expect(Object.keys(plan)).toHaveLength(3);
    expect(Object.values(plan).flat()).not.toContain(top);
  });

  it('Koffer: ohne Wäsche, aber nie zu knapp', () => {
    const shirts = [0, 1, 2, 3, 4, 5].map((i) => g('tops', `Hemd ${i}`, { lastWornAt: addDays(MON, -i % 5) }));
    const off = laundryOn(shirts, [], TUE);
    expect(packablePool(shirts, off)).toHaveLength(4);
    expect(packablePool(shirts, off).map((x) => x.id)).not.toContain(shirts[0].id);
    expect(packablePool(shirts, off, new Set([shirts[0].id])).map((x) => x.id)).toContain(shirts[0].id);
  });
});

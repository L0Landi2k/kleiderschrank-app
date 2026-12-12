import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { outfitKey } from '../outfitEngine';
import { EMPTY_PREFS, type Garment } from '../types';
import { planWeek, swapDay, type WeekDayInput } from '../weekPlan';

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

const DAYS: WeekDayInput[] = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'].map((date) => ({
  date,
  occasion: 'business_casual',
  weather: { season: 'winter', outer: 'required', rain: false },
}));

describe('Wochenplan', () => {
  const wardrobe = demoWardrobe();
  const byId = new Map(wardrobe.map((g) => [g.id, g]));

  it('plant jeden Tag ein anderes Outfit', () => {
    const plan = planWeek(wardrobe, EMPTY_PREFS, DAYS);
    expect(Object.keys(plan)).toHaveLength(5);
    const keys = Object.values(plan).map((ids) => outfitKey(ids));
    expect(new Set(keys).size).toBe(5);
  });

  it('wiederholt kein Oberteil, solange genug da sind', () => {
    const plan = planWeek(wardrobe, EMPTY_PREFS, DAYS);
    const tops = Object.values(plan).flatMap((ids) => ids.filter((id) => byId.get(id)!.category === 'tops'));
    expect(new Set(tops).size).toBe(tops.length);
  });

  it('behält schon geplante Tage und meidet deren Teile', () => {
    const first = planWeek(wardrobe, EMPTY_PREFS, DAYS);
    const kept = first['2026-12-14'];
    const plan = planWeek(wardrobe, EMPTY_PREFS, DAYS.map((d, i) => (i === 0 ? { ...d, keep: kept } : d)));
    expect(plan['2026-12-14']).toEqual(kept);
    const keptTop = kept.find((id) => byId.get(id)!.category === 'tops');
    if (keptTop) expect(Object.entries(plan).filter(([d, ids]) => d !== '2026-12-14' && ids.includes(keptTop))).toHaveLength(0);
  });

  it('tauscht einen Tag gegen ein neues Outfit', () => {
    const plan = planWeek(wardrobe, EMPTY_PREFS, DAYS);
    const day = DAYS[2];
    const others = Object.entries(plan).filter(([d]) => d !== day.date).map(([, ids]) => ids);
    const next = swapDay(wardrobe, EMPTY_PREFS, day, others, [outfitKey(plan[day.date])]);
    expect(next).toBeDefined();
    expect(outfitKey(next!)).not.toBe(outfitKey(plan[day.date]));
  });
});

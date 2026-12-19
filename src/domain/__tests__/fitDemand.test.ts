import { describe, expect, it } from '@jest/globals';

import { fitDemand, firstMixed, lastWornByGarment, type FitDemandItem } from '../fitDemand';
import type { Category } from '../types';

const item = (id: string, category: Category, createdAt: number, extra: Partial<FitDemandItem> = {}): FitDemandItem => ({
  id,
  category,
  createdAt,
  wearCount: 0,
  seasons: [],
  ...extra,
});

const ctx = { today: '2026-12-19', season: 'winter' as const, lastWorn: {}, inOutfits: new Set<string>() };

describe('fitDemand', () => {
  it('mischt die ersten Teile über die Kategorien', () => {
    const items = [
      ...Array.from({ length: 10 }, (_, i) => item(`t${i}`, 'tops', i)),
      item('b0', 'bottoms', 20),
      item('s0', 'shoes', 21),
      item('b1', 'bottoms', 22),
    ];
    expect(firstMixed(items, 5)).toEqual(['t0', 'b0', 's0', 't1', 'b1']);
    expect(firstMixed(items, 50)).toHaveLength(13);
  });

  it('kleiner Schrank: alles sofort', () => {
    const items = Array.from({ length: 12 }, (_, i) => item(`t${i}`, 'tops', i));
    expect(fitDemand(items, ctx).size).toBe(12);
  });

  it('großer Schrank: seltene Teile erst bei Bedarf', () => {
    const items = Array.from({ length: 30 }, (_, i) => item(`t${i}`, 'tops', i, { seasons: ['summer'] }));
    items.push(item('fav', 'tops', 100, { favorite: true }));
    items.push(item('outfit', 'tops', 101));
    items.push(item('recent', 'tops', 102, { wearCount: 1 }));
    items.push(item('season', 'tops', 103, { wearCount: 1, seasons: ['winter'] }));
    items.push(item('offseason', 'tops', 104, { wearCount: 1, seasons: ['summer'] }));
    items.push(item('old', 'tops', 105, { wearCount: 1 }));
    items.push(item('counted', 'tops', 106, { wearCount: 3 }));
    items.push(item('suggested', 'tops', 107));
    items.push(item('suggestedOld', 'tops', 108));
    const demand = fitDemand(items, {
      ...ctx,
      inOutfits: new Set(['outfit']),
      lastWorn: { recent: '2026-11-01', season: '2026-02-01', offseason: '2026-07-01', old: '2025-06-01' },
      lastSuggested: { suggested: '2026-12-18', suggestedOld: '2026-12-01' },
    });
    expect(demand.has('t0')).toBe(true);
    expect(demand.has('t19')).toBe(true);
    expect(demand.has('t20')).toBe(false);
    for (const id of ['fav', 'outfit', 'recent', 'season', 'counted', 'suggested']) expect(demand.has(id)).toBe(true);
    for (const id of ['offseason', 'old', 'suggestedOld']) expect(demand.has(id)).toBe(false);
  });

  it('letzter Trage-Tag aus dem Tagebuch', () => {
    expect(lastWornByGarment([{ date: '2026-01-02', garmentIds: ['a', 'b'] }, { date: '2026-03-01', garmentIds: ['a'] }])).toEqual({ a: '2026-03-01', b: '2026-01-02' });
  });
});

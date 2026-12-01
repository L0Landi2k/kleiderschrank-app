import { describe, expect, it } from '@jest/globals';

import { wardrobeValue } from '../resale';
import { wardrobeSummary } from '../summary';
import type { Category } from '../types';

const garment = (createdAt: number, extra: { archivedAt?: number; category?: Category; price?: number } = {}) => ({
  category: extra.category ?? ('tops' as Category),
  wearCount: 0,
  createdAt,
  archivedAt: extra.archivedAt,
  price: extra.price,
});

describe('wardrobeSummary', () => {
  it('fasst Bestand, Tagebuch, Outfits und Bewertungen zusammen', () => {
    const garments = [garment(300, { price: 80 }), garment(100, { category: 'shoes' }), garment(200, { archivedAt: 500 })];
    const log = [{ date: '2026-12-01' }, { date: '2026-11-30' }, { date: '2026-11-30' }, { date: '2026-11-20' }];
    const s = wardrobeSummary(garments, log, [{ id: 'a' }, { id: 'b' }], { feedbackCount: 7 }, '2026-12-01');

    expect(s.items).toBe(2);
    // Wert nur aus Teilen im Schrank, gleiche Rechnung wie der Schrankwert.
    expect(s.value).toEqual(wardrobeValue(garments.slice(0, 2)));
    expect(s.outfitsWorn).toBe(4);
    expect(s.streak).toBe(2);
    expect(s.daysLogged).toBe(3);
    expect(s.savedOutfits).toBe(2);
    expect(s.ratings).toBe(7);
    // Ältestes Teil, auch wenn es inzwischen aussortiert ist.
    expect(s.since).toBe(100);
  });

  it('leerer Schrank ergibt Nullen ohne Startdatum', () => {
    const s = wardrobeSummary([], [], [], { feedbackCount: 0 }, '2026-12-01');
    expect(s).toMatchObject({ items: 0, outfitsWorn: 0, streak: 0, daysLogged: 0, savedOutfits: 0, ratings: 0 });
    expect(s.value.low).toBe(0);
    expect(s.since).toBeUndefined();
  });
});

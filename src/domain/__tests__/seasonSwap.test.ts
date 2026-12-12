import { describe, expect, it } from '@jest/globals';

import { seasonStart, seasonSwapOffer, wearableNow } from '../seasonSwap';
import type { Season } from '../types';

const g = (id: string, seasons: Season[], extra: { storedAt?: string; archivedAt?: number } = {}) => ({ id, seasons, ...extra });
const summer = ['s1', 's2', 's3', 's4'].map((id) => g(id, ['summer']));
const allYear = g('a', []);

describe('Saisonwechsel', () => {
  it('Winter im Januar gehört zum Vorjahr', () => {
    expect(seasonStart(new Date(2027, 0, 10)).key).toBe('2026-winter');
    expect(seasonStart(new Date(2026, 11, 3)).key).toBe('2026-winter');
  });

  it('bietet zu Winterbeginn das Einlagern der Sommerteile an', () => {
    const offer = seasonSwapOffer([...summer, allYear, g('w', ['winter']), g('herbst', ['autumn', 'spring'])], new Date(2026, 11, 5), undefined);
    expect(offer?.storeIds).toEqual(['s1', 's2', 's3', 's4']);
    expect(offer?.returnIds).toEqual([]);
  });

  it('fragt nicht bei wenigen Teilen, nach der Antwort oder spät in der Jahreszeit', () => {
    expect(seasonSwapOffer(summer.slice(0, 2), new Date(2026, 11, 5), undefined)).toBeNull();
    expect(seasonSwapOffer(summer, new Date(2026, 11, 5), '2026-winter')).toBeNull();
    expect(seasonSwapOffer(summer, new Date(2027, 1, 20), undefined)).toBeNull();
  });

  it('holt Eingelagertes zurück, wenn es wieder passt', () => {
    const stored = summer.map((x) => ({ ...x, storedAt: '2026-12-05' }));
    const offer = seasonSwapOffer(stored, new Date(2027, 5, 3), '2026-winter');
    expect(offer?.returnIds).toHaveLength(4);
    expect(wearableNow(stored)).toEqual([]);
  });

  it('ignoriert Aussortiertes', () => {
    const offer = seasonSwapOffer(summer.map((x) => ({ ...x, archivedAt: 1 })), new Date(2026, 11, 5), undefined);
    expect(offer).toBeNull();
  });
});

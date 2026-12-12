import { describe, expect, it } from '@jest/globals';

import { expiredShopTryOns, SHOP_KEEP_DAYS, SHOP_KEEP_MAX } from '../shopRetention';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 12);
const item = (id: string, ageDays: number, extra: Partial<{ saved: boolean; adoptedId: string; status: string }> = {}) => ({
  id,
  createdAt: now - ageDays * DAY,
  status: 'done',
  ...extra,
});

describe('expiredShopTryOns', () => {
  it('räumt alte, nicht gemerkte Anproben weg', () => {
    expect(expiredShopTryOns([item('neu', 2), item('alt', SHOP_KEEP_DAYS + 1)], now)).toEqual(['alt']);
  });

  it('behält Gemerktes, auch wenn es alt ist', () => {
    expect(expiredShopTryOns([item('merk', 200, { saved: true })], now)).toEqual([]);
  });

  it('übernommene Teile dürfen weg (Kopie liegt im Schrank)', () => {
    expect(expiredShopTryOns([item('gekauft', 40, { saved: true, adoptedId: 'g_1' })], now)).toEqual(['gekauft']);
  });

  it('lässt laufende Anproben in Ruhe', () => {
    expect(expiredShopTryOns([item('läuft', 90, { status: 'dressing' })], now)).toEqual([]);
  });

  it('begrenzt die Zahl, die ältesten gehen zuerst', () => {
    const many = Array.from({ length: SHOP_KEEP_MAX + 2 }, (_, i) => item(`i${i}`, i * 0.1));
    expect(expiredShopTryOns(many, now)).toEqual([`i${SHOP_KEEP_MAX}`, `i${SHOP_KEEP_MAX + 1}`]);
  });
});

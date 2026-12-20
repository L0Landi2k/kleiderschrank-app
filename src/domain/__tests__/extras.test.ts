import { describe, expect, it } from '@jest/globals';

import { formatGiftCode, GIFTS, giftCodeFromBytes, giftEndsAt, isGiftCode, normalizeGiftCode, PACKS, packsToOffer, productToExtra } from '../extras';
import { PLANS, productToPlan } from '../plans';
import { forSaleCount } from '../rotation';

const q = (key: 'tryOns' | 'avatars', used: number, limit: number | null) => ({ key, used, limit });

describe('Zusatzkäufe', () => {
  it('ordnet Produkt-IDs zu (auch mit Play-Suffix) und verwechselt sie nie mit Abos', () => {
    expect(productToExtra('pack_tryons_20')).toEqual({ kind: 'pack', pack: PACKS.tryOns20 });
    expect(productToExtra('pack_avatar_change:base')?.kind).toBe('pack');
    expect(productToExtra('gift_plus_12m')).toEqual({ kind: 'gift', gift: GIFTS.plus12 });
    expect(productToExtra('plus_monthly')).toBeNull();
    expect(productToExtra(null)).toBeNull();
    for (const p of [...Object.values(PACKS), ...Object.values(GIFTS)]) expect(productToPlan(p.productId)).toBeNull();
  });

  it('Geschenke kosten nicht weniger als das Abo selbst', () => {
    expect(GIFTS.plus12.priceEur).toBe(PLANS.plus.priceYearEur);
    expect(GIFTS.premium12.priceEur).toBe(PLANS.premium.priceYearEur);
    expect(GIFTS.plus3.priceEur).toBeGreaterThanOrEqual(2.8 * (PLANS.plus.priceMonthEur ?? 0));
  });

  it('Gutscheincodes: Format, Schreibweise egal, keine verwechselbaren Zeichen', () => {
    const code = giftCodeFromBytes(new Uint8Array(16).map((_, i) => i * 37));
    expect(isGiftCode(code)).toBe(true);
    expect(code).not.toMatch(/[01OIL]/);
    const shown = formatGiftCode(code);
    expect(shown).toMatch(/^TG-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(normalizeGiftCode(` ${shown.toLowerCase()} `)).toBe(code);
    expect(isGiftCode('TG12345')).toBe(false);
    expect(isGiftCode('TGOOOOOOOOOO')).toBe(false);
  });

  it('Geschenk läuft ab heute bzw. hängt sich an ein laufendes Geschenk an', () => {
    const now = Date.UTC(2027, 0, 1);
    expect(giftEndsAt(12, now)).toBe(now + 366 * 86_400_000);
    expect(giftEndsAt(3, now)).toBe(now + 92 * 86_400_000);
    expect(giftEndsAt(3, now, now + 10 * 86_400_000)).toBe(now + 102 * 86_400_000);
    expect(giftEndsAt(3, now, now - 86_400_000)).toBe(now + 92 * 86_400_000);
  });

  it('bietet Pakete nur mit Abo und erst bei knapper Menge an', () => {
    const base = { enabled: true, plan: 'plus' as const };
    expect(packsToOffer({ ...base, quotas: [q('tryOns', 10, 40), q('avatars', 0, 1)] })).toEqual([]);
    expect(packsToOffer({ ...base, quotas: [q('tryOns', 32, 40), q('avatars', 1, 1)] })).toEqual(['tryOns20', 'avatarChange']);
    expect(packsToOffer({ ...base, enabled: false, quotas: [q('tryOns', 40, 40)] })).toEqual([]);
    expect(packsToOffer({ enabled: true, plan: 'free', quotas: [q('tryOns', 2, 2)] })).toEqual([]);
    expect(packsToOffer({ ...base, introTrial: true, quotas: [q('tryOns', 10, 10)] })).toEqual([]);
  });

  it('zählt aussortierte, unverkaufte Teile', () => {
    expect(forSaleCount([{ archivedAt: 1 }, { archivedAt: 2, soldPrice: 10 }, {}, { archivedAt: 3, soldPrice: undefined }])).toBe(2);
  });
});

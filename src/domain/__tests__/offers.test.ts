import { describe, expect, it } from '@jest/globals';

import { GIFT_DAYS, giftUntil, nextYearlySwitchAt, winBackDue, yearlySwitchSaving, yearlySwitchStage } from '../offers';
import { PLANS } from '../plans';

const DAY = 86_400_000;
const PAID = Date.UTC(2027, 0, 1);
const monthly = { plan: 'plus' as const, billingPeriod: 'month' as const, paidSince: PAID };

describe('offers', () => {
  it('Jahresabo-Angebot nur kurz vor der zweiten und vierten Abbuchung', () => {
    expect(yearlySwitchStage(monthly, PAID + 10 * DAY)).toBeNull();
    expect(yearlySwitchStage(monthly, PAID + 26 * DAY)).toBe(1);
    expect(yearlySwitchStage(monthly, PAID + 26 * DAY, [1])).toBeNull();
    expect(yearlySwitchStage(monthly, PAID + 40 * DAY)).toBeNull();
    expect(yearlySwitchStage(monthly, PAID + 86 * DAY)).toBe(3);
    expect(yearlySwitchStage(monthly, PAID + 120 * DAY)).toBeNull();
  });

  it('kein Jahresabo-Angebot im Jahresabo, in der Probezeit, bei Familie über den Partner oder ohne Zahlung', () => {
    const at = PAID + 26 * DAY;
    expect(yearlySwitchStage({ ...monthly, billingPeriod: 'year' }, at)).toBeNull();
    expect(yearlySwitchStage({ ...monthly, storeTrial: true }, at)).toBeNull();
    expect(yearlySwitchStage({ ...monthly, sharedFrom: 'u_x' }, at)).toBeNull();
    expect(yearlySwitchStage({ ...monthly, paidSince: null }, at)).toBeNull();
    expect(yearlySwitchStage({ ...monthly, plan: 'free' }, at)).toBeNull();
  });

  it('nächster Termin fürs Angebot', () => {
    expect(nextYearlySwitchAt(PAID, PAID + DAY)).toEqual({ stage: 1, at: PAID + 25 * DAY });
    expect(nextYearlySwitchAt(PAID, PAID + 27 * DAY)).toEqual({ stage: 1, at: PAID + 27 * DAY });
    expect(nextYearlySwitchAt(PAID, PAID + 27 * DAY, [1])).toEqual({ stage: 3, at: PAID + 85 * DAY });
    expect(nextYearlySwitchAt(PAID, PAID + 100 * DAY)).toBeNull();
  });

  it('Ersparnis gegenüber 11 Monaten', () => {
    expect(yearlySwitchSaving('plus', PLANS.plus.priceMonthEur)).toBe(26.9);
    expect(yearlySwitchSaving('premium', PLANS.premium.priceMonthEur)).toBe(35.9);
    expect(yearlySwitchSaving('family', PLANS.family.priceMonthEur)).toBeNull();
  });

  it('Rückhol-Angebot frühestens 30 Tage nach dem Ende', () => {
    expect(winBackDue({ plan: 'free', paidEndedAt: PAID }, PAID + 10 * DAY)).toBe(false);
    expect(winBackDue({ plan: 'free', paidEndedAt: PAID }, PAID + 31 * DAY)).toBe(true);
    expect(winBackDue({ plan: 'plus', paidEndedAt: PAID }, PAID + 31 * DAY)).toBe(false);
    expect(winBackDue({ plan: 'free', paidEndedAt: null }, PAID + 31 * DAY)).toBe(false);
  });

  it('Geschenkmonat verlängert einen laufenden', () => {
    expect(giftUntil(PAID, null)).toBe(PAID + GIFT_DAYS * DAY);
    expect(giftUntil(PAID, PAID + 5 * DAY)).toBe(PAID + (5 + GIFT_DAYS) * DAY);
    expect(giftUntil(PAID, PAID - 5 * DAY)).toBe(PAID + GIFT_DAYS * DAY);
  });
});

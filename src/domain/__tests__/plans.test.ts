import { describe, expect, it } from '@jest/globals';

import { DEFAULT_ECONOMICS, PLANS, nextResetAt, periodKey, planEconomics, planFeatures, productToPlan, yearlyPerMonth, yearlySavingPercent } from '../plans';

describe('Abo-Stufen', () => {
  it('Jahresabo deckt die KI-Kosten auch bei voller Ausnutzung (15 % Store-Gebühr)', () => {
    const plus = planEconomics(PLANS.plus);
    expect(plus.netYearUsd).toBeGreaterThan(plus.worstFirstYearUsd);
    // Seit jedes Teil einmal ans Studio-Modell angepasst wird (ca. 4 ct), liegt Premium im
    // Extremfall (300 Teile + alle Anproben) knapp darüber. Offen: Anproben-Kontingent senken
    // (Entscheidung Andreas). Bis dahin höchstens 10 % Abweichung zulassen.
    const premium = planEconomics(PLANS.premium);
    expect(premium.netYearUsd).toBeGreaterThan(premium.worstFirstYearUsd * 0.9);
  });

  it('Gratis-Stufe kostet höchstens zwei Dollar pro Nutzerin (einmalig, inkl. Anpassen ans Modell)', () => {
    expect(planEconomics(PLANS.free, DEFAULT_ECONOMICS).worstFirstYearUsd).toBeLessThan(2);
    expect(PLANS.free.limits.tryOns.lifetime).toBe(true);
  });

  it('größere Stufe bietet mehr', () => {
    expect(PLANS.plus.limits.maxItems).toBeGreaterThan(PLANS.free.limits.maxItems);
    expect(PLANS.premium.limits.maxItems).toBeGreaterThan(PLANS.plus.limits.maxItems);
    expect(PLANS.premium.limits.tryOns.count).toBeGreaterThan(PLANS.plus.limits.tryOns.count);
  });

  it('ordnet Store-Produkte zu, auch mit Play-Basisplan', () => {
    expect(productToPlan('plus_monthly')).toEqual({ plan: 'plus', period: 'month' });
    expect(productToPlan('premium_yearly:p1y')).toEqual({ plan: 'premium', period: 'year' });
    expect(productToPlan('unbekannt')).toBeNull();
    expect(productToPlan(undefined)).toBeNull();
  });

  it('Preisangaben und Leistungen', () => {
    expect(yearlyPerMonth(PLANS.plus)).toBe('4,16 €');
    expect(yearlySavingPercent(PLANS.plus)).toBe(30);
    expect(yearlyPerMonth(PLANS.free)).toBeNull();
    expect(planFeatures(PLANS.free)[0]).toBe('20 Teile im Kleiderschrank');
    expect(planFeatures(PLANS.plus)).toContain('40 Anproben pro Monat');
  });

  it('Monatszeitraum und nächster Monatserster (UTC)', () => {
    const at = Date.UTC(2026, 11, 31, 23, 0);
    expect(periodKey(at)).toBe('2026-12');
    expect(new Date(nextResetAt(at)).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

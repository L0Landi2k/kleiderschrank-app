import { describe, expect, it } from '@jest/globals';

import {
  DEFAULT_ECONOMICS,
  PLANS,
  quotaPeriod,
  limitState,
  nextResetAt,
  periodKey,
  planEconomics,
  planFeatures,
  planRank,
  productToPlan,
  storeProductId,
  findStoreOffer,
  recommendedPlan,
  trialLeftLabel,
  trialStatus,
  yearlyPerMonth,
  yearlySavingPercent,
} from '../plans';

describe('Abo-Stufen', () => {
  it('Jahresabo deckt die KI-Kosten auch bei voller Ausnutzung (15 % Store-Gebühr)', () => {
    // Inkl. einmaligem Anpassen jedes Teils ans Studio-Modell (Premium daher 60 statt 80 Anproben).
    for (const plan of [PLANS.plus, PLANS.premium]) {
      const e = planEconomics(plan);
      expect(e.netYearUsd).toBeGreaterThan(e.worstFirstYearUsd);
    }
  });

  it('Testphase kostet höchstens dreieinhalb Dollar pro Nutzerin (einmalig, inkl. Anpassen ans Modell)', () => {
    expect(planEconomics(PLANS.free, DEFAULT_ECONOMICS).worstFirstYearUsd).toBeLessThan(3.5);
    expect(PLANS.free.limits.tryOns.lifetime).toBe(true);
    expect(PLANS.free.trialDays).toBe(14);
    expect(PLANS.plus.trialDays).toBeUndefined();
  });

  it('Stil-Chat: Testphase bleibt mit allen 15 Fragen unter dreieinhalb Dollar; Abos weisen ihn getrennt aus', () => {
    const trial = planEconomics(PLANS.free);
    expect(trial.worstFirstYearUsd + trial.chatYearUsd).toBeLessThan(3.5);
    // Offene Entscheidung (Projektleitung): Bei voller Ausnutzung aller Limits plus Chat deckt das Jahresabo
    // die KI-Kosten nicht mehr (Plus ca. 43 $ bei 38,6 $ netto, auch mit 40 statt 60 Fragen). Darum steht der Chat hier getrennt.
    expect(planEconomics(PLANS.plus).chatYearUsd).toBeCloseTo(40 * 12 * DEFAULT_ECONOMICS.chatUsd);
    expect(planEconomics(PLANS.premium).chatYearUsd).toBeCloseTo(120 * 12 * DEFAULT_ECONOMICS.chatUsd);
  });

  it('Testphase: Tage bis zum Ende, danach vorbei', () => {
    const start = Date.UTC(2026, 11, 1, 10);
    const day = 24 * 60 * 60 * 1000;
    expect(trialStatus(PLANS.plus, start)).toBeNull();
    expect(trialStatus(PLANS.free, start, start)).toEqual({ endsAt: start + 14 * day, daysLeft: 14, expired: false });
    expect(trialStatus(PLANS.free, start, start + 13 * day + 1)?.daysLeft).toBe(1);
    expect(trialStatus(PLANS.free, start, start + 14 * day)).toMatchObject({ daysLeft: 0, expired: true });
    expect(trialLeftLabel({ endsAt: Date.now() + 3 * day - 1000, daysLeft: 3, expired: false })).toBe('noch 3 Tage');
    expect(trialLeftLabel({ endsAt: Date.now() + 1000, daysLeft: 1, expired: false })).toBe('endet heute');
    expect(trialLeftLabel({ endsAt: 0, daysLeft: 0, expired: true })).toBe('vorbei');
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
    expect(yearlyPerMonth(PLANS.plus)).toBe('4,99 €');
    expect(yearlySavingPercent(PLANS.plus)).toBe(28);
    expect(yearlyPerMonth(PLANS.free)).toBeNull();
    expect(planFeatures(PLANS.free)[0]).toBe('14 Tage alles kostenlos ausprobieren');
    expect(planFeatures(PLANS.free)).toContain('Platz für 25 Teile');
    expect(planFeatures(PLANS.plus)).toContain('40 Anproben im Studio pro Monat');
    expect(planFeatures(PLANS.free)).toContain('5 Shop-Fotos und 5 Anproben im Studio');
    expect(planFeatures(PLANS.plus)).toContain('Stilberatung im Chat: 40 Fragen pro Monat');
    expect(planFeatures(PLANS.premium)).toContain('Stilberatung im Chat: 120 Fragen pro Monat');
    expect(planFeatures(PLANS.free)).toContain('15 Fragen an deine Stylistin');
    // Stil-Fragen: Testphase einmalig 15, Abos je Monat 40 bzw. 120
    expect(PLANS.free.limits.styleChat).toEqual({ count: 15, lifetime: true });
    expect(PLANS.plus.limits.styleChat).toEqual({ count: 40, lifetime: false });
    expect(PLANS.premium.limits.styleChat).toEqual({ count: 120, lifetime: false });
  });

  it('Modell-Wechsel zählen bei Abos je Kalenderjahr', () => {
    const at = Date.UTC(2026, 11, 31, 23, 0);
    expect(quotaPeriod(PLANS.plus.limits.avatars, at)).toBe('Y2026');
    expect(quotaPeriod(PLANS.free.limits.avatars, at)).toBe('lifetime');
    expect(quotaPeriod(PLANS.plus.limits.tryOns, at)).toBe('2026-12');
    expect(PLANS.plus.limits.avatars.count).toBe(1);
    expect(PLANS.premium.limits.avatars.count).toBe(2);
  });

  it('Monatszeitraum und nächster Monatserster (UTC)', () => {
    const at = Date.UTC(2026, 11, 31, 23, 0);
    expect(periodKey(at)).toBe('2026-12');
    expect(new Date(nextResetAt(at)).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('Füllstand: fast voll ab 80 %, voll am Limit', () => {
    expect(limitState(0, 120)).toBe('ok');
    expect(limitState(95, 120)).toBe('ok');
    expect(limitState(96, 120)).toBe('near');
    expect(limitState(119, 120)).toBe('near');
    expect(limitState(120, 120)).toBe('full');
    expect(limitState(130, 120)).toBe('full');
    expect(limitState(0, 0)).toBe('full');
  });

  it('empfiehlt die kleinste bezahlte Stufe mit Luft', () => {
    expect(recommendedPlan(0)).toBe('plus');
    expect(recommendedPlan(15)).toBe('plus');
    expect(recommendedPlan(31)).toBe('plus');
    expect(recommendedPlan(95)).toBe('plus');
    expect(recommendedPlan(96)).toBe('premium');
    expect(recommendedPlan(400)).toBe('premium');
    expect(planRank('free')).toBeLessThan(planRank('plus'));
    expect(planRank('plus')).toBeLessThan(planRank('premium'));
  });
});

describe('Store-Angebote', () => {
  it('findet die Produkt-ID zu Stufe und Laufzeit', () => {
    expect(storeProductId('premium', 'month')).toBe('premium_monthly');
    expect(storeProductId('free', 'month')).toBeNull();
  });

  it('wählt das passende Angebot, auch mit Play-Basisplan', () => {
    const offers = [{ productId: 'plus_monthly:monthly' }, { productId: 'plus_yearly:yearly' }, { productId: 'premium_yearly' }, { productId: 'fremd' }];
    expect(findStoreOffer(offers, 'plus', 'year')?.productId).toBe('plus_yearly:yearly');
    expect(findStoreOffer(offers, 'premium', 'year')?.productId).toBe('premium_yearly');
    expect(findStoreOffer(offers, 'premium', 'month')).toBeNull();
  });
});

import { describe, expect, it } from '@jest/globals';

import {
  DEFAULT_ECONOMICS,
  PLANS,
  PLAN_FEATURES,
  STORE_TRIAL_DAYS,
  STORE_TRIAL_LIMITS,
  featureLabel,
  limitsFor,
  planHas,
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

  it('kostenlose Stufe kostet je Konto einmalig höchstens anderthalb Dollar und nichts laufend', () => {
    // 50 Erkennungen, 3 Shop-Fotos, 2 Anproben; kein Anpassen ans Modell, kein persönliches Modell, kein Chat.
    const free = planEconomics(PLANS.free, DEFAULT_ECONOMICS);
    expect(free.worstFirstYearUsd + free.chatYearUsd).toBeLessThan(1.5);
    expect(PLANS.free.limits.maxItems).toBe(40);
    expect(PLANS.free.limits.newItems).toEqual({ count: 50, lifetime: true });
    expect(PLANS.free.limits.tryOns.lifetime).toBe(true);
    expect(PLANS.free.limits.styleChat.count).toBe(0);
    expect(PLANS.free.limits.avatars.count).toBe(0);
    // Dauerhaft kostenlos: keine Testphase mehr, die abläuft.
    expect(PLANS.free.trialDays).toBeUndefined();
    expect(trialStatus(PLANS.free, Date.now())).toBeNull();
  });

  it('Abo-Funktionen: kostenlos keine, bezahlt alle', () => {
    for (const feature of PLAN_FEATURES) {
      expect(planHas('free', feature)).toBe(false);
      expect(planHas('plus', feature)).toBe(true);
      expect(planHas('premium', feature)).toBe(true);
      expect(featureLabel(feature)).toBeTruthy();
    }
  });

  it('Gratis-Probezeit im Store: kleine Probe-Kontingente, Budget unter zweieinhalb Dollar', () => {
    const l = limitsFor('plus', true);
    expect(l.shopPhotos).toBe(STORE_TRIAL_LIMITS.shopPhotos);
    expect(l.tryOns).toEqual({ count: 10, lifetime: true });
    expect(l.maxItems).toBe(PLANS.plus.limits.maxItems);
    // Ohne Probezeit und in der kostenlosen Stufe gelten die normalen Werte.
    expect(limitsFor('plus')).toBe(PLANS.plus.limits);
    expect(limitsFor('free', true)).toBe(PLANS.free.limits);
    const e = DEFAULT_ECONOMICS;
    const usd = STORE_TRIAL_LIMITS.shopPhotos * (e.itemUsd + e.fitUsd) + STORE_TRIAL_LIMITS.tryOns.count * e.tryOnUsd + e.avatarUsd + STORE_TRIAL_LIMITS.styleChat.count * e.chatUsd;
    expect(usd).toBeLessThan(2.6);
    expect(STORE_TRIAL_DAYS).toBe(14);
  });

  it('Stil-Chat: Abos weisen ihn getrennt aus', () => {
    // Offene Entscheidung (Projektleitung): Bei voller Ausnutzung aller Limits plus Chat deckt das Jahresabo
    // die KI-Kosten nicht mehr (Plus ca. 43 $ bei 38,6 $ netto, auch mit 40 statt 60 Fragen). Darum steht der Chat hier getrennt.
    expect(planEconomics(PLANS.plus).chatYearUsd).toBeCloseTo(40 * 12 * DEFAULT_ECONOMICS.chatUsd);
    expect(planEconomics(PLANS.premium).chatYearUsd).toBeCloseTo(120 * 12 * DEFAULT_ECONOMICS.chatUsd);
  });

  it('Testphasen-Anzeige (alte Daten): Beschriftung der Resttage', () => {
    const day = 24 * 60 * 60 * 1000;
    expect(trialStatus(PLANS.plus, Date.now())).toBeNull();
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
    expect(planFeatures(PLANS.free)[0]).toBe('Platz für 40 Teile');
    expect(planFeatures(PLANS.free)).toContain('Jeden Tag ein Outfit-Vorschlag');
    expect(planFeatures(PLANS.plus)).toContain('40 Anproben im Studio pro Monat');
    expect(planFeatures(PLANS.free)).toContain('3 Shop-Fotos und 2 Anproben zum Ausprobieren');
    expect(planFeatures(PLANS.plus)).toContain('Stilberatung im Chat: 40 Fragen pro Monat');
    expect(planFeatures(PLANS.premium)).toContain('Stilberatung im Chat: 120 Fragen pro Monat');
    // Stil-Fragen: kostenlos keine, Abos je Monat 40 bzw. 120
    expect(PLANS.free.limits.styleChat).toEqual({ count: 0, lifetime: true });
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

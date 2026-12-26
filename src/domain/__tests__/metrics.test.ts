import { describe, expect, it } from '@jest/globals';

import { dayKey, evaluateKpis, itemMilestones, median, planBucket, sanitizeEvents, toMetricKind, weekKey, type MetricKpis } from '../metrics';

const NOW = Date.UTC(2026, 11, 20, 12);

describe('Kennzahlen', () => {
  it('lässt nur bekannte Schritte mit kurzer Art und plausibler Zeit durch', () => {
    const out = sanitizeEvents(
      [
        { name: 'items_1' },
        { name: 'offer_seen', kind: 'gate_trip', at: NOW - 1000 },
        { name: 'offer_seen', kind: 'Mein Name <script>' },
        { name: 'nope' },
        'x',
        { name: 'paid' },
        { name: 'tryon', at: NOW - 30 * 86_400_000 },
      ],
      NOW,
    );
    expect(out).toEqual([
      { name: 'items_1', at: NOW },
      { name: 'offer_seen', kind: 'gate_trip', at: NOW - 1000 },
      { name: 'offer_seen', at: NOW },
      { name: 'tryon', at: NOW },
    ]);
    expect(sanitizeEvents(Array.from({ length: 80 }, () => ({ name: 'tryon' })), NOW)).toHaveLength(50);
    expect(sanitizeEvents(null)).toEqual([]);
  });

  it('macht aus Kennungen erlaubte Unterarten', () => {
    expect(toMetricKind('moreSuggestions')).toBe('more_suggestions');
    expect(toMetricKind('special_yearlySwitch')).toBe('special_yearly_switch');
    expect(toMetricKind('plus_monthly')).toBe('plus_monthly');
  });

  it('Meilensteine, Tage, Wochen, Gruppen', () => {
    expect(itemMilestones(0)).toEqual([]);
    expect(itemMilestones(16)).toEqual(['items_1', 'items_5', 'items_15']);
    expect(dayKey(NOW)).toBe('2026-12-20');
    expect(weekKey(NOW)).toBe('2026-12-14'); // Sonntag → Montag davor
    expect(weekKey(Date.UTC(2026, 11, 14, 3))).toBe('2026-12-14');
    expect(planBucket({ plan: 'free' })).toBe('free');
    expect(planBucket({ plan: 'plus', storeTrial: true })).toBe('trial');
    expect(planBucket({ plan: 'premium' })).toBe('paid');
  });

  const calm: MetricKpis = {
    maturedAccounts: 200,
    maturedPaid: 10,
    freeActive30: 100,
    freeCostEur30: 20,
    paying: 40,
    creditHits30: 1,
    cancels30: 2,
    dauLastDay: 100,
    dauPrev7Avg: 105,
    youngAccounts: 100,
    youngNoItem: 30,
    brakeEvents24h: 0,
  };

  it('meldet nichts, solange alles im Rahmen ist', () => {
    expect(evaluateKpis(calm)).toEqual([]);
  });

  it('meldet Schwellen nur mit genug Daten', () => {
    const ids = (k: Partial<MetricKpis>) => evaluateKpis({ ...calm, ...k }).map((a) => a.id);
    expect(ids({ maturedPaid: 2 })).toEqual(['conversion']);
    expect(ids({ maturedAccounts: 20, maturedPaid: 0 })).toEqual([]);
    expect(ids({ freeCostEur30: 50 })).toEqual(['free_cost']);
    expect(ids({ creditHits30: 5 })).toEqual(['credit_hits']);
    expect(ids({ cancels30: 10 })).toEqual(['churn']);
    expect(ids({ dauLastDay: 50 })).toEqual(['dau_drop']);
    expect(ids({ youngNoItem: 70 })).toEqual(['no_item']);
    expect(ids({ brakeEvents24h: 1 })[0]).toBe('brake');
    expect(ids({ paidActive30: 20, nearLimitPaid: 8 })).toEqual(['near_limit']);
    expect(ids({ paidActive30: 20, nearLimitPaid: 4 })).toEqual([]);
    expect(ids({ paidActive30: 5, nearLimitPaid: 5 })).toEqual([]);
  });

  it('rechnet den Median', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

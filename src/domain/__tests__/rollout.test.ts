import { describe, expect, it } from '@jest/globals';

import { ROLLOUT_RULES, ruleReady, streakDays, type DailyMetrics } from '../rollout';

const market = ROLLOUT_RULES.find((r) => r.feature === 'market')!;
const days = (n: number, mau: number, forSale: number, from = '2027-03-10'): DailyMetrics[] =>
  Array.from({ length: n }, (_, i) => ({ day: new Date(Date.parse(`${from}T00:00:00Z`) - i * 86_400_000).toISOString().slice(0, 10), mau, forSale }));

describe('Automatische Freischaltung', () => {
  it('Marktplatz: 5.000 aktive Konten an 7 Tagen in Folge und 1.000 Teile zum Verkaufen', () => {
    expect(market).toMatchObject({ minMau: 5000, days: 7, minForSale: 1000 });
    expect(ruleReady(market, days(7, 5000, 1000))).toBe(true);
    expect(ruleReady(market, days(6, 8000, 3000))).toBe(false);
    expect(ruleReady(market, days(7, 4999, 3000))).toBe(false);
    expect(ruleReady(market, days(7, 6000, 999))).toBe(false);
  });

  it('ein schwacher Tag oder eine Lücke unterbricht die Folge', () => {
    const h = days(10, 6000, 2000);
    h[2] = { ...h[2], mau: 100 };
    expect(streakDays(market, h)).toBe(2);
    const gap = days(10, 6000, 2000).filter((_, i) => i !== 3);
    expect(streakDays(market, gap)).toBe(3);
    // Reihenfolge der Einträge egal
    expect(streakDays(market, [...days(8, 6000, 2000)].reverse())).toBe(8);
  });

  it('Shop-Partner: 1.000 aktive Konten an 7 Tagen in Folge, ohne Bedingung zum Marktplatz', () => {
    const partners = ROLLOUT_RULES.find((r) => r.feature === 'partners')!;
    expect(ruleReady(partners, days(7, 1000, 0))).toBe(true);
    expect(ruleReady(partners, days(7, 999, 5000))).toBe(false);
  });
});

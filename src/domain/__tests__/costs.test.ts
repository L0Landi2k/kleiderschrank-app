import { describe, expect, it } from '@jest/globals';

import { byDay, byKind, claudeCostUsd, formatUsd, imageCost, projections, unitCosts, usageCsv, type UsageEvent } from '../costs';

const ev = (p: Partial<UsageEvent>): UsageEvent => ({
  id: Math.random().toString(36),
  at: new Date(2026, 10, 28, 12).getTime(),
  kind: 'garment-analysis',
  provider: 'anthropic',
  model: 'claude-opus-5-5',
  inputTokens: 0,
  outputTokens: 0,
  images: 0,
  costUsd: 0,
  ...p,
});

describe('claudeCostUsd', () => {
  it('rechnet nach Modell', () => {
    expect(claudeCostUsd('claude-opus-5-5', { input_tokens: 3000, output_tokens: 400 })).toBeCloseTo(0.02, 5);
    expect(claudeCostUsd('claude-sonnet-5-5', { input_tokens: 3000, output_tokens: 400 })).toBeCloseTo(0.01, 5);
    expect(claudeCostUsd('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(0.1, 5);
  });
  it('berücksichtigt Cache-Tokens', () => {
    expect(claudeCostUsd('claude-opus-5-5', { input_tokens: 0, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.4, 5);
  });
});

describe('imageCost', () => {
  it('nutzt den gemeldeten Verbrauch', () => {
    const c = imageCost('gemini-3-pro-image', { promptTokenCount: 1000, candidatesTokenCount: 1120, candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1120 }] }, 1, 1);
    expect(c.costUsd).toBeCloseTo(0.002 + 0.1344, 4);
  });
  it('rechnet Denk-Tokens als Textausgabe', () => {
    const c = imageCost('gemini-nano-banana-2.1', { promptTokenCount: 0, candidatesTokenCount: 1120, thoughtsTokenCount: 1000 }, 1, 1);
    expect(c.costUsd).toBeCloseTo(0.0336 + 0.0075, 4);
  });
  it('fällt ohne Verbrauch auf den Bildpreis zurück', () => {
    const c = imageCost('gemini-nano-banana-2.1', undefined, 1, 2);
    expect(c.costUsd).toBeGreaterThan(0.0336);
    expect(c.costUsd).toBeLessThan(0.04);
  });
});

describe('Auswertung', () => {
  const events = [
    ev({ costUsd: 0.02 }),
    ev({ costUsd: 0.03 }),
    ev({ kind: 'shop-photo', provider: 'google', model: 'gemini-nano-banana-2.1', images: 1, costUsd: 0.035, ref: 'g1' }),
    ev({ kind: 'studio-check', costUsd: 0.015, ref: 'g1' }),
    ev({ kind: 'shop-photo', provider: 'google', model: 'gemini-3-pro-image', images: 1, costUsd: 0.136, ref: 'g1' }),
    ev({ kind: 'shop-photo', provider: 'google', model: 'gemini-nano-banana-2.1', images: 1, costUsd: 0.035, ref: 'g2', at: new Date(2026, 10, 27, 9).getTime() }),
  ];

  it('summiert je Art und Tag', () => {
    expect(byKind(events).map((r) => [r.kind, r.sum.calls])).toEqual([
      ['garment-analysis', 2],
      ['shop-photo', 3],
      ['studio-check', 1],
    ]);
    expect(byDay(events).map((r) => r.day)).toEqual(['2026-11-28', '2026-11-27']);
  });

  it('mittelt je Teil inklusive Wiederholung mit Pro', () => {
    const u = unitCosts(events);
    expect(u.analysis.usd).toBeCloseTo(0.025, 5);
    expect(u.shopPhoto.samples).toBe(2);
    expect(u.shopPhoto.usd).toBeCloseTo((0.035 + 0.015 + 0.136 + 0.035) / 2, 5);
    expect(u.garment.measured).toBe(true);
    expect(u.tryOn.measured).toBe(false);
  });

  it('rechnet hoch', () => {
    const u = unitCosts(events);
    const p = projections(u);
    expect(p[0].usd).toBeCloseTo(50 * u.garment.usd, 5);
    expect(p[2].usd).toBeCloseTo(14 * u.tryOn.usd, 5);
  });

  it('nutzt Richtwerte ohne Daten', () => {
    const u = unitCosts([]);
    expect(u.garment.measured).toBe(false);
    expect(u.garment.usd).toBeGreaterThan(0);
  });

  it('exportiert CSV', () => {
    expect(usageCsv(events).split('\n')).toHaveLength(events.length + 1);
  });
});

describe('formatUsd', () => {
  it('zeigt Cent und Dollar', () => {
    expect(formatUsd(0.034)).toBe('3,4 ct');
    expect(formatUsd(0.134)).toBe('13 ct');
    expect(formatUsd(3.7)).toBe('3,70 $');
  });
});

import { describe, expect, test } from '@jest/globals';

import { babyAdvice, demoBabyItems, isBabyAge } from '../babyDress';
import type { ChildItem } from '../children';

const child = { size: 68 };
const stock: ChildItem[] = demoBabyItems(68).map((d, i) => ({ id: `i${i}`, childId: 'c', kind: d.kind, size: 68, warmth: 2, count: d.count, updatedAt: 1, ...(d.tog != null ? { tog: d.tog } : {}) }));
const kinds = (a: ReturnType<typeof babyAdvice>) => a.lines.map((l) => l.kinds[0]);

describe('Baby-Modus: Schlafen', () => {
  test('Tabelle nach Raumtemperatur', () => {
    expect(babyAdvice(child, stock, { situation: 'sleep', temp: 26 }).lines[0]).toMatchObject({ tog: 0.5, item: null, otherTog: 1 });
    expect(kinds(babyAdvice(child, stock, { situation: 'sleep', temp: 24 }))).toEqual(['sleeping_bag', 'body_short']);
    const mild = babyAdvice(child, stock, { situation: 'sleep', temp: 20 });
    expect(mild.lines[0]).toMatchObject({ tog: 1 });
    expect(mild.lines[0].item?.tog).toBe(1);
    expect(mild.lines[1].item?.kind).toBe('sleepsuit');
    expect(mild.reason).toContain('20');
    const cool = babyAdvice(child, stock, { situation: 'sleep', temp: 17 });
    expect(cool.lines[0].item?.tog).toBe(2.5);
    expect(kinds(cool)).toEqual(['sleeping_bag', 'body_long', 'sleepsuit']);
    expect(babyAdvice(child, stock, { situation: 'sleep', temp: 13 }).lines[0]).toMatchObject({ tog: 3.5, item: null, otherTog: 2.5 });
  });
  test('18 bis 21 °C nur mit dem wärmeren Schlafsack: weniger darunter', () => {
    const only25 = stock.filter((i) => i.tog !== 1);
    const a = babyAdvice(child, only25, { situation: 'sleep', temp: 19 });
    expect(a.lines[0].item?.tog).toBe(2.5);
    expect(a.lines).toHaveLength(2);
    expect(a.lines[1].kinds).toEqual(['body_short', 'body_long']);
  });
  test('feste Regeln stehen immer dabei, nie eine Mütze oder Decke', () => {
    const a = babyAdvice(child, stock, { situation: 'sleep', temp: 18 });
    expect(a.notes.join(' ')).toMatch(/Schlafsack statt Decke/);
    expect(a.notes.join(' ')).toMatch(/keine Mütze/);
    expect(a.lines.some((l) => l.kinds.some((k) => k.startsWith('hat')))).toBe(false);
    expect(a.check).toMatch(/Schulterblättern/);
  });
  test('falsche Größe zählt nicht, Fehlendes wird nicht erfunden', () => {
    const a = babyAdvice({ size: 74 }, stock, { situation: 'sleep', temp: 20 });
    expect(a.lines.every((l) => l.item === null)).toBe(true);
  });
});

describe('Baby-Modus: draußen', () => {
  test('Schichten nach gefühlter Temperatur', () => {
    expect(kinds(babyAdvice(child, stock, { situation: 'outside', temp: 28 }))).toEqual(['body_short', 'sunhat']);
    expect(kinds(babyAdvice(child, stock, { situation: 'outside', temp: 12 }))).toEqual(['body_long', 'sweater', 'pants', 'jacket', 'hat_thin']);
    const cold = babyAdvice(child, stock, { situation: 'outside', temp: 2 });
    expect(kinds(cold)).toEqual(['body_long', 'sweater', 'pants', 'overall', 'hat_warm', 'socks', 'mittens']);
    expect(cold.notes.join(' ')).toMatch(/Fußsack/);
  });
  test('Trage: eine Schicht weniger; Autositz: keine dicke Jacke', () => {
    const carrier = babyAdvice(child, stock, { situation: 'outside', temp: 5, transport: 'carrier' });
    expect(kinds(carrier)).not.toContain('overall');
    expect(kinds(carrier)).toContain('hat_warm');
    const seat = babyAdvice(child, stock, { situation: 'outside', temp: 5, transport: 'carseat' });
    expect(kinds(seat)).not.toContain('overall');
    expect(seat.notes.join(' ')).toMatch(/Gurt/);
    expect(kinds(babyAdvice(child, stock, { situation: 'outside', temp: 18, transport: 'carseat' }))).toContain('jacket');
  });
  test('Hitze und strenge Kälte: Warnung, Sonne meiden', () => {
    const hot = babyAdvice(child, stock, { situation: 'outside', temp: 31 });
    expect(hot.warning).toMatch(/30/);
    expect(hot.notes.join(' ')).toMatch(/direkte Sonne/);
    expect(babyAdvice(child, stock, { situation: 'outside', temp: -12 }).warning).toMatch(/kurz/);
    expect(babyAdvice(child, stock, { situation: 'outside', temp: 12 }).warning).toBeUndefined();
  });
});

test('keine Empfehlung bei Frühgeborenen, Fieber oder Krankheit; nur im ersten Lebensjahr', () => {
  const a = babyAdvice(child, stock, { situation: 'sleep', temp: 20, special: true });
  expect(a.blocked).toBe(true);
  expect(a.lines).toHaveLength(0);
  expect(isBabyAge({ birth: '2026-06-01' }, '2026-12-19')).toBe(true);
  expect(isBabyAge({ birth: '2025-12-19' }, '2026-12-19')).toBe(false);
});

import { describe, expect, test } from '@jest/globals';

import {
  ageLabel,
  ageMonths,
  basicsFor,
  childPackList,
  childSeason,
  expectedSize,
  familyLimitProblem,
  gapsFor,
  growthCheck,
  isBaby,
  isValidBirth,
  mergeFamilyDocs,
  nextSize,
  sanitizeFamilyDoc,
  type ChildItem,
  type ChildProfile,
  type FamilyDoc,
} from '../children';

const child = (over: Partial<ChildProfile> = {}): ChildProfile => ({ id: 'c1', name: 'Mia', birth: '2026-06-01', size: 68, updatedAt: 10, ...over });
const item = (id: string, over: Partial<ChildItem> = {}): ChildItem => ({ id, childId: 'c1', kind: 'body_long', size: 68, warmth: 2, count: 1, updatedAt: 10, ...over });

describe('Alter und Größe', () => {
  test('Monate zählen erst nach dem Tag des Geburtstags', () => {
    expect(ageMonths('2026-06-15', '2026-12-14')).toBe(5);
    expect(ageMonths('2026-06-15', '2026-12-15')).toBe(6);
    expect(ageMonths('2027-01-01', '2026-12-19')).toBe(0);
  });
  test('Alter in Worten', () => {
    expect(ageLabel('2026-12-16', '2026-12-19')).toBe('3 Tage');
    expect(ageLabel('2026-12-01', '2026-12-19')).toBe('2 Wochen');
    expect(ageLabel('2026-05-19', '2026-12-19')).toBe('7 Monate');
    expect(ageLabel('2023-11-19', '2026-12-19')).toBe('3 Jahre');
  });
  test('Baby nur im ersten Jahr', () => {
    expect(isBaby('2026-01-01', '2026-12-19')).toBe(true);
    expect(isBaby('2025-12-19', '2026-12-19')).toBe(false);
  });
  test('übliche Größe und nächste Größe', () => {
    expect(expectedSize(0)).toBe(50);
    expect(expectedSize(5)).toBe(68);
    expect(expectedSize(30)).toBe(98);
    expect(expectedSize(400)).toBe(176);
    expect(nextSize(68)).toBe(74);
    expect(nextSize(176)).toBeNull();
  });
  test('Geburtstag: echtes Datum, nicht in der Zukunft, höchstens 16 Jahre', () => {
    expect(isValidBirth('2026-06-01', '2026-12-19')).toBe(true);
    expect(isValidBirth('2026-02-30', '2026-12-19')).toBe(false);
    expect(isValidBirth('2027-01-01', '2026-12-19')).toBe(false);
    expect(isValidBirth('2005-01-01', '2026-12-19')).toBe(false);
    expect(isValidBirth('1.6.2026', '2026-12-19')).toBe(false);
  });
});

describe('Mitwachsen', () => {
  test('Jahreszeit', () => {
    expect(childSeason('2026-12-19')).toBe('cold');
    expect(childSeason('2026-07-01')).toBe('warm');
  });
  test('Lücken zählen nur die passende Größe, mehrere Arten zusammen', () => {
    const stock = [item('a', { count: 4 }), item('b', { size: 62, count: 9 }), item('c', { kind: 'romper', count: 3 }), item('d', { kind: 'pants', count: 2 })];
    const gaps = gapsFor(stock, 68, 'cold');
    expect(gaps.find((g) => g.kinds.includes('body_long'))).toMatchObject({ have: 4, want: 6 });
    expect(gaps.find((g) => g.kinds.includes('romper'))).toBeUndefined();
    expect(basicsFor(68, 'cold').some((n) => n.kinds.includes('overall'))).toBe(true);
    expect(basicsFor(68, 'warm').some((n) => n.kinds.includes('sunhat'))).toBe(true);
    expect(basicsFor(104, 'cold').some((n) => n.kinds.includes('boots'))).toBe(true);
  });
  test('zu klein Gewordenes, nächste Größe in Sicht, Größe laut Alter', () => {
    // 6 Monate + 18 Tage alt, trägt 68 (üblich bis 6 Monate): 74 wäre üblich und steht an.
    const check = growthCheck(child(), [item('a', { size: 62, count: 3 }), item('b'), item('n', { size: 74, count: 2 })], '2026-12-19');
    expect(check.suggestSize).toBe(74);
    expect(check.outgrown.map((i) => i.id)).toEqual(['a']);
    expect(check.upcoming?.size).toBe(74);
    expect(check.upcoming?.have).toBe(2);
    expect(check.upcoming?.gaps.length).toBeGreaterThan(0);
    // Mit 3 Monaten in 68: noch nichts in Sicht.
    const early = growthCheck(child({ birth: '2026-09-10' }), [], '2026-12-19');
    expect(early.suggestSize).toBeNull();
    expect(early.upcoming).toBeNull();
  });
});

describe('Familien-Koffer', () => {
  test('Baby im Winter: Bodys doppelt, Schlafsack, Schneeanzug; Bestand angerechnet', () => {
    const rows = childPackList(child(), [item('a', { count: 4 })], { days: 4, minTemp: -2, maxTemp: 4, rain: false }, '2026-12-19');
    const bodys = rows.find((r) => r.kinds.includes('body_long'))!;
    expect(bodys.need).toBe(8);
    expect(bodys.have).toBe(4);
    expect(rows.some((r) => r.kinds.includes('sleeping_bag'))).toBe(true);
    expect(rows.find((r) => r.kinds.includes('overall'))?.need).toBe(1);
    expect(rows.some((r) => r.kinds.includes('sunhat'))).toBe(false);
  });
  test('Kind im Sommer: Sonnenhut, Badesachen, Regensachen nur bei Regen; lange Reise wird nicht endlos', () => {
    const kid = child({ birth: '2022-05-01', size: 110 });
    const rows = childPackList(kid, [], { days: 14, minTemp: 18, maxTemp: 29, rain: true }, '2026-07-01');
    expect(rows.find((r) => r.kinds[0] === 'shirt')?.need).toBe(8);
    expect(rows.some((r) => r.kinds.includes('sunhat'))).toBe(true);
    expect(rows.some((r) => r.kinds.includes('swimwear'))).toBe(true);
    expect(rows.some((r) => r.kinds.includes('rainwear'))).toBe(true);
    expect(rows.some((r) => r.kinds.includes('winter_jacket'))).toBe(false);
    expect(childPackList(kid, [], { days: 3, minTemp: 18, maxTemp: 22, rain: false }, '2026-07-01').some((r) => r.kinds.includes('rainwear'))).toBe(false);
  });
});

describe('Abgleich und Prüfung', () => {
  test('je Eintrag gewinnt der neuere, Gelöschtes bleibt gelöscht', () => {
    const a: FamilyDoc = { v: 1, children: [child({ name: 'Mia', updatedAt: 10 })], items: [item('i1', { count: 2, updatedAt: 20 }), item('i2', { updatedAt: 5 })] };
    const b: FamilyDoc = { v: 1, children: [child({ name: 'Mia Sophie', updatedAt: 30 })], items: [item('i1', { count: 5, updatedAt: 15 }), item('i2', { updatedAt: 5, deletedAt: 5 }), item('i3', { updatedAt: 1 })] };
    const m = mergeFamilyDocs(a, b);
    expect(m.children[0].name).toBe('Mia Sophie');
    expect(m.items.find((i) => i.id === 'i1')?.count).toBe(2);
    expect(m.items.find((i) => i.id === 'i2')?.deletedAt).toBe(5);
    expect(m.items).toHaveLength(3);
    expect(mergeFamilyDocs(b, a)).toEqual({ ...m, items: expect.arrayContaining(m.items) });
  });
  test('Prüfung: Unbekanntes fällt weg, Werte werden begrenzt', () => {
    const doc = sanitizeFamilyDoc({
      v: 1,
      children: [child({ name: '  <b>Mia</b>\n' }), { id: 'x', name: 'Ohne Datum' }, child()],
      items: [item('i1', { count: 99 }), { ...item('i2'), kind: 'tuxedo' }, item('i3', { childId: 'weg' }), { ...item('i4'), size: 69 }, { ...item('i5'), warmth: 9 as never, tog: 2.5 }],
    });
    expect(doc?.children).toHaveLength(1);
    expect(doc?.children[0].name).toBe('b Mia /b');
    expect(doc?.items.map((i) => i.id)).toEqual(['i1', 'i5']);
    expect(doc?.items[0].count).toBe(30);
    expect(doc?.items[1].warmth).toBe(2);
    expect(doc?.items[1].tog).toBeUndefined();
    expect(sanitizeFamilyDoc({ v: 2, children: [], items: [] })).toBeNull();
    expect(sanitizeFamilyDoc('x')).toBeNull();
  });
  test('Grenzen: Kinder je Stufe, 150 Teile je Kind ohne Aussortiertes', () => {
    const two: FamilyDoc = { v: 1, children: [child(), child({ id: 'c2', name: 'Tom' }), child({ id: 'c3', name: '', deletedAt: 5 })], items: [] };
    expect(familyLimitProblem(two, 1)).toBe('children');
    expect(familyLimitProblem(two, 2)).toBeNull();
    const many = Array.from({ length: 6 }, (_, i) => item(`f${i}`, { count: 30 }));
    expect(familyLimitProblem({ v: 1, children: [child()], items: many }, 1)).toBe('items');
    many[0] = { ...many[0], archivedAt: 5 };
    expect(familyLimitProblem({ v: 1, children: [child()], items: many }, 1)).toBeNull();
  });
});

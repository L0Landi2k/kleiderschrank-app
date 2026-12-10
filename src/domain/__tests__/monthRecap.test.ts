import { describe, expect, it } from '@jest/globals';

import { recapShareText, thinLine } from '@/components/recap/recapText';

import { monthRange, monthRecap, recapMonths, recapOffer, recapTier, shiftMonth } from '../monthRecap';
import type { Garment, WearEntry } from '../types';

/** Zeitpunkt (lokal) eines ISO-Datums – wie `createdAt` in der App. */
const at = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};

function garment(id: string, patch: Partial<Garment> = {}): Garment {
  return {
    id,
    createdAt: at('2026-01-01'),
    imageUri: '',
    aspect: 0.75,
    category: 'tops',
    subcategory: 'Pullover',
    name: `Teil ${id}`,
    colors: [{ name: 'navy', hex: '#1F2A44', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: [],
    occasions: [],
    formality: 2,
    styleTags: [],
    favorite: false,
    wearCount: 0,
    ...patch,
  };
}

let n = 0;
const wear = (date: string, ...garmentIds: string[]): WearEntry => ({ id: `w${n++}`, date, garmentIds });
const days = (month: string, count: number, ...ids: string[]) =>
  Array.from({ length: count }, (_, i) => wear(`${month}-${String(i + 1).padStart(2, '0')}`, ...ids));

describe('Monatsrechnung', () => {
  it('verschiebt Monate über Jahresgrenzen', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2025-12', 1)).toBe('2026-01');
    expect(shiftMonth('2026-11', 14)).toBe('2028-01');
  });

  it('kennt Monatsenden inkl. Schaltjahr', () => {
    expect(monthRange('2026-02')).toEqual({ first: '2026-02-01', last: '2026-02-28' });
    expect(monthRange('2028-02').last).toBe('2028-02-29');
    expect(monthRange('2026-12').last).toBe('2026-12-31');
  });
});

describe('monthRecap – Stufen', () => {
  const g = [garment('a')];
  it.each([
    [0, 'empty'],
    [1, 'thin'],
    [3, 'thin'],
    [4, 'full'],
  ])('%i Tage → %s', (count, tier) => {
    expect(monthRecap(g, days('2026-11', count, 'a'), '2026-11', '2026-12-03').tier).toBe(tier);
    expect(recapTier(days('2026-11', count, 'a'), '2026-11', '2026-12-03')).toBe(tier);
  });

  it('ignoriert Einträge nach heute und markiert den laufenden Monat', () => {
    const log = [...days('2026-12', 3, 'a'), wear('2026-12-20', 'a')];
    const r = monthRecap(g, log, '2026-12', '2026-12-03');
    expect(r.running).toBe(true);
    expect(r.outfits).toBe(3);
    expect(r.tier).toBe('thin');
  });

  it('zählt mehrere Einträge am selben Tag als Outfits, aber einen Tag', () => {
    const r = monthRecap(g, [wear('2026-11-02', 'a'), wear('2026-11-02', 'a')], '2026-11', '2026-12-03');
    expect(r.outfits).toBe(2);
    expect(r.daysLogged).toBe(1);
  });
});

describe('monthRecap – Inhalte', () => {
  it('sortiert Lieblingsteile nach Einsätzen, Gleichstand nach Kennung, Gelöschtes fällt weg', () => {
    const g = [garment('c'), garment('b'), garment('a')];
    const log = [wear('2026-11-01', 'a', 'b', 'gone'), wear('2026-11-02', 'c', 'gone'), wear('2026-11-03', 'b', 'c', 'gone')];
    const r = monthRecap(g, log, '2026-11', '2026-12-03');
    expect(r.topPieces).toEqual([
      { id: 'b', wears: 2 },
      { id: 'c', wears: 2 },
      { id: 'a', wears: 1 },
    ]);
    expect(r.outfits).toBe(3);
    expect(r.piecesWorn).toBe(3);
  });

  it('begrenzt Lieblingsteile auf fünf, die Kurzfassung zeigt alle getragenen', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const r = monthRecap(ids.map((id) => garment(id)), days('2026-11', 4, ...ids), '2026-11', '2026-12-03');
    expect(r.topPieces).toHaveLength(5);
    expect(monthRecap(ids.map((id) => garment(id)), days('2026-11', 2, ...ids), '2026-11', '2026-12-03').topPieces).toHaveLength(7);
  });

  it('Ausblick der Kurzfassung passt zum Monat', () => {
    expect(thinLine({ month: '2026-11', running: false }, '2026-12-03')).toContain('Im Dezember');
    expect(thinLine({ month: '2025-11', running: false }, '2026-12-03')).not.toContain('Dezember');
    expect(thinLine({ month: '2026-12', running: true }, '2026-12-03')).toContain('Monatsende');
  });

  it('gewichtet die Lieblingsfarbe nach Einsätzen', () => {
    const g = [garment('n'), garment('k', { colors: [{ name: 'camel', hex: '#B98B56', share: 1 }] })];
    const r = monthRecap(g, [...days('2026-11', 3, 'k'), wear('2026-11-10', 'n')], '2026-11', '2026-12-03');
    expect(r.topColor?.label).toBe('Camel');
    expect(r.topColor?.share).toBeCloseTo(0.75);
  });

  it('rechnet die längste Serie im Monat', () => {
    const log = ['01', '02', '03', '10', '11'].map((d) => wear(`2026-11-${d}`, 'a'));
    expect(monthRecap([garment('a')], log, '2026-11', '2026-12-03').longestRun).toBe(3);
  });

  it('Nutzung: zählt nur, was im Monat im Schrank war, und erst ab fünf Teilen', () => {
    const g = [
      ...['a', 'b', 'c', 'd'].map((id) => garment(id)),
      garment('later', { createdAt: at('2026-12-02') }),
      garment('gone', { archivedAt: at('2026-10-15') }),
      garment('mid', { archivedAt: at('2026-11-20') }),
    ];
    const r = monthRecap(g, days('2026-11', 4, 'a', 'b'), '2026-11', '2026-12-03');
    expect(r.usage).toEqual({ worn: 2, total: 5, share: 0.4 });
    expect(monthRecap(g.slice(0, 4), days('2026-11', 4, 'a'), '2026-11', '2026-12-03').usage).toBeUndefined();
  });

  it('Nutzung: Getragenes zählt zum Schrank, auch wenn es erst später erfasst wurde', () => {
    const g = [...['a', 'b', 'c', 'd', 'e'].map((id) => garment(id)), garment('late', { createdAt: at('2026-12-02') })];
    const r = monthRecap(g, days('2026-11', 4, 'a', 'late'), '2026-11', '2026-12-03');
    expect(r.piecesWorn).toBe(2);
    expect(r.usage).toEqual({ worn: 2, total: 6, share: 2 / 6 });
  });

  it('bester Kauf braucht Preis und drei Einsätze', () => {
    const g = [
      garment('cheap', { price: 20, wearCount: 2 }),
      garment('coat', { price: 200, wearCount: 20 }),
      garment('shirt', { price: 40, wearCount: 8 }),
      garment('free', { wearCount: 30 }),
    ];
    const r = monthRecap(g, days('2026-11', 4, 'cheap', 'coat', 'shirt', 'free'), '2026-11', '2026-12-03');
    expect(r.bestValue).toEqual({ id: 'shirt', costPerWear: 5 });
    expect(monthRecap([garment('free', { wearCount: 9 })], days('2026-11', 4, 'free'), '2026-11', '2026-12-03').bestValue).toBeUndefined();
  });

  it('Lieblinge mit Pause: Saison, Ausschlüsse, höchstens drei', () => {
    const old = { lastWornAt: '2026-09-01', wearCount: 5 };
    const g = [
      garment('worn'),
      garment('p1', { ...old, wearCount: 9 }),
      garment('p2', { ...old, wearCount: 7 }),
      garment('p3', { ...old, wearCount: 6 }),
      garment('p4', { ...old }),
      garment('fav', { lastWornAt: '2026-08-01', favorite: true, wearCount: 1 }),
      garment('summer', { ...old, wearCount: 50, seasons: ['summer'] }),
      garment('archived', { ...old, wearCount: 50, archivedAt: at('2026-10-01') }),
      garment('rare', { lastWornAt: '2026-08-01', wearCount: 2 }),
      garment('never', { wearCount: 0 }),
      garment('inMonth', { ...old, lastWornAt: '2026-11-04', wearCount: 40 }),
    ];
    const r = monthRecap(g, [...days('2026-11', 4, 'worn'), wear('2026-11-05', 'inMonth')], '2026-11', '2026-12-03');
    expect(r.forgotten).toEqual(['p1', 'p2', 'p3']);
  });

  it('neue Teile: im Monat angelegt, ohne Demo', () => {
    const g = [
      garment('new', { createdAt: at('2026-11-12') }),
      garment('demo', { createdAt: at('2026-11-12'), demo: true }),
      garment('oct', { createdAt: at('2026-10-31') }),
    ];
    expect(monthRecap(g, days('2026-11', 1, 'new'), '2026-11', '2026-12-03').newPieces).toEqual(['new']);
  });

  it('Schrankwert nur für den laufenden und den gerade beendeten Monat', () => {
    const g = [garment('a', { price: 100 })];
    expect(monthRecap(g, days('2026-11', 4, 'a'), '2026-11', '2026-12-03').value).toBeDefined();
    expect(monthRecap(g, days('2026-12', 2, 'a'), '2026-12', '2026-12-03').value).toBeDefined();
    expect(monthRecap(g, days('2026-10', 4, 'a'), '2026-10', '2026-12-03').value).toBeUndefined();
  });

  it('Vormonat nur, wenn dieser Monat mehr Tage hat', () => {
    const g = [garment('a')];
    const up = monthRecap(g, [...days('2026-10', 2, 'a'), ...days('2026-11', 5, 'a')], '2026-11', '2026-12-03');
    expect(up.previous).toEqual({ outfits: 2, daysLogged: 2 });
    expect(monthRecap(g, [...days('2026-10', 6, 'a'), ...days('2026-11', 5, 'a')], '2026-11', '2026-12-03').previous).toBeUndefined();
    expect(monthRecap(g, days('2026-11', 5, 'a'), '2026-11', '2026-12-03').previous).toBeUndefined();
    // Januar vergleicht mit dem Dezember des Vorjahres.
    expect(monthRecap(g, [...days('2025-12', 1, 'a'), ...days('2026-01', 4, 'a')], '2026-01', '2026-12-03').previous?.daysLogged).toBe(1);
  });
});

describe('recapOffer', () => {
  const log = days('2026-11', 2, 'a');
  it('bietet den Vormonat bis zum 7. an', () => {
    expect(recapOffer(log, '2026-12-07', undefined)).toBe('2026-11');
    expect(recapOffer(log, '2026-12-08', undefined)).toBeUndefined();
  });
  it('nicht, wenn gesehen oder leer', () => {
    expect(recapOffer(log, '2026-12-02', '2026-11')).toBeUndefined();
    expect(recapOffer(log, '2026-12-02', '2026-10')).toBe('2026-11');
    expect(recapOffer(days('2026-10', 3, 'a'), '2026-12-02', undefined)).toBeUndefined();
  });
  it('über den Jahreswechsel', () => {
    expect(recapOffer(days('2026-12', 1, 'a'), '2027-01-01', undefined)).toBe('2026-12');
  });
  it('listet Monate mit Einträgen', () => {
    expect(recapMonths([...days('2026-10', 1, 'a'), ...log, wear('2027-01-01', 'a')], '2026-12-03')).toEqual(['2026-11', '2026-10']);
  });
});

describe('recapShareText', () => {
  it('fasst zusammen, ohne Geld', () => {
    const g = [garment('coat', { name: 'Wollmantel Camel', price: 300, wearCount: 30 }), garment('b', { price: 50, wearCount: 9 })];
    const r = monthRecap(g, [...days('2026-11', 5, 'coat', 'b'), wear('2026-11-20', 'coat')], '2026-11', '2026-12-03');
    const text = recapShareText(r, new Map(g.map((x) => [x.id, x])), '2026-12-03');
    expect(text).toBe('Mein November im Schrank: 6 Outfits, 2 verschiedene Teile, Lieblingsfarbe Navy, 5 Tage in Folge. Meistgetragen: Wollmantel Camel.');
    expect(text).not.toContain('€');
  });
  it('nennt das Jahr bei älteren Monaten und „bisher“ im laufenden', () => {
    const g = [garment('a')];
    const old = monthRecap(g, days('2025-11', 1, 'a'), '2025-11', '2026-12-03');
    expect(recapShareText(old, new Map(), '2026-12-03')).toBe('Mein November 2025 im Schrank: 1 Outfit, 1 Teil.');
    const now = monthRecap(g, days('2026-12', 2, 'a'), '2026-12', '2026-12-03');
    expect(recapShareText(now, new Map(), '2026-12-03')).toMatch(/^Mein Dezember bisher: 2 Outfits/);
  });
});

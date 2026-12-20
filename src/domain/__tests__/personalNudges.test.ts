import { describe, expect, it } from '@jest/globals';

import type { ChildItem, ChildProfile, FamilyDoc } from '../children';
import { calendarNudge, lookSentence, variant, weatherNudge } from '../nudges';
import { anniversaryNudge, childNudges, newPieceNudge, rediscoverNudge, rediscoverPick, seasonNudge, weekStartNudge } from '../personalNudges';
import type { Garment } from '../types';

// Dienstag, 5. Januar 2027, 9 Uhr Ortszeit
const NOW = new Date(2027, 0, 5, 9, 0);
const DAY = 86_400_000;

const g = (id: string, over: Partial<Garment> = {}): Garment =>
  ({
    id,
    name: `Teil ${id}`,
    category: 'tops',
    subcategory: '',
    colors: [{ name: 'white', hex: '#fff', share: 1 }],
    pattern: 'solid',
    styleTags: [],
    formality: 2,
    occasions: ['casual'],
    seasons: [],
    favorite: false,
    wearCount: 0,
    createdAt: NOW.getTime() - 400 * DAY,
    ...over,
  }) as Garment;

describe('Textvarianten', () => {
  it('fest je Kennung, verschieden über Kennungen', () => {
    expect(variant('a', [1, 2, 3])).toBe(variant('a', [1, 2, 3]));
    const seen = new Set(['x1', 'x2', 'x3', 'x4', 'x5', 'x6'].map((id) => variant(id, ['A', 'B', 'C'])));
    expect(seen.size).toBeGreaterThan(1);
  });

  it('Look-Satz nennt die Teile', () => {
    expect(lookSentence('id', undefined)).toBeNull();
    expect(lookSentence('id', ['Beige Chino', 'Weißes Hemd'])).toMatch(/Beige Chino.*Weißes Hemd/);
  });
});

describe('Wetter und Termin persönlich', () => {
  const today = { date: '2027-01-05', tempMax: 12, tempMin: 4, rainProbability: 10, code: 1 };
  it('Wetter mit Ort und Look', () => {
    const n = weatherNudge(today, { ...today, date: '2027-01-06', rainProbability: 90, code: 63 }, NOW, { city: 'Haag', look: ['Gelbe Regenjacke', 'Blaue Jeans'] })!;
    expect(n.title).toContain('Haag');
    expect(n.body).toContain('Gelbe Regenjacke');
  });

  it('Termin mit Lieblingsteil, das lange hing', () => {
    const n = calendarNudge({ keyword: 'Date', start: null }, '2027-01-06', NOW, { rediscover: { name: 'Grüne Bluse', weeks: 8 } })!;
    expect(n.body).toContain('Grüne Bluse');
    expect(n.body).toContain('8');
  });
});

describe('Lieblingsteile', () => {
  const list = [
    g('fav', { favorite: true, wearCount: 4, lastWornAt: '2026-10-01', occasions: ['date'] }),
    g('often', { wearCount: 12, lastWornAt: '2026-11-01' }),
    g('fresh', { wearCount: 20, lastWornAt: '2027-01-02' }),
    g('summer', { wearCount: 20, lastWornAt: '2026-08-01', seasons: ['summer'] }),
    g('stored', { wearCount: 30, lastWornAt: '2026-08-01', storedAt: '2026-10-01' }),
  ];
  it('meistgetragenes, passend zur Jahreszeit und zum Anlass', () => {
    expect(rediscoverPick(list, '2027-01-05')?.garment.id).toBe('often');
    expect(rediscoverPick(list, '2027-01-05', 'date')?.garment.id).toBe('fav');
    expect(rediscoverPick(list, '2027-01-05', 'business')).toBeNull();
  });

  it('Freitagnachmittag, mit Outfit-Ziel', () => {
    const n = rediscoverNudge(list, NOW)!;
    expect(n.at.getDay()).toBe(5);
    expect(n.target).toEqual({ to: 'today', param: 'often' });
  });

  it('neues Teil am Abend danach, nur wenn es zu genug passt', () => {
    const wardrobe = [
      g('new', { createdAt: NOW.getTime() - 3600_000 }),
      ...['a', 'b', 'c'].map((id) => g(id, { category: 'bottoms', colors: [{ name: 'navy', hex: '#000080', share: 1 }] as never })),
    ];
    const n = newPieceNudge(wardrobe, NOW)!;
    expect(n.body).toContain('3');
    expect(n.at.getDate()).toBe(6);
    expect(newPieceNudge(wardrobe.slice(0, 2), NOW)).toBeNull();
  });

  it('Jahrestag nur für oft Getragenes', () => {
    const created = new Date(2026, 0, 10, 12).getTime();
    expect(anniversaryNudge([g('x', { createdAt: created, wearCount: 1 })], NOW)).toBeNull();
    const n = anniversaryNudge([g('x', { createdAt: created, wearCount: 12, price: 60 })], NOW)!;
    expect(n.at.getDate()).toBe(10);
    expect(n.body).toContain('12');
  });
});

describe('Saison und Woche', () => {
  it('Saisonwechsel einmal je Jahreszeit', () => {
    const list = ['a', 'b', 'c', 'd'].map((id) => g(id, { seasons: ['summer'] }));
    // 5. Januar: Winter läuft (seit 1.12.), noch nicht beantwortet → morgen.
    const n = seasonNudge(list, NOW, undefined)!;
    expect(n.id).toBe('season-2026-winter');
    expect(n.target.to).toBe('wardrobe');
    expect(seasonNudge(list, NOW, '2026-winter')).toBeNull();
  });

  it('Wochenstart nur ohne Plan', () => {
    const n = weekStartNudge(NOW, [], { events: 2 })!;
    expect(n.at.getDay()).toBe(0);
    expect(n.body).toContain('2');
    expect(weekStartNudge(NOW, ['2027-01-12'])).toBeNull();
  });
});

describe('Kinder', () => {
  const child = (over: Partial<ChildProfile> = {}): ChildProfile => ({ id: 'c1', name: 'Mia', birth: '2023-03-01', size: 98, updatedAt: 1, ...over });
  const item = (id: string, over: Partial<ChildItem> = {}): ChildItem => ({ id, childId: 'c1', kind: 'longsleeve', size: 98, warmth: 2, count: 1, updatedAt: 1, ...over });
  const doc = (children: ChildProfile[], items: ChildItem[]): FamilyDoc => ({ v: 1, children, items });

  it('fehlende Winterjacke vor der Kälte, mit Namen', () => {
    const list = childNudges(doc([child()], [item('a')]), NOW, { tomorrowFelt: 1 });
    const cold = list.find((n) => n.id.startsWith('child-cold'))!;
    expect(cold.title).toContain('Mia');
    expect(cold.body).toContain('98');
    expect(cold.target).toEqual({ to: 'child', param: 'c1' });
    expect(childNudges(doc([child()], [item('a'), item('j', { kind: 'winter_jacket' }), item('h', { kind: 'hat_warm' }), item('b', { kind: 'boots' }), item('m', { kind: 'mittens' })]), NOW, { tomorrowFelt: 1 }).some((n) => n.id.startsWith('child-cold'))).toBe(false);
  });

  it('Aussortieren ab fünf zu kleinen Teilen', () => {
    const small = item('s', { size: 92, count: 6 });
    expect(childNudges(doc([child()], [small]), NOW).some((n) => n.id.startsWith('child-out'))).toBe(true);
    expect(childNudges(doc([child()], [{ ...small, count: 2 }]), NOW).some((n) => n.id.startsWith('child-out'))).toBe(false);
  });

  it('Baby nur mit Schalter und bei Kälte', () => {
    const baby = child({ birth: '2026-09-01', size: 68 });
    expect(childNudges(doc([baby], []), NOW, { tomorrowFelt: -2 }).some((n) => n.id.startsWith('baby-'))).toBe(false);
    expect(childNudges(doc([baby], []), NOW, { tomorrowFelt: -2, baby: true }).some((n) => n.id.startsWith('baby-'))).toBe(true);
    expect(childNudges(doc([baby], []), NOW, { tomorrowFelt: 10, baby: true }).some((n) => n.id.startsWith('baby-'))).toBe(false);
  });
});

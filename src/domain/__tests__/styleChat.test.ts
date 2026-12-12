import { describe, expect, it } from '@jest/globals';

import {
  CHAT_HISTORY_MESSAGES,
  chatContext,
  chatDigest,
  styleProfileLines,
  conversationTitle,
  historyForApi,
  planDayLabel,
  remainingIds,
  sanitizeAnswer,
  starterQuestions,
  type ChatMessage,
  type RawAnswer,
} from '../styleChat';
import { EMPTY_PREFS, type Garment, type StylePrefs, type WearEntry } from '../types';

function g(id: string, over: Partial<Garment>): Garment {
  return {
    id,
    createdAt: new Date(2026, 0, 1).getTime(),
    imageUri: '',
    aspect: 1,
    category: 'tops',
    subcategory: 'Bluse',
    name: 'Bluse',
    colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: ['autumn'],
    occasions: ['business'],
    formality: 3,
    styleTags: ['klassisch'],
    favorite: false,
    wearCount: 0,
    ...over,
  };
}

const wardrobe = [
  g('g_top000001', { name: 'Weiße Bluse' }),
  g('g_top000002', { name: 'Graue Strickjacke' }),
  g('g_bot000001', { category: 'bottoms', name: 'Schwarze Stoffhose' }),
  g('g_bot000002', { category: 'bottoms', name: 'Bleistiftrock' }),
  g('g_dre000001', { category: 'dresses', name: 'Etuikleid' }),
  g('g_sho000001', { category: 'shoes', name: 'Pumps' }),
  g('g_out000001', {
    category: 'outerwear',
    name: 'Camel Mantel',
    lastWornAt: '2026-08-01',
  }),
  g('g_old000001', { name: 'Aussortiertes Shirt', archivedAt: 1 }),
];

const raw = (over: Partial<RawAnswer>): RawAnswer => ({
  reply: 'Gern!',
  piece_ids: [],
  outfits: [],
  gaps: [],
  follow_ups: [],
  ...over,
});

describe('sanitizeAnswer', () => {
  it('lässt erfundene, aussortierte und doppelte Teile still fallen', () => {
    const a = sanitizeAnswer(
      raw({
        piece_ids: ['g_top000001', 'g_erfunden01', 'g_old000001', 'g_top000001', 'g_sho000001'],
      }),
      wardrobe,
    );
    expect(a.pieces).toEqual(['g_top000001', 'g_sho000001']);
  });

  it('ein Teil je Kategorie; Kleid und Hose/Rock schließen sich aus; Outfits unter zwei Teilen fallen weg', () => {
    const a = sanitizeAnswer(
      raw({
        outfits: [
          {
            title: 'Büro',
            garment_ids: ['g_top000001', 'g_top000002', 'g_bot000001', 'g_bot000002', 'g_sho000001'],
            why: 'klar',
          },
          {
            title: 'Kleid',
            garment_ids: ['g_dre000001', 'g_bot000001', 'g_sho000001'],
            why: 'elegant',
          },
          {
            title: 'Allein',
            garment_ids: ['g_sho000001', 'g_erfunden01'],
            why: 'x',
          },
        ],
      }),
      wardrobe,
    );
    expect(a.outfits.map((o) => o.garmentIds)).toEqual([
      ['g_top000001', 'g_bot000001', 'g_sho000001'],
      ['g_dre000001', 'g_sho000001'],
    ]);
  });

  it('höchstens zwei Outfits, drei Lücken, drei Folgefragen; gleiche Outfits nur einmal', () => {
    const outfit = {
      title: 'A',
      garment_ids: ['g_top000001', 'g_bot000001'],
      why: '',
    };
    const a = sanitizeAnswer(
      raw({
        outfits: [
          outfit,
          { ...outfit, garment_ids: ['g_bot000001', 'g_top000001'] },
          { title: 'B', garment_ids: ['g_top000002', 'g_bot000002'], why: '' },
          { title: 'C', garment_ids: ['g_dre000001', 'g_sho000001'], why: '' },
        ],
        gaps: [1, 2, 3, 4].map((i) => ({ item: `Teil ${i}`, why: 'fehlt' })),
        follow_ups: ['a', 'b', 'c', 'd', 'a'],
      }),
      wardrobe,
    );
    expect(a.outfits.map((o) => o.title)).toEqual(['A', 'B']);
    expect(a.gaps).toHaveLength(3);
    expect(a.followUps).toEqual(['a', 'b', 'c']);
  });

  it('keine IDs im sichtbaren Text', () => {
    const a = sanitizeAnswer(
      raw({
        reply: 'Nimm die Weiße Bluse (g_top000001) zu g_bot000001 und g_erfunden01.',
      }),
      wardrobe,
    );
    expect(a.reply).toBe('Nimm die Weiße Bluse zu Schwarze Stoffhose und.');
    expect(a.reply).not.toMatch(/g_/);
  });
});

describe('chatDigest', () => {
  const log: WearEntry[] = [
    {
      id: 'w1',
      date: '2026-12-01',
      garmentIds: ['g_top000001', 'g_bot000001'],
    },
    { id: 'w2', date: '2026-12-05', garmentIds: ['g_top000001'] },
  ];

  it('gleiche Teile in anderer Reihenfolge ergeben denselben Text', () => {
    const a = chatDigest(wardrobe, log, '2026-12-09');
    const b = chatDigest([...wardrobe].reverse(), log, '2026-12-09');
    expect(a).toBe(b);
    expect(a).toContain('Lieblingsteile: Weiße Bluse (g_top000001).');
    expect(a).toMatch(/Lange nicht getragen: .*Camel Mantel \(g_out000001\)/);
    expect(a).not.toContain('g_old000001');
  });

  it('bleibt bei großen Schränken begrenzt', () => {
    const many = Array.from({ length: 300 }, (_, i) => g(`g_many${String(i).padStart(5, '0')}`, { name: `Teil ${i}` }));
    const lines = chatDigest(many, [], '2026-12-09').split('\n');
    expect(lines.filter((l) => l.startsWith('g_many')).length).toBe(200);
  });
});

describe('starterQuestions', () => {
  it('Jahreszeit und selten getragenes Teil, auch ohne Trage-Log', () => {
    const worn = wardrobe.map((x) => (x.id === 'g_top000001' ? x : { ...x, wearCount: 3 }));
    const q = starterQuestions(worn, [], '2026-12-09');
    expect(q).toHaveLength(4);
    expect(q[1]).toBe('Was fehlt mir für den Winter?');
    expect(q[2]).toBe('Womit kombiniere ich „Weiße Bluse“?');
    expect(starterQuestions(wardrobe, [], '2026-07-01')[1]).toBe('Was fehlt mir für den Sommer?');
    expect(starterQuestions([], [], '2026-07-01')[2]).toBe('Welche Teile passen am besten zusammen?');
  });
});

describe('historyForApi', () => {
  const answer = {
    reply: 'Antwort',
    pieces: ['g_top000001'],
    outfits: [],
    gaps: [],
    followUps: [],
  };
  const msgs: ChatMessage[] = Array.from({ length: 20 }, (_, i) =>
    i % 2 === 0 ? { id: `u${i}`, at: i, role: 'user', text: `Frage ${i}` } : { id: `a${i}`, at: i, role: 'assistant', ...answer },
  );

  it('höchstens die letzten 12, beginnt mit einer Frage, Antworten als JSON', () => {
    const h = historyForApi([...msgs, { id: 'u20', at: 20, role: 'user', text: 'Neu' }]);
    expect(h.length).toBeLessThanOrEqual(CHAT_HISTORY_MESSAGES);
    expect(h[0].role).toBe('user');
    expect(h[h.length - 1]).toEqual({ role: 'user', content: 'Neu' });
    expect(JSON.parse(h[1].content)).toEqual({
      reply: 'Antwort',
      piece_ids: ['g_top000001'],
      outfits: [],
      gaps: [],
      follow_ups: [],
    });
  });

  it('nicht gesendete Fragen fallen heraus, Rollen wechseln sich ab', () => {
    const h = historyForApi([
      { id: 'u1', at: 1, role: 'user', text: 'Kaputt', failed: true },
      { id: 'u2', at: 2, role: 'user', text: 'Erste' },
      { id: 'u3', at: 3, role: 'user', text: 'Zweite' },
    ]);
    expect(h).toEqual([{ role: 'user', content: 'Erste\n\nZweite' }]);
  });
});

describe('Kleinigkeiten', () => {
  it('Titel an der Wortgrenze gekürzt', () => {
    expect(conversationTitle('  Was ziehe ich morgen an?  ')).toBe('Was ziehe ich morgen an?');
    const t = conversationTitle('Ich bin zu einer Hochzeit im Mai eingeladen und weiß noch gar nicht, was ich anziehen soll');
    expect(t.endsWith('…')).toBe(true);
    expect(t.length).toBeLessThanOrEqual(49);
  });

  it('Lage: Datum, Wetter, Geplantes; Planen-Tage', () => {
    const c = chatContext({
      today: '2026-12-09',
      wardrobeType: 'women',
      city: 'Berlin',
      forecast: 'heute 6° / 2° · Regen',
      planned: [
        {
          id: 'p',
          date: '2026-12-10',
          garmentIds: ['g_top000001'],
          createdAt: 0,
        },
      ],
    });
    expect(c).toContain('Mittwoch, 9. Dezember 2026');
    expect(c).toContain('Winter');
    expect(c).toContain('Wetter in Berlin: heute 6° / 2° · Regen.');
    expect(c).toContain('Schon geplant: Morgen g_top000001.');
    expect(planDayLabel('2026-12-11', '2026-12-09')).toBe('Fr 11.');
  });

  it('gelöschte oder aussortierte Teile fehlen im Outfit', () => {
    expect(remainingIds(['g_top000001', 'g_old000001', 'weg'], wardrobe)).toEqual(['g_top000001']);
  });
});

describe('styleProfileLines', () => {
  it('ist leer ohne gelernte Signale', () => {
    expect(styleProfileLines(EMPTY_PREFS, wardrobe)).toEqual([]);
  });

  it('nennt deutliche Vorlieben und Abneigungen, keine schwachen', () => {
    const prefs: StylePrefs = {
      ...EMPTY_PREFS,
      garment: { g_top000001: 1.2, weg: 2 },
      colorPair: { 'beige|white': 1, 'black|red': -0.9, 'blue|white': 0.2 },
      styleTag: { klassisch: 1.5, sportlich: -1 },
      feedbackCount: 7,
    };
    const [line] = styleProfileLines(prefs, wardrobe);
    expect(line).toContain('7 Signale');
    expect(line).toContain('mag Stil: klassisch');
    expect(line).toContain('meidet Stil: sportlich');
    expect(line).toContain('mag Farbkombis: beige + white');
    expect(line).toContain('meidet Farbkombis: black + red');
    expect(line).not.toContain('blue');
    expect(line).toContain('oft gewählt: Weiße Bluse (g_top000001)');
    expect(line).not.toContain('weg');
  });

  it('landet im Chat-Digest', () => {
    const prefs: StylePrefs = { ...EMPTY_PREFS, styleTag: { klassisch: 1 }, feedbackCount: 2 };
    expect(chatDigest(wardrobe, [], '2026-12-09', prefs)).toContain('Gelerntes Stilprofil (2 Signale, dazu ggf. Stil-Quiz): mag Stil: klassisch.');
  });
});

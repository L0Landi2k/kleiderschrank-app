import { describe, expect, it } from '@jest/globals';

import { seedFromQuiz, styleOverview } from '../styleProfile';
import { EMPTY_PREFS, type Garment, type StylePrefs, type StyleQuizAnswers } from '../types';

const DAY = 86_400_000;

function g(id: string, over: Partial<Garment> = {}): Garment {
  return {
    id,
    createdAt: 0,
    imageUri: '',
    aspect: 1,
    category: 'tops',
    subcategory: 'Bluse',
    name: id,
    colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: [],
    occasions: ['casual'],
    formality: 3,
    styleTags: ['klassisch'],
    favorite: false,
    wearCount: 0,
    ...over,
  };
}

const quiz = (over: Partial<StyleQuizAnswers> = {}): StyleQuizAnswers => ({
  at: 0,
  likes: ['klassisch', 'minimalistisch'],
  dislikes: ['sportlich'],
  colors: ['beige', 'navy'],
  avoidColors: ['orange'],
  everyday: 'smart',
  ...over,
});

describe('seedFromQuiz', () => {
  it('setzt Startwerte für Stil-Wörter samt Synonymen, Farben und Alltag', () => {
    const p = seedFromQuiz(EMPTY_PREFS, quiz());
    expect(p.styleTag.klassisch).toBe(1.2);
    expect(p.styleTag.zeitlos).toBe(1.2);
    expect(p.styleTag.clean).toBe(1.2);
    expect(p.styleTag.athleisure).toBe(-1.2);
    expect(p.color).toEqual({ beige: 1, navy: 1, orange: -1.2 });
    expect(p.formalityBias.casual).toBe(0.5);
  });

  it('Wiederholen ersetzt die alten Startwerte statt sie zu verdoppeln, Gelerntes bleibt', () => {
    const first = quiz();
    let p = seedFromQuiz({ ...EMPTY_PREFS, styleTag: { klassisch: 0.5 } }, first);
    p = seedFromQuiz(p, quiz({ likes: ['boho'], dislikes: [], colors: ['olive'], avoidColors: [], everyday: 'mixed' }), first);
    expect(p.styleTag.klassisch).toBe(0.5);
    expect(p.styleTag.boho).toBe(1.2);
    expect(p.styleTag.sportlich).toBeUndefined();
    expect(p.color).toEqual({ olive: 1 });
    expect(p.formalityBias).toEqual({});
  });
});

describe('styleOverview', () => {
  const garments = [g('a', { wearCount: 5 }), g('b', { colors: [{ name: 'navy', hex: '#000080', share: 1 }], wearCount: 3 }), g('old', { archivedAt: 1 })];

  it('ist „neu“ ohne Signale und nimmt Lieblingsfarben dann aus dem Getragenen', () => {
    const o = styleOverview(EMPTY_PREFS, garments, 0);
    expect(o.stage).toBe('new');
    expect(o.words).toEqual([]);
    expect(o.colors).toEqual(['white', 'navy']);
  });

  it('fasst Synonyme zu einem Stil-Wort zusammen und zeigt nur aktive Teile', () => {
    const prefs: StylePrefs = {
      ...EMPTY_PREFS,
      styleTag: { klassisch: 1, zeitlos: 1.5, sportlich: -1, boho: 0.1 },
      garment: { a: 2, old: 3, b: 0.2 },
      formalityBias: { casual: 0.5 },
      tempWorn: { a: { n: 4, mean: 9.6 }, b: { n: 1, mean: 20 } },
      feedbackCount: 12,
    };
    const o = styleOverview(prefs, garments, 0);
    expect(o.stage).toBe('learning');
    expect(o.words).toEqual(['Klassisch']);
    expect(o.avoid).toEqual(['Sportlich']);
    expect(o.pieces).toEqual(['a']);
    expect(o.leanings).toEqual([{ occasion: 'casual', lean: 'smarter' }]);
    expect(o.weather).toEqual([{ garmentId: 'a', temp: 10 }]);
  });

  it('zeigt Veränderungen gegenüber einem Stand von vor mindestens drei Wochen', () => {
    const prefs: StylePrefs = {
      ...EMPTY_PREFS,
      styleTag: { minimalistisch: 1.5, sportlich: 0.1 },
      feedbackCount: 30,
      updatedAt: 40 * DAY,
      history: [{ at: 0, styleTag: { sportlich: 1.2 }, color: {} }],
    };
    const o = styleOverview(prefs, garments, 40 * DAY);
    expect(o.change?.up).toEqual(['Minimalistisch']);
    expect(o.change?.down).toEqual(['Sportlich']);
    expect(styleOverview({ ...prefs, history: [{ at: 30 * DAY, styleTag: {}, color: {} }] }, garments, 40 * DAY).change).toBeUndefined();
  });
});

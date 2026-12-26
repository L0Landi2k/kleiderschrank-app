import { describe, expect, it } from '@jest/globals';

import { QUIZ_LOOKS, quizRounds, readPicks, type QuizPick } from '../styleQuiz';
import { STYLE_WORDS } from '../styleWords';

const women = quizRounds('women');
const pick = (wanted: QuizPick[]) => women.map(({ pair }): QuizPick => pair.find((id) => wanted.includes(id)) ?? 'none');

describe('Stil-Quiz mit Bildpaaren', () => {
  it('kennt nur echte Stil-Wörter und deckt mit den Damen-Bildern alle ab', () => {
    const ids = STYLE_WORDS.map((w) => w.id);
    for (const look of Object.values(QUIZ_LOOKS)) for (const w of look.words) expect(ids).toContain(w);
    const shown = new Set(women.flatMap(({ pair }) => pair.map((id) => QUIZ_LOOKS[id].words[0])));
    expect(ids.filter((id) => !shown.has(id))).toEqual([]);
  });

  it('wechselt bei „Individuell“ zwischen beiden Bildsätzen', () => {
    expect(quizRounds('individual').map((r) => r.set)).toEqual(['women', 'men', 'women', 'men', 'women', 'men', 'women', 'men']);
    expect(quizRounds('men').every((r) => r.set === 'men')).toBe(true);
  });

  it('liest einen klassischen, schicken Stil ab', () => {
    const r = readPicks(women, pick(['klassisch', 'elegant', 'minimalistisch', 'warm', 'business', 'preppy', 'mono']));
    expect(r.likes[0]).toBe('klassisch');
    expect(r.likes).toHaveLength(3);
    expect(r.everyday).toBe('smart');
    expect(r.colors).toContain('camel');
    expect(r.dislikes).toEqual(['boho', 'edgy']);
  });

  it('„Beides nicht“ lehnt nichts ab, was sonst gewählt wurde', () => {
    const picks = pick(['streetwear', 'lässig']);
    const r = readPicks(women, picks);
    expect(r.everyday).toBe('casual');
    expect(r.likes.some((w) => r.dislikes.includes(w))).toBe(false);
  });

  it('bleibt ohne Antwort leer und neutral', () => {
    expect(readPicks(women, [])).toEqual({ likes: [], dislikes: [], colors: [], everyday: 'mixed' });
  });
});

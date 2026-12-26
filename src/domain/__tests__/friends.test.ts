import { describe, expect, it } from '@jest/globals';

import { swapCandidates } from '../askSwap';
import { cleanAnswer, cleanGroupName, FRIENDS, leftText, namesText, openForMe, publicOptions, tally, tipText, todayHint, validateAsk, waitingCount, type Ask } from '../friends';
import type { Garment } from '../types';
import { hasOffensiveWords } from '../wordFilter';

const slot = (img: number, part?: number) => ({ img, left: 10, top: 5, width: 50, height: 40, ...(part === undefined ? {} : { part }) });
const option = { title: 'Kleid', parts: [{ category: 'dresses' as const, garmentId: 'g1' }, { category: 'shoes' as const, garmentId: 'g2' }], slots: [slot(0, 0), slot(1, 1)] };
const input = { question: 'Zu schick?', view: 'collage', aspect: 0.8, options: [option], to: ['u_a'] };
const NOW = Date.parse('2026-12-26T12:00:00Z');
const DAY = 86_400_000;
const ask = (extra: Partial<Ask> = {}): Ask =>
  ({ id: 'a1', from: { userId: 'u_l', name: 'Lena' }, question: '?', view: 'collage', aspect: 0.8, images: '', options: [option], createdAt: NOW - 1000, expiresAt: NOW + 7 * DAY, mine: false, myAnswer: null, answers: [], groupIds: [], to: [], link: null, seen: false, unread: 0, worn: null, ...extra }) as Ask;

describe('Outfit-Frage', () => {
  it('nimmt eine gültige Frage an und gibt fremden Augen keine Teil-Kennungen', () => {
    const res = validateAsk(input, 2);
    expect(res.ok).toBe(true);
    expect(JSON.stringify(publicOptions([option]))).not.toContain('g1');
  });
  // Ob jemand gewählt ist, prüft der Server (Freunde, Gruppe oder Link).
  it('lehnt fehlende Bilder und zu viele Outfits ab', () => {
    expect(validateAsk(input, 1).ok).toBe(false);
    expect(validateAsk({ ...input, options: Array(FRIENDS.maxOptions + 1).fill(option) }, 2).ok).toBe(false);
    expect(validateAsk(null, 0).ok).toBe(false);
  });
  it('erlaubt Herz und Tipp nur bei einem Outfit, Auswahl nur bei mehreren', () => {
    expect(cleanAnswer({ kind: 'heart' }, [option])).toEqual({ kind: 'heart' });
    expect(cleanAnswer({ kind: 'pick', option: 0 }, [option])).toBeNull();
    expect(cleanAnswer({ kind: 'heart' }, [option, option])).toBeNull();
    expect(cleanAnswer({ kind: 'pick', option: 2 }, [option, option])).toBeNull();
    const tip = cleanAnswer({ kind: 'change', part: 1, wish: 'lighter' }, [option]);
    expect(tip && tipText(tip, option.parts)).toBe('Schuhe: heller');
  });
  it('zählt Antworten', () => {
    const sum = tally([{ answer: { kind: 'heart' } }, { answer: { kind: 'heart' } }, { answer: { kind: 'change' } }], 1);
    expect(sum).toMatchObject({ total: 3 });
    expect(JSON.stringify(sum)).toContain('2');
  });
});

describe('Hinweis auf „Heute“', () => {
  const none = { asks: [], requests: [], groups: [] };
  it('zeigt erst offene Fragen, dann neue Antworten, dann Anfragen', () => {
    const answers = ask({ id: 'a2', mine: true, unread: 2 });
    const request = { userId: 'u_x', name: 'Nora' };
    const o = { asks: [ask(), answers], requests: [request], groups: [] } as unknown as Parameters<typeof todayHint>[0];
    expect(todayHint(o, NOW)).toMatchObject({ kind: 'question', more: 0 });
    expect(todayHint({ ...o, asks: [answers] }, NOW)).toMatchObject({ kind: 'answers', count: 2 });
    expect(todayHint({ ...o, asks: [] }, NOW)).toEqual({ kind: 'request', name: 'Nora' });
    expect(todayHint(none, NOW)).toBeNull();
    expect(waitingCount(o, NOW)).toBe(3);
  });
  it('erwartet keine Antwort auf Abgelaufenes, Beantwortetes und Getragenes', () => {
    expect(openForMe([ask({ expiresAt: NOW - 1 }), ask({ myAnswer: { kind: 'heart' } }), ask({ worn: 'asked' as Ask['worn'] })], NOW)).toEqual([]);
  });
  it('nennt Restzeit und Namen', () => {
    expect(leftText(NOW + 7 * DAY - 5000, NOW)).toBe('noch 7 Tage');
    expect(leftText(NOW + DAY + 1000, NOW)).toBe('noch einen Tag');
    expect(leftText(NOW + 1000, NOW)).toBe('nur noch heute');
    expect(namesText(['Anna', 'Lena', 'Tom'])).toBe('Anna, Lena und Tom');
  });
});

describe('Wortfilter', () => {
  it.each(['Zu schick fürs Büro?', 'Das Kleid passt dir super', 'Die Assistentin trägt Klassiker', 'Scunthorpe', 'Rock oder Hose?', 'Weiße Bluse, schwarze Schuhe', ''])('lässt „%s“ durch', (text) => {
    expect(hasOffensiveWords(text)).toBe(false);
  });
  it.each(['du Schlampe', 'F.u.c.k', 'fuuuck', 'FICK dich'])('hält „%s“ auf', (text) => {
    expect(hasOffensiveWords(text)).toBe(true);
  });
  it('bereinigt Gruppennamen', () => {
    expect(cleanGroupName('  <b>Büro</b> ')).not.toContain('<');
    expect(cleanGroupName('   ')).toBeNull();
  });
});

describe('Alternativen zum Tipp', () => {
  const g = (id: string, category: string, hex: string, name: string, formality = 3): Garment => ({ id, category, colors: [{ hex, name }], formality, seasons: ['winter'] }) as unknown as Garment;
  it('schlägt nur passende Teile derselben Art vor', () => {
    const old = g('s1', 'shoes', '#111111', 'black');
    const pool = [old, g('s2', 'shoes', '#EEEEEE', 'white'), g('s3', 'shoes', '#1A1A1A', 'black'), g('t1', 'tops', '#FFFFFF', 'white')];
    expect(swapCandidates([g('d', 'dresses', '#224466', 'navy'), old], old, 'lighter', pool).map((x) => x.id)).toEqual(['s2']);
  });
});

import { describe, expect, test } from '@jest/globals';

import {
  cleanMemberName,
  formatInviteCode,
  fromSharedGarment,
  isShareable,
  normalizeInviteCode,
  outfitPalette,
  pairScore,
  rankPairs,
  sanitizeSharedWardrobe,
  SHARE_FILE_NAME,
  sharedFiles,
  toSharedGarment,
} from '../household';
import type { ColorName, Garment } from '../types';

const garment = (over: Partial<Garment> = {}): Garment =>
  ({
    id: 'g_1',
    createdAt: 1,
    imageUri: 'file:///x/wardrobe/g_1.png',
    aspect: 0.8,
    category: 'tops',
    subcategory: 'Hemd',
    name: 'Weißes Hemd',
    colors: [{ name: 'white', hex: '#ffffff', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: ['spring', 'summer'],
    occasions: ['business'],
    formality: 4,
    styleTags: ['klassisch'],
    favorite: false,
    wearCount: 3,
    ...over,
  }) as Garment;

const piece = (category: Garment['category'], color: ColorName, formality: number) => ({ category, formality, colors: [{ name: color, hex: '#000000', share: 1 }] });

describe('Haushalt: Code und Name', () => {
  test('Code: Schreibweise egal, nur erlaubte Zeichen, Anzeige mit Bindestrich', () => {
    expect(normalizeInviteCode(' k7qf-2m9x ')).toBe('K7QF2M9X');
    expect(normalizeInviteCode('O0I1ABCD')).toBe('ABCD');
    expect(normalizeInviteCode('ABCDEFGHJKLM')).toHaveLength(8);
    expect(formatInviteCode('k7qf2m9x')).toBe('K7QF-2M9X');
    expect(formatInviteCode('k7q')).toBe('K7Q');
  });

  test('Name: gesäubert und begrenzt, leer ist ungültig', () => {
    expect(cleanMemberName('  Anna   Lena ')).toBe('Anna Lena');
    expect(cleanMemberName('<b>Ben</b>')).toBe('b Ben /b');
    expect(cleanMemberName('   ')).toBeNull();
    expect(cleanMemberName(5)).toBeNull();
    expect(cleanMemberName('x'.repeat(60))).toHaveLength(24);
  });

  test('Dateinamen: nur Bilder, keine Pfade', () => {
    expect(SHARE_FILE_NAME.test('g_1-2048.png')).toBe(true);
    expect(SHARE_FILE_NAME.test('../g_1.png')).toBe(false);
    expect(SHARE_FILE_NAME.test('g_1.html')).toBe(false);
  });
});

describe('Haushalt: geteilter Schrank', () => {
  test('Aussortiertes und Demo-Teile werden nicht geteilt', () => {
    expect(isShareable(garment())).toBe(true);
    expect(isShareable(garment({ archivedAt: 5 }))).toBe(false);
    expect(isShareable(garment({ demo: true }))).toBe(false);
  });

  test('Geteilt wird nur, was Anzeige und Outfit brauchen (kein Preis, kein Original, keine Marke)', () => {
    const g = garment({ price: 80, brand: 'Marke', originalUri: 'file:///x/orig.jpg', notes: 'privat' } as Partial<Garment>);
    const shared = toSharedGarment(g, { image: 'g_1-100.png' });
    const text = JSON.stringify(shared);
    expect(text).not.toContain('Marke');
    expect(text).not.toContain('orig');
    expect(text).not.toContain('privat');
    expect(text).not.toContain('80');
    expect(shared.file).toBe('g_1-100.png');
    expect(shared.layer).toBeUndefined();
  });

  test('Ebene nur mit Datei; Hin und zurück bleibt ein nutzbares Teil', () => {
    const g = garment({ fitted: { base: 'model-women-v1', uri: 'file:///x/wardrobe/f.png', box: [0.2, 0.2, 0.8, 0.6], version: 4 } });
    const shared = toSharedGarment(g, { image: 'g_1-100.png', layer: 'f-200.png' }, g.fitted);
    expect(shared.layer).toEqual({ file: 'f-200.png', box: [0.2, 0.2, 0.8, 0.6] });
    const wardrobe = sanitizeSharedWardrobe(JSON.parse(JSON.stringify({ v: 1, savedAt: 9, wardrobeType: 'women', model: { kind: 'bundled', key: 'model-women-v1' }, garments: [shared] })));
    expect(wardrobe?.garments).toHaveLength(1);
    expect(sharedFiles(wardrobe!).sort()).toEqual(['f-200.png', 'g_1-100.png']);
    const back = fromSharedGarment(wardrobe!.garments[0], (f) => `cache/${f}`, 'model-women-v1');
    expect(back.imageUri).toBe('cache/g_1-100.png');
    expect(back.fitted?.uri).toBe('cache/f-200.png');
    expect(back.fitted?.base).toBe('model-women-v1');
    // Ebene noch nicht geladen: Teil ohne Ebene
    expect(fromSharedGarment(wardrobe!.garments[0], (f) => (f.startsWith('f-') ? '' : `cache/${f}`), 'model-women-v1').fitted).toBeUndefined();
  });

  test('Fremde Daten: Unbekanntes und Gefährliches fällt weg', () => {
    expect(sanitizeSharedWardrobe(null)).toBeNull();
    expect(sanitizeSharedWardrobe({ v: 2, garments: [] })).toBeNull();
    const w = sanitizeSharedWardrobe({
      v: 1,
      savedAt: 'x',
      wardrobeType: 'quatsch',
      model: { kind: 'personal', file: '../../etc/passwd', aspect: 1 },
      garments: [
        { id: 'ok', file: 'a.png', category: 'tops', colors: [{ name: 'pink', hex: 'javascript:1', share: 9 }], formality: 99, name: 'x'.repeat(500), layer: { file: 'l.png', box: [0, 0, 2, 2] } },
        { id: 'ok', file: 'b.png', category: 'tops' },
        { id: '../x', file: 'a.png', category: 'tops' },
        { id: 'pfad', file: '../a.png', category: 'tops' },
        { id: 'kat', file: 'a.png', category: 'waffen' },
        'text',
      ],
    });
    expect(w?.wardrobeType).toBe('women');
    expect(w?.model).toBeNull();
    expect(w?.savedAt).toBe(0);
    expect(w?.garments.map((g) => g.id)).toEqual(['ok']);
    const g = w!.garments[0];
    expect(g.formality).toBe(5);
    expect(g.name).toHaveLength(120);
    expect(g.colors[0].hex).toBe('#888888');
    expect(g.colors[0].share).toBe(1);
    expect(g.layer).toBeUndefined();
  });
});

describe('Haushalt: Passend zu mir', () => {
  const suit = [piece('tops', 'white', 5), piece('bottoms', 'navy', 5), piece('shoes', 'black', 5)];
  const jogger = [piece('tops', 'grey', 1), piece('bottoms', 'grey', 1), piece('shoes', 'white', 1)];
  const dress = [piece('dresses', 'navy', 5), piece('shoes', 'black', 5)];

  test('Gleiche Förmlichkeit schlägt den Jogginganzug', () => {
    const a = pairScore(suit, dress);
    const b = pairScore(suit, jogger);
    expect(a.score).toBeGreaterThan(b.score);
    expect(a.reasons.some((r) => r.kind === 'formality')).toBe(true);
    expect(b.reasons.some((r) => r.kind === 'formalityGap')).toBe(true);
  });

  test('Gemeinsame Akzentfarbe wird genannt', () => {
    const mine = [piece('tops', 'red', 3), piece('bottoms', 'denim', 3)];
    const theirs = [piece('dresses', 'red', 3)];
    const r = pairScore(mine, theirs);
    expect(r.reasons).toContainEqual({ kind: 'sharedColor', color: 'red' });
    expect(r.score).toBeGreaterThan(pairScore(mine, [piece('dresses', 'green', 3)]).score);
  });

  test('Palette: Kleidung wiegt mehr als Schuhe', () => {
    const p = outfitPalette([piece('tops', 'red', 3), piece('shoes', 'black', 3)]);
    expect(p.get('red')!).toBeGreaterThan(p.get('black')!);
  });

  test('Leere Seiten ergeben 0; Rangfolge ordnet nach Stimmigkeit', () => {
    expect(pairScore([], suit).score).toBe(0);
    const ranked = rankPairs(suit, [
      { id: 'jogger', items: jogger },
      { id: 'dress', items: dress },
    ]);
    expect(ranked[0].id).toBe('dress');
    expect(ranked[0].pair.score).toBeGreaterThan(ranked[1].pair.score);
  });
});

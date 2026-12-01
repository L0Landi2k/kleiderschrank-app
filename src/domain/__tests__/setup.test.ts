import { describe, expect, it } from '@jest/globals';

import { SETUP_STAGES, setupGaps, setupProgress } from '../setup';
import type { Category, Garment } from '../types';

let seq = 0;
function g(category: Category): Garment {
  seq++;
  return {
    id: `g${seq}`,
    createdAt: seq,
    imageUri: '',
    aspect: 0.75,
    category,
    subcategory: '',
    name: `Teil ${seq}`,
    colors: [{ name: 'black', hex: '#000000', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: ['spring', 'summer', 'autumn', 'winter'],
    occasions: ['casual'],
    formality: 3,
    styleTags: [],
    favorite: false,
    wearCount: 0,
  };
}

function many(spec: Partial<Record<Category, number>>): Garment[] {
  return Object.entries(spec).flatMap(([cat, n]) => Array.from({ length: n ?? 0 }, () => g(cat as Category)));
}

describe('SETUP_STAGES', () => {
  it('ist aufsteigend sortiert', () => {
    const counts = SETUP_STAGES.map((s) => s.count);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts[0]).toBe(3);
  });
});

describe('setupProgress', () => {
  it('leerer Schrank: keine Stufe, Ziel 3 Teile', () => {
    const p = setupProgress([]);
    expect(p.count).toBe(0);
    expect(p.stage).toBeNull();
    expect(p.next?.count).toBe(3);
    expect(p.toNext).toBe(3);
    expect(p.progress).toBe(0);
    expect(p.outfitsReady).toBe(false);
    expect(p.gaps).toEqual([]);
  });

  it('genau auf einer Stufe: Stufe erreicht, Fortschritt zur nächsten bei 0', () => {
    const p = setupProgress(many({ tops: 4, bottoms: 3, shoes: 2, outerwear: 1 }));
    expect(p.count).toBe(10);
    expect(p.stage?.count).toBe(10);
    expect(p.next?.count).toBe(25);
    expect(p.toNext).toBe(15);
    expect(p.progress).toBe(0);
  });

  it('misst den Fortschritt ab der vorigen Stufe', () => {
    const p = setupProgress(many({ tops: 7, bottoms: 5, shoes: 3, outerwear: 2, accessories: 1 }));
    expect(p.count).toBe(18);
    expect(p.toNext).toBe(7);
    expect(p.progress).toBeCloseTo(8 / 15, 5);
  });

  it('vor der ersten Stufe ab 0 gerechnet', () => {
    const p = setupProgress(many({ tops: 1, bottoms: 1 }));
    expect(p.stage).toBeNull();
    expect(p.progress).toBeCloseTo(2 / 3, 5);
    expect(p.outfitsReady).toBe(true);
  });

  it('über der letzten Stufe: keine nächste, Fortschritt 1', () => {
    const p = setupProgress(many({ tops: 40, bottoms: 30, shoes: 15, outerwear: 10, accessories: 10 }));
    expect(p.count).toBe(105);
    expect(p.stage?.count).toBe(100);
    expect(p.next).toBeNull();
    expect(p.toNext).toBe(0);
    expect(p.progress).toBe(1);
  });
});

describe('setupGaps', () => {
  it('meldet fehlende Grundteile zuerst', () => {
    expect(setupGaps(many({ tops: 3 }))).toEqual(['Hosen oder Röcke fehlen noch', 'Schuhe fehlen noch']);
  });

  it('ein Kleid ersetzt Ober- und Unterteil', () => {
    expect(setupGaps(many({ dresses: 2 }))).toEqual(['Schuhe fehlen noch']);
  });

  it('erkennt einzelne Teile neben gut gefüllten Kategorien', () => {
    const gaps = setupGaps(many({ tops: 3, bottoms: 3, shoes: 2, outerwear: 1 }));
    expect(gaps).toEqual(['Nur 1 Jacke: mit einer zweiten gibt es mehr Kombinationen']);
  });

  it('erkennt ein Ungleichgewicht zwischen Ober- und Unterteilen', () => {
    const gaps = setupGaps(many({ tops: 9, bottoms: 2, shoes: 2, outerwear: 2, bags: 1, accessories: 1 }));
    expect(gaps).toEqual(['9 Oberteile, aber nur 2 Hosen oder Röcke: ein, zwei mehr bringen Abwechslung']);
  });

  it('liefert höchstens zwei Hinweise', () => {
    expect(setupGaps(many({ accessories: 12 })).length).toBe(2);
  });

  it('ausgewogener Schrank hat keine Lücken', () => {
    expect(setupGaps(many({ tops: 8, bottoms: 5, shoes: 3, outerwear: 2, bags: 1, accessories: 2 }))).toEqual([]);
  });
});

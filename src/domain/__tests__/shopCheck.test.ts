import { describe, expect, it } from '@jest/globals';

import { combinableWith, localVerdict, similarOwned, styleStats, wardrobeDigest, type ShopCandidate } from '../shopCheck';
import type { Garment } from '../types';

function g(id: string, over: Partial<Garment>): Garment {
  return {
    id,
    createdAt: 0,
    imageUri: '',
    aspect: 1,
    category: 'tops',
    subcategory: 'T-Shirt',
    name: 'Shirt',
    colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: ['summer'],
    occasions: ['casual'],
    formality: 2,
    styleTags: ['sportlich'],
    favorite: false,
    wearCount: 0,
    ...over,
  };
}

const wardrobe = [
  g('t1', { name: 'Weißes T-Shirt' }),
  g('b1', { category: 'bottoms', subcategory: 'Jeans', name: 'Blaue Jeans', colors: [{ name: 'denim', hex: '#5B7A9E', share: 1 }] }),
  g('b2', { category: 'bottoms', subcategory: 'Chino', name: 'Beige Chino', colors: [{ name: 'beige', hex: '#D9C7A8', share: 1 }] }),
  g('s1', { category: 'shoes', subcategory: 'Sneaker', name: 'Weiße Sneaker' }),
  g('x1', { category: 'bottoms', subcategory: 'Rock', name: 'Pinker Rock', colors: [{ name: 'pink', hex: '#E0457B', share: 1 }] }),
  g('old', { category: 'bottoms', subcategory: 'Jeans', name: 'Alte Jeans', archivedAt: 1 }),
];

const navyTee: ShopCandidate = {
  id: 'new',
  category: 'tops',
  subcategory: 'T-Shirt',
  name: 'Navy T-Shirt',
  colors: [{ name: 'navy', hex: '#1F2A44', share: 1 }],
  pattern: 'solid',
  styleTags: ['sportlich', 'basic'],
  formality: 2,
  occasions: ['casual'],
};

describe('shopCheck', () => {
  it('zählt farblich passende Partner in den richtigen Kategorien', () => {
    const ids = combinableWith(navyTee, wardrobe).map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['b1', 'b2', 's1']));
    expect(ids).not.toContain('t1'); // gleiche Kategorie
    expect(ids).not.toContain('old'); // aussortiert
  });

  it('findet sehr ähnliche Teile (gleiche Art und Farbe)', () => {
    const white = { ...navyTee, colors: [{ name: 'white' as const, hex: '#FFFFFF', share: 1 }], name: 'Weißes Shirt' };
    expect(similarOwned(white, wardrobe).map((x) => x.id)).toEqual(['t1']);
    expect(similarOwned(navyTee, wardrobe)).toEqual([]);
  });

  it('leitet ein Urteil aus den Zahlen ab', () => {
    const stats = styleStats(navyTee, wardrobe);
    expect(stats.tagOverlap).toBe(0.5);
    expect(localVerdict(stats, 3)).toBe('match');
    expect(localVerdict({ tagOverlap: 0, formalityGap: 2, colorHarmony: 0 }, 1)).toBe('exotic');
    expect(localVerdict({ tagOverlap: 0.3, formalityGap: 0.5, colorHarmony: 0.5 }, 1)).toBe('addition');
  });

  it('fasst den Schrank knapp für die KI zusammen', () => {
    const digest = wardrobeDigest(wardrobe);
    expect(digest).toContain('5 Teile');
    expect(digest).toContain('b1 | Hosen & Röcke | Blaue Jeans | Denim');
    expect(digest).not.toContain('Alte Jeans');
    expect(wardrobeDigest([])).toBe('Der Kleiderschrank ist noch leer.');
  });
});

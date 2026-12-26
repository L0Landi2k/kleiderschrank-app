import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import type { Garment } from '../types';
import { gapLooks, wardrobeGaps } from '../wardrobeGaps';


function demoWardrobe(): Garment[] {
  return DEMO_ITEMS.map(({ key, ...fields }, i) => ({ ...fields, id: key, createdAt: i, imageUri: `${key}.png`, favorite: false, wearCount: 0 }));
}

function item(over: Partial<Garment>): Garment {
  return {
    id: Math.random().toString(36),
    createdAt: 0,
    imageUri: 'x.png',
    aspect: 1,
    category: 'tops',
    subcategory: 'Pullover',
    name: 'Pullover',
    colors: [{ name: 'navy', hex: '#1f2a44', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: [],
    occasions: [],
    formality: 2,
    styleTags: [],
    favorite: false,
    wearCount: 0,
    ...over,
  };
}

describe('Was dir fehlt', () => {
  it('liefert bei wenigen Teilen nichts', () => {
    expect(wardrobeGaps([item({}), item({ category: 'bottoms' })], 'women')).toEqual([]);
  });

  it('höchstens drei Vorschläge, je Kategorie einer, alle mit Partnern', () => {
    const gaps = wardrobeGaps(demoWardrobe(), 'women');
    expect(gaps.length).toBeLessThanOrEqual(3);
    expect(new Set(gaps.map((g) => g.category)).size).toBe(gaps.length);
    for (const g of gaps) expect(g.partners).toBeGreaterThanOrEqual(3);
  });

  it('Ausgeblendetes fehlt und macht Platz, Gemerktes steht vorn', () => {
    const all = wardrobeGaps(demoWardrobe(), 'women', 99);
    const [first] = wardrobeGaps(demoWardrobe(), 'women');
    expect(wardrobeGaps(demoWardrobe(), 'women', 99, { hidden: { [first.id]: 'no' } }).map((g) => g.id)).not.toContain(first.id);
    const last = all[all.length - 1];
    const withSaved = wardrobeGaps(demoWardrobe(), 'women', 3, { saved: [last.id] });
    expect(withSaved[0].id).toBe(last.id);
    expect(withSaved.length).toBeLessThanOrEqual(3);
  });

  it('schlägt nichts vor, was es schon gibt', () => {
    const tops = Array.from({ length: 5 }, () => item({ category: 'tops' }));
    const bottoms = Array.from({ length: 4 }, () => item({ category: 'bottoms', subcategory: 'Rock', name: 'Rock', colors: [{ name: 'beige', hex: '#d8c3a5', share: 1 }] }));
    const withSneakers = [...tops, ...bottoms, item({ category: 'shoes', subcategory: 'Sneaker', name: 'Weiße Sneaker', colors: [{ name: 'white', hex: '#fff', share: 1 }] })];
    expect(wardrobeGaps(withSneakers, 'women', 10).map((g) => g.id)).not.toContain('white-sneakers');
    // Ohne Schuhe stehen Schuhe weit vorn.
    expect(wardrobeGaps([...tops, ...bottoms], 'women', 10).map((g) => g.category)).toContain('shoes');
  });

  it('Herrenschrank bekommt keine Damen-Basics', () => {
    const men = Array.from({ length: 10 }, (_, i) => item({ category: i % 2 ? 'tops' : 'bottoms', gender: 'men' }));
    const ids = wardrobeGaps(men, 'men', 10).map((g) => g.id);
    expect(ids).not.toContain('black-dress');
    expect(ids).not.toContain('white-blouse');
  });

  it('nennt die passenden Teile und baut Outfits aus eigenen Teilen drumherum', () => {
    const garments = demoWardrobe();
    const byId = new Map(garments.map((g) => [g.id, g]));
    const trench = wardrobeGaps(garments, 'women').find((g) => g.id === 'trench')!;
    expect(trench.partnerIds).toHaveLength(trench.partners);
    expect(trench.partnerIds.every((id) => byId.has(id))).toBe(true);
    const looks = gapLooks(trench, garments);
    expect(looks.length).toBeGreaterThan(1);
    for (const look of looks) {
      expect(look.map((g) => g.category)).toEqual(expect.arrayContaining(['tops', 'bottoms']));
      expect(look.some((g) => g.category === 'outerwear')).toBe(false);
    }
    // Jedes Outfit zeigt andere Hauptteile.
    const tops = looks.map((l) => l.find((g) => g.category === 'tops')!.id);
    expect(new Set(tops).size).toBe(tops.length);
  });

  it('ohne passende Hauptteile kein halbes Outfit', () => {
    expect(gapLooks({ category: 'outerwear', partnerIds: ['a'] }, [item({ id: 'a' })])).toEqual([]);
  });
});

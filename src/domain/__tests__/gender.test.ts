import { describe, expect, it } from '@jest/globals';

import { fitsWardrobe, forWardrobe, garmentGender, visibleCategories } from '../gender';
import { CATEGORIES, type Category, type GarmentGender } from '../types';

const g = (category: Category, subcategory: string, gender?: GarmentGender, name = subcategory) => ({ category, subcategory, name, gender });

describe('garmentGender', () => {
  it('nimmt die ausdrückliche Angabe vor jeder Schätzung', () => {
    expect(garmentGender(g('dresses', 'Kilt', 'men'))).toBe('men');
    expect(garmentGender(g('shoes', 'Pumps', 'unisex'))).toBe('unisex');
  });
  it('schätzt ältere Teile ohne Angabe', () => {
    expect(garmentGender(g('dresses', 'Etuikleid'))).toBe('women');
    expect(garmentGender(g('bottoms', 'Minirock'))).toBe('women');
    expect(garmentGender(g('shoes', 'Keilabsatzstiefel'))).toBe('women');
    expect(garmentGender(g('tops', 'Spitzenbluse'))).toBe('women');
    expect(garmentGender(g('accessories', 'Krawatte'))).toBe('men');
    expect(garmentGender(g('tops', 'T-Shirt'))).toBe('unisex');
    expect(garmentGender(g('shoes', 'Sneaker'))).toBe('unisex');
    expect(garmentGender(g('bottoms', 'Anzughose'))).toBe('unisex');
  });
});

describe('fitsWardrobe', () => {
  const heels = g('shoes', 'Pumps', 'women');
  const tank = g('tops', 'Muskelshirt', 'men');
  const tee = g('tops', 'T-Shirt', 'unisex');
  it('Herren: keine Damenteile, Damen: keine Herrenteile', () => {
    expect(fitsWardrobe(heels, 'men')).toBe(false);
    expect(fitsWardrobe(tank, 'men')).toBe(true);
    expect(fitsWardrobe(tank, 'women')).toBe(false);
    expect(fitsWardrobe(heels, 'women')).toBe(true);
    expect(fitsWardrobe(tee, 'men')).toBe(true);
    expect(fitsWardrobe(tee, 'women')).toBe(true);
  });
  it('Individuell und ungewählt: keine Einschränkung', () => {
    for (const item of [heels, tank, tee]) {
      expect(fitsWardrobe(item, 'individual')).toBe(true);
      expect(fitsWardrobe(item, undefined)).toBe(true);
    }
    expect(forWardrobe([heels, tank, tee], 'individual')).toHaveLength(3);
    expect(forWardrobe([heels, tank, tee], 'men')).toEqual([tank, tee]);
  });
});

describe('visibleCategories', () => {
  it('blendet „Kleider“ bei Herren nur aus, wenn dort nichts liegt', () => {
    expect(visibleCategories(CATEGORIES, 'men', {})).not.toContain('dresses');
    expect(visibleCategories(CATEGORIES, 'men', { dresses: 1 })).toContain('dresses');
    expect(visibleCategories(CATEGORIES, 'women', {})).toContain('dresses');
  });
});

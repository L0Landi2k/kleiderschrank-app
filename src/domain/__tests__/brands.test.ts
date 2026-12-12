import { describe, expect, it } from '@jest/globals';

import { brandHintLine, brandKey, brandSuggestions, canonicalBrand, wardrobeBrands } from '../brands';

const g = (brand?: string) => ({ brand });

describe('Marken', () => {
  it('vergleicht ohne Groß-/Kleinschreibung, Akzente und Zeichen', () => {
    expect(brandKey('Levi’s')).toBe(brandKey('levis'));
    expect(brandKey('H&M')).toBe('handm');
    expect(brandKey('Hermès')).toBe('hermes');
  });

  it('sortiert Schrankmarken nach Häufigkeit und fasst Schreibweisen zusammen', () => {
    expect(wardrobeBrands([g('Mr Marvis'), g('OLYMP'), g('mr marvis'), g(undefined), g('  ')])).toEqual(['Mr Marvis', 'OLYMP']);
  });

  it('schlägt eigene Marken vor bekannten vor', () => {
    const list = brandSuggestions('ma', ['Mr Marvis'], 6);
    expect(list[0]).toBe('Mr Marvis');
    expect(list).toContain('Mango');
    expect(list).toContain('Massimo Dutti');
  });

  it('zeigt bei leerer Eingabe nur eigene Marken', () => {
    expect(brandSuggestions('', ['Olymp', 'Profuomo'])).toEqual(['Olymp', 'Profuomo']);
    expect(brandSuggestions('', [])).toEqual([]);
  });

  it('schlägt die schon getippte Marke nicht noch einmal vor', () => {
    expect(brandSuggestions('Zara', [])).not.toContain('Zara');
  });

  it('übernimmt die bekannte Schreibweise', () => {
    expect(canonicalBrand('tommy hilfiger')).toBe('Tommy Hilfiger');
    expect(canonicalBrand('olymp', ['OLYMP'])).toBe('OLYMP');
    expect(canonicalBrand(' Eigenmarke ')).toBe('Eigenmarke');
  });

  it('baut eine kurze Hinweisliste ohne Kommas im Namen', () => {
    expect(brandHintLine([g('A, B'), g('C')])).toBe('A  B, C');
  });
});

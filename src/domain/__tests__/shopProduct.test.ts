import { describe, expect, it } from '@jest/globals';

import { fitLines, sizeRecommendation } from '../shopProduct';

describe('shopProduct', () => {
  it('beschreibt die Passform auf Deutsch', () => {
    expect(fitLines({ cut: 'oversized', sizeAdvice: 'larger', modelHeightCm: 178, modelSize: 'S' })).toEqual([
      'Oversized',
      'Fällt klein aus, eher eine Größe größer',
      'Model 1,78 m trägt S',
    ]);
    expect(fitLines(undefined)).toEqual([]);
  });

  it('empfiehlt eine Größe nur mit eigener Größe', () => {
    expect(sizeRecommendation({ sizeAdvice: 'larger' }, {})).toBeUndefined();
    expect(sizeRecommendation({ sizeAdvice: 'larger' }, { usualSize: 'm' })).toMatch(/^Größe L, weil das Teil klein ausfällt/);
    expect(sizeRecommendation({ sizeAdvice: 'smaller' }, { usualSize: '38' })).toMatch(/^Größe 36/);
    expect(sizeRecommendation({}, { usualSize: 'S' })).toBe('Größe S, deine übliche Größe.');
  });

  it('vergleicht mit der Größe des Models', () => {
    const text = sizeRecommendation({ modelHeightCm: 189, modelSize: 'M' }, { usualSize: 'M', heightCm: 175 });
    expect(text).toContain('14 cm kleiner als das Model');
  });
});

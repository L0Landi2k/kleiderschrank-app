import { describe, expect, test } from '@jest/globals';

import { sanitizeShopProduct } from '../shopInbox';

describe('sanitizeShopProduct', () => {
  test('übernimmt gültige Angaben', () => {
    const p = sanitizeShopProduct({
      name: ' Oversized Blazer ',
      brand: 'H&M',
      url: 'https://www2.hm.com/de_de/productpage.1.html',
      price: 49.99,
      currency: 'eur',
      colors: ['Schwarz'],
      fit: { cut: 'oversized', sizeAdvice: 'larger', modelHeightCm: 178, modelSize: 'S', notes: ['dehnbar'] },
    });
    expect(p).toEqual({
      name: 'Oversized Blazer',
      brand: 'H&M',
      url: 'https://www2.hm.com/de_de/productpage.1.html',
      price: 49.99,
      currency: 'EUR',
      colors: ['Schwarz'],
      material: undefined,
      fit: { cut: 'oversized', sizeAdvice: 'larger', modelHeightCm: 178, modelSize: 'S', notes: ['dehnbar'] },
    });
  });

  test('verwirft Unsinn und fremde Felder', () => {
    const p = sanitizeShopProduct({ url: 'javascript:alert(1)', price: 'gratis', fit: { cut: 'riesig', modelHeightCm: 999 }, extra: 1 });
    expect(p.url).toBeUndefined();
    expect(p.price).toBeUndefined();
    expect(p.fit).toBeUndefined();
    expect(p).not.toHaveProperty('extra');
    expect(sanitizeShopProduct(null)).toMatchObject({});
  });
});

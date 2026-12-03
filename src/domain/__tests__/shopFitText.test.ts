import { describe, expect, test } from '@jest/globals';

import { parseShopFitText } from '../shopFitText';

describe('parseShopFitText', () => {
  test('Schnitt aus dem Produktnamen', () => {
    expect(parseShopFitText('Oversized Twill-Blazer - Schwarz').cut).toBe('oversized');
    expect(parseShopFitText('H&M Move Sport-Hoodie in Loose Fit').cut).toBe('loose');
    expect(parseShopFitText('Hemd in Slim Fit aus Baumwolle').cut).toBe('slim');
    expect(parseShopFitText('Jeans Regular Fit').cut).toBe('regular');
    expect(parseShopFitText('Figurbetontes Kleid mit Rundhals').cut).toBe('slim');
    expect(parseShopFitText('Weißes Shirt mit Rundhals').cut).toBeUndefined();
  });

  test('ausdrückliches „Fit“ schlägt beschreibende Wörter', () => {
    expect(parseShopFitText('Lockerer Strick. Slim Fit').cut).toBe('slim');
  });

  test('Größenhinweise deutsch und englisch', () => {
    expect(parseShopFitText('Dieser Artikel fällt eher klein aus.').sizeAdvice).toBe('larger');
    expect(parseShopFitText('Wir empfehlen, eine Größe größer zu bestellen.').sizeAdvice).toBe('larger');
    expect(parseShopFitText('This style runs small').sizeAdvice).toBe('larger');
    expect(parseShopFitText('Fällt groß aus').sizeAdvice).toBe('smaller');
    expect(parseShopFitText('Runs large, we recommend you size down').sizeAdvice).toBe('smaller');
    expect(parseShopFitText('Passform: Fällt normal aus').sizeAdvice).toBe('true');
    expect(parseShopFitText('True to size').sizeAdvice).toBe('true');
  });

  test('Model-Größe und getragene Größe', () => {
    expect(parseShopFitText('Das Model ist 189 cm groß und trägt Größe M.')).toMatchObject({ modelHeightCm: 189, modelSize: 'M' });
    expect(parseShopFitText('Größe des Models: 1,77 m, trägt Größe 36')).toMatchObject({ modelHeightCm: 177, modelSize: '36' });
    expect(parseShopFitText('Model is 5\'9" and wears a size S')).toMatchObject({ modelHeightCm: 175, modelSize: 'S' });
    expect(parseShopFitText('Our model wears size EU 38 and is 180cm tall')).toMatchObject({ modelHeightCm: 180, modelSize: '38' });
    expect(parseShopFitText('Model trägt Größe W30/L32')).toMatchObject({ modelSize: 'W30/L32' });
  });

  test('Maßtabellen ohne Model werden ignoriert', () => {
    const r = parseShopFitText('Größe M: Brustumfang 100 cm, Länge 170 cm');
    expect(r.modelHeightCm).toBeUndefined();
    expect(r.modelSize).toBeUndefined();
  });

  test('Hinweise zu Material und Länge', () => {
    expect(parseShopFitText('Material: 95% Baumwolle, 5% Elasthan. Cropped Schnitt.').notes).toEqual([
      'dehnbar (5 % Elasthan)',
      'kurz geschnitten',
    ]);
  });
});

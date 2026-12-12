import { describe, expect, it } from '@jest/globals';

import { cleanGroupItems, cropRect, iou, MAX_GROUP_ITEMS, toPixels } from '../groupPhoto';

const item = (label: string, x0: number, y0: number, x1: number, y1: number, category: 'tops' | 'shoes' | 'jewelry' = 'tops', complete = true) => ({
  label,
  category,
  box: { x0, y0, x1, y1 },
  complete,
});

describe('Gruppenfoto', () => {
  it('nummeriert in Lesereihenfolge: Zeilen von oben, links nach rechts', () => {
    const list = cleanGroupItems([
      item('Jeans', 0.0, 0.42, 0.58, 0.89),
      item('Blazer', 0.44, 0.21, 0.88, 0.51),
      item('Shirt', 0.08, 0.25, 0.5, 0.42),
      item('Sneaker', 0.62, 0.62, 0.87, 0.79, 'shoes'),
    ]);
    expect(list.map((i) => `${i.n} ${i.label}`)).toEqual(['1 Shirt', '2 Blazer', '3 Jeans', '4 Sneaker']);
  });

  it('entfernt Winziges, aber keinen kleinen Schmuck', () => {
    const list = cleanGroupItems([item('Fussel', 0.1, 0.1, 0.12, 0.12), item('Ring', 0.3, 0.3, 0.33, 0.33, 'jewelry')]);
    expect(list.map((i) => i.label)).toEqual(['Ring']);
  });

  it('fasst doppelte Rahmen derselben Kategorie zusammen und behält den größeren', () => {
    const list = cleanGroupItems([item('Pulli', 0.1, 0.1, 0.5, 0.5), item('Pullover', 0.09, 0.09, 0.52, 0.52)]);
    expect(list).toHaveLength(1);
    expect(list[0].label).toBe('Pullover');
  });

  it('begrenzt Koordinaten, dreht vertauschte Ecken und übernimmt „unvollständig“', () => {
    const [a] = cleanGroupItems([item('Rock', 1.2, 0.9, 0.5, -0.1, 'tops', false)]);
    expect(a.box).toEqual({ x0: 0.5, y0: 0, x1: 1, y1: 0.9 });
    expect(a.complete).toBe(false);
  });

  it('nimmt höchstens MAX_GROUP_ITEMS Teile', () => {
    const many = Array.from({ length: 20 }, (_, i) => item(`T${i}`, (i % 5) * 0.2, Math.floor(i / 5) * 0.25, (i % 5) * 0.2 + 0.15, Math.floor(i / 5) * 0.25 + 0.2));
    expect(cleanGroupItems(many)).toHaveLength(MAX_GROUP_ITEMS);
  });

  it('Ausschnitt mit Rand, Mindestgröße und im Bild', () => {
    const r = cropRect({ x0: 0.95, y0: 0.5, x1: 0.99, y1: 0.55 });
    expect(r.x1).toBe(1);
    expect(r.x1 - r.x0).toBeCloseTo(0.12);
    expect(r.y1 - r.y0).toBeCloseTo(0.12);
    const big = cropRect({ x0: 0.2, y0: 0.2, x1: 0.6, y1: 0.7 });
    expect(big.x0).toBeCloseTo(0.168);
    expect(big.y1).toBeCloseTo(0.74);
  });

  it('rechnet in Pixel um, ohne über den Rand zu gehen', () => {
    expect(toPixels({ x0: 0.5, y0: 0.5, x1: 1, y1: 1 }, 1001, 801)).toEqual({ originX: 500, originY: 400, width: 501, height: 401 });
  });

  it('iou', () => {
    expect(iou({ x0: 0, y0: 0, x1: 1, y1: 1 }, { x0: 0, y0: 0, x1: 1, y1: 1 })).toBe(1);
    expect(iou({ x0: 0, y0: 0, x1: 0.5, y1: 1 }, { x0: 0.5, y0: 0, x1: 1, y1: 1 })).toBe(0);
  });
});

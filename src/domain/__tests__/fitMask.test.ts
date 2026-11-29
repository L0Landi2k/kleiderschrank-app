import { describe, expect, it } from '@jest/globals';

import { fitMask } from '../fitMask';

const W = 120;
const H = 240;

/** Graues Studio mit „Person“ (beige Rechteck) und optional einem farbigen Teil. */
function scene(item?: { x0: number; y0: number; x1: number; y1: number; rgb: [number, number, number] }, noise = 0): Uint8ClampedArray {
  const data = new Uint8ClampedArray(W * H * 4);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * noise;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      let c: [number, number, number] = [235, 235, 235];
      if (x >= 45 && x < 75 && y >= 20 && y < 230) c = [200, 160, 130];
      if (item && x >= item.x0 && x < item.x1 && y >= item.y0 && y < item.y1) c = item.rgb;
      data[i] = c[0] + rnd();
      data[i + 1] = c[1] + rnd();
      data[i + 2] = c[2] + rnd();
      data[i + 3] = 255;
    }
  }
  return data;
}

describe('fitMask', () => {
  it('findet das angezogene Teil trotz leichtem Bildrauschen', () => {
    const base = scene(undefined, 6);
    const dressed = scene({ x0: 40, y0: 50, x1: 80, y1: 120, rgb: [30, 60, 160] }, 6);
    const r = fitMask(base, dressed, W, H, 'tops');
    expect(r.box).not.toBeNull();
    const [x0, y0, x1, y1] = r.box!;
    expect(Math.abs(x0 - 40)).toBeLessThanOrEqual(3);
    expect(Math.abs(x1 - 80)).toBeLessThanOrEqual(3);
    expect(Math.abs(y0 - 50)).toBeLessThanOrEqual(3);
    expect(Math.abs(y1 - 120)).toBeLessThanOrEqual(3);
    expect(r.coverage).toBeGreaterThan(0.2);
  });

  it('ignoriert Veränderungen außerhalb des Körperbereichs der Kategorie', () => {
    const base = scene();
    // Oberteil verändert, aber als Schuhe angefragt: oben darf nichts übernommen werden.
    const dressed = scene({ x0: 40, y0: 50, x1: 80, y1: 120, rgb: [30, 60, 160] });
    const r = fitMask(base, dressed, W, H, 'shoes');
    expect(r.box).toBeNull();
  });

  it('liefert nichts, wenn sich nichts verändert hat', () => {
    const base = scene(undefined, 4);
    expect(fitMask(base, scene(undefined, 4), W, H, 'bottoms').box).toBeNull();
  });

  it('Schatten auf der Basiskleidung (offene Jacke) wird Abdunklung statt beiger Farbe', () => {
    const base = scene();
    // Jacke breiter als der Körper; in der Öffnung (x 55–65) bleibt Basiskleidung, aber beschattet.
    const dressed = scene({ x0: 36, y0: 50, x1: 84, y1: 130, rgb: [70, 75, 40] });
    for (let y = 50; y < 130; y++) {
      for (let x = 55; x < 65; x++) {
        const i = (y * W + x) * 4;
        dressed[i] = 200 * 0.6;
        dressed[i + 1] = 160 * 0.6;
        dressed[i + 2] = 130 * 0.6;
      }
    }
    const r = fitMask(base, dressed, W, H, 'outerwear');
    const center = 90 * W + 60;
    const fabric = 90 * W + 40;
    expect(r.shade[center]).toBe(1);
    expect(r.alpha[center]).toBeLessThan(140);
    expect(r.shade[fabric]).toBe(0);
    expect(r.alpha[fabric]).toBe(255);
  });
  it('tief beschattete, gesättigte Haut am Jackeninnenrand wird nicht als Stoff übernommen', () => {
    const base = scene();
    const dressed = scene({ x0: 36, y0: 50, x1: 84, y1: 130, rgb: [70, 75, 40] });
    // Innenrand der Öffnung: dunkler und röter als die Basiskleidung (wie unter einer echten Jacke).
    for (let y = 50; y < 130; y++) {
      for (let x = 55; x < 65; x++) {
        const i = (y * W + x) * 4;
        dressed[i] = 132;
        dressed[i + 1] = 90;
        dressed[i + 2] = 65;
      }
    }
    const r = fitMask(base, dressed, W, H, 'outerwear');
    const inner = 90 * W + 60;
    const fabric = 90 * W + 40;
    expect(r.shade[inner]).toBe(1);
    expect(r.alpha[inner]).toBeLessThan(160);
    expect(r.shade[fabric]).toBe(0);
    expect(r.alpha[fabric]).toBe(255);
  });
});

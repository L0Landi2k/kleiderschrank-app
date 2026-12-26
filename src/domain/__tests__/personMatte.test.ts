import { describe, expect, it } from '@jest/globals';

import { personMatte, placeOnModel } from '../personMatte';

const W = 180;
const H = 240;
const inside = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x < x1 && y >= y0 && y < y1;

/** Foto: Haut mit fast weißem Shirt vor hellem Grund. */
const isPerson = (x: number, y: number) => inside(x, y, 70, 20, 110, 225);
function photo(): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const shirt = isPerson(x, y) && y > 60 && y < 130;
      out.set(shirt ? [230, 229, 230, 255] : isPerson(x, y) ? [180, 130, 100, 255] : [226, 225, 226, 255], (y * W + x) * 4);
    }
  }
  return out;
}
/** Grobe Maske: Kante läuft über einige Pixel aus und ist ringsum etwas zu groß. */
function guide(): Uint8Array {
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.min(x - 67, 112 - x, y - 17, 227 - y);
      out[y * W + x] = Math.max(0, Math.min(255, 128 + d * 40));
    }
  }
  return out;
}

describe('Anprobe-Foto freistellen', () => {
  const { rgba, box, reliable } = personMatte(photo(), W, H, { guide: guide() });
  const alpha = (x: number, y: number) => rgba[(y * W + x) * 4 + 3];

  it('behält helle Kleidung, die dem Hintergrund fast gleicht', () => {
    expect(reliable).toBe(true);
    for (let y = 64; y < 126; y += 4) for (let x = 74; x < 107; x += 4) expect(alpha(x, y)).toBe(255);
  });

  it('lässt neben der Person keinen Hintergrund stehen', () => {
    expect(alpha(62, 180)).toBe(0);
    expect(alpha(117, 40)).toBe(0);
    expect(Math.abs(box[0] - 70)).toBeLessThanOrEqual(2);
    expect(Math.abs(box[2] - 110)).toBeLessThanOrEqual(2);
  });
});

describe('Foto auf die Bühne setzen', () => {
  it('staucht 3:4 nicht auf 9:16, sondern schneidet mittig zu und stellt die Füße auf den Boden', () => {
    const { width, scale, dx, dy } = placeOnModel([300, 100, 700, 1100], [0.3, 0.06, 0.7, 0.95], 900, 1200, 9 / 16);
    expect(width).toBe(675);
    expect(scale).toBe(1);
    expect(dx).toBe((675 - 900) / 2);
    expect(1100 + dy).toBeCloseTo(1140);
  });

  it('macht eine zu große Person gleichmäßig kleiner, bis Kopf und Füße wie beim Modell stehen', () => {
    const { scale, dy } = placeOnModel([300, 5, 700, 1195], [0.3, 0.06, 0.7, 0.9], 900, 1200, 0.75);
    expect(5 * scale + dy).toBeCloseTo(0.06 * 1200);
    expect(1195 * scale + dy).toBeCloseTo(0.9 * 1200);
  });
});

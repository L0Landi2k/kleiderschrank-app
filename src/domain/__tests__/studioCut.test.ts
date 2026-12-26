import { describe, expect, it } from '@jest/globals';

import { COVER_ALPHA } from '../fitMask';
import { composeCut } from '../studioCut';

const W = 40;
const H = 60;
type Px = [number, number, number, number];
const image = (at: (x: number, y: number) => Px) => {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) out.set(at(x, y), (y * W + x) * 4);
  return out;
};
const inside = (x: number, y: number, x0: number, y0: number, x1: number, y1: number) => x >= x0 && x < x1 && y >= y0 && y < y1;
const alpha = (img: Uint8ClampedArray, x: number, y: number) => img[(y * W + x) * 4 + 3];

const GREY: Px = [210, 208, 209, 255];
const SKIN: Px = [200, 150, 120, 255];
const body = (x: number, y: number) => inside(x, y, 14, 5, 26, 55);
const base = image((x, y) => (body(x, y) ? SKIN : GREY));
const model = image((x, y) => (body(x, y) ? SKIN : [0, 0, 0, 0]));

describe('Outfit ohne Studiohintergrund', () => {
  it('legt Stoff auf das Modell und lässt den Hintergrund durchsichtig', () => {
    const top = image((x, y) => (inside(x, y, 10, 12, 30, 30) ? [30, 60, 140, 255] : [0, 0, 0, 0]));
    const out = composeCut(model, base, [{ rgba: top }], W, H);
    expect(alpha(out, 20, 20)).toBe(255);
    expect(out[(20 * W + 20) * 4 + 2]).toBe(140);
    expect(alpha(out, 20, 45)).toBe(255);
    expect(alpha(out, 3, 3)).toBe(0);
  });

  it('macht markierte Abdeckungen zu Löchern statt zu grauen Flecken', () => {
    // Schmaler Rock: Neben dem Stoff deckt die Ebene das Modell mit Studiohintergrund ab.
    const skirt = image((x, y) => {
      if (!inside(x, y, 14, 30, 26, 50)) return [0, 0, 0, 0];
      return x < 21 ? [120, 20, 40, 255] : [210, 208, 209, COVER_ALPHA];
    });
    const out = composeCut(model, base, [{ rgba: skirt }], W, H);
    expect(alpha(out, 16, 40)).toBe(255);
    expect(alpha(out, 24, 40)).toBe(0);
  });

  it('lässt ein reingestecktes Oberteil an der Bundlinie enden', () => {
    const top = image((x, y) => (inside(x, y, 12, 12, 28, 40) ? [30, 60, 140, 255] : [0, 0, 0, 0]));
    const out = composeCut(model, base, [{ rgba: top, clip: { line: 28, span: [12, 28] } }], W, H);
    expect(out[(20 * W + 20) * 4 + 2]).toBe(140);
    expect(out[(36 * W + 20) * 4]).toBe(200);
  });
});

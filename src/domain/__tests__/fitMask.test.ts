import { describe, expect, it } from '@jest/globals';

import { fitMask, MIN_COVERAGE, refineLayer } from '../fitMask';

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

  it('Maskenbild: hautfarbenes Teil wird vollständig erkannt (ohne Maske wäre es löchrig)', () => {
    const base = scene();
    // Beige Hose fast in der Farbe der Basiskleidung, aber breiter als der Körper.
    const dressed = scene({ x0: 40, y0: 120, x1: 80, y1: 228, rgb: [205, 168, 136] });
    const matte = greenMatte(40, 120, 80, 228, dressed);
    const withMatte = fitMask(base, dressed, W, H, 'bottoms', matte);
    const plain = fitMask(base, dressed, W, H, 'bottoms');
    const onBody = 170 * W + 60;
    expect(withMatte.alpha[onBody]).toBe(255);
    expect(withMatte.reliable).toBe(true);
    expect(plain.alpha[onBody]).toBe(0);
  });

  it('Maskenbild: unveränderte Basiskleidung, die die KI mit maskiert hat, fällt weg', () => {
    const base = scene();
    const dressed = scene({ x0: 40, y0: 50, x1: 80, y1: 110, rgb: [30, 60, 160] });
    // Maske enthält fälschlich auch den Körper darunter (y 110–180).
    const matte = greenMatte(40, 50, 80, 180, dressed);
    const r = fitMask(base, dressed, W, H, 'outerwear', matte);
    expect(r.alpha[80 * W + 60]).toBe(255);
    expect(r.alpha[150 * W + 60]).toBe(0);
  });

  it('Maskenbild, das das Teil größtenteils verfehlt, gilt als unzuverlässig', () => {
    const base = scene();
    // Zweifarbiges Teil: Die Maske trifft nur den blauen Streifen oben, der rote Rest fehlt.
    const dressed = scene({ x0: 40, y0: 50, x1: 80, y1: 130, rgb: [200, 40, 40] });
    for (let y = 50; y < 62; y++) for (let x = 40; x < 80; x++) dressed.set([30, 60, 160], (y * W + x) * 4);
    const matte = greenMatte(40, 50, 80, 62, dressed);
    const r = fitMask(base, dressed, W, H, 'tops', matte);
    expect(r.reliable).toBe(false);
  });

  it('Lückenhaftes Maskenbild wird in den Farben des Teils ergänzt (z. B. grün gefärbte Ärmel)', () => {
    const base = scene();
    const dressed = scene({ x0: 40, y0: 50, x1: 80, y1: 130, rgb: [30, 60, 160] });
    const matte = greenMatte(40, 50, 80, 62, dressed);
    const r = fitMask(base, dressed, W, H, 'tops', matte);
    expect(r.alpha[110 * W + 60]).toBe(255);
    expect(r.reliable).toBe(true);
  });
});

/** Maskenbild: Rechteck aus dem angezogenen Bild, alles andere reines Grün. */
describe('fitMask: Schmuck', () => {
  it('feine Kette mit halbgrünen Randpixeln bleibt erhalten und gilt als zuverlässig', () => {
    const base = scene();
    // Dünne Goldkette (1 px) quer über den Hals plus kleiner Anhänger.
    const dressed = scene({ x0: 57, y0: 46, x1: 63, y1: 52, rgb: [212, 175, 55] });
    for (let x = 50; x < 70; x++) {
      const i = (44 * W + x) * 4;
      dressed[i] = 212;
      dressed[i + 1] = 175;
      dressed[i + 2] = 55;
    }
    const matte = greenMatte(57, 46, 63, 52, dressed);
    // Kette im Maskenbild: Mischung aus Gold und Grün (Kantenglättung der KI).
    for (let x = 50; x < 70; x++) {
      const i = (44 * W + x) * 4;
      matte[i] = 110;
      matte[i + 1] = 215;
      matte[i + 2] = 30;
    }
    const r = fitMask(base, dressed, W, H, 'jewelry', matte);
    expect(r.reliable).toBe(true);
    expect(r.alpha[44 * W + 52]).toBe(255);
    expect(r.coverage).toBeGreaterThanOrEqual(MIN_COVERAGE.jewelry);
    // Bei normalen Teilen gilt so eine Mischung weiter als Grün.
    expect(fitMask(base, dressed, W, H, 'tops', matte).alpha[44 * W + 52]).toBe(0);
  });

  it('Maskenbild ohne grünen Hintergrund: der graue Hintergrund wird nicht übernommen', () => {
    const base = scene();
    const dressed = scene({ x0: 66, y0: 100, x1: 80, y1: 120, rgb: [150, 100, 60] });
    // KI hat nur die Person grün gefärbt, der Hintergrund blieb grau.
    const matte = greenMatte(66, 100, 80, 120, dressed);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const onPerson = x >= 45 && x < 75 && y >= 20 && y < 230;
        const inItem = x >= 66 && x < 80 && y >= 100 && y < 120;
        if (!onPerson && !inItem) matte.set([235, 235, 235, 255], (y * W + x) * 4);
      }
    }
    const r = fitMask(base, dressed, W, H, 'bags', matte);
    expect(r.alpha[110 * W + 70]).toBe(255);
    expect(r.alpha[60 * W + 20]).toBe(0);
    expect(r.box![0]).toBeGreaterThanOrEqual(60);
  });
});

function greenMatte(x0: number, y0: number, x1: number, y1: number, dressed: Uint8ClampedArray): Uint8ClampedArray {
  const m = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const inside = x >= x0 && x < x1 && y >= y0 && y < y1;
      m[i] = inside ? dressed[i] : 0;
      m[i + 1] = inside ? dressed[i + 1] : 255;
      m[i + 2] = inside ? dressed[i + 2] : 0;
      m[i + 3] = 255;
    }
  }
  return m;
}

describe('refineLayer: Abdeckung', () => {
  it('Teil schmaler als der Körper: Der Rand deckt voll mit Hintergrundfarbe statt Hautsaum', () => {
    const base = scene();
    // Oberteil x 50..70, daneben zeigt das KI-Bild Hintergrund, wo im Basisbild Körper war (x 45..50 und 70..75).
    const dressed = scene({ x0: 45, y0: 50, x1: 75, y1: 130, rgb: [235, 235, 235] });
    for (let y = 50; y < 130; y++) {
      for (let x = 50; x < 70; x++) {
        const i = (y * W + x) * 4;
        dressed[i] = 30;
        dressed[i + 1] = 60;
        dressed[i + 2] = 160;
      }
    }
    const r = fitMask(base, dressed, W, H, 'tops');
    const layer = refineLayer(base, dressed, r.alpha, W, H, 'tops');
    const i = (90 * W + 47) * 4;
    expect(layer.rgba[i + 3]).toBe(255);
    // Farbe des Hintergrunds, nicht Haut (200/160/130)
    expect(Math.abs(layer.rgba[i] - layer.rgba[i + 2])).toBeLessThan(12);
    expect(layer.rgba[i]).toBeGreaterThan(215);
  });
});

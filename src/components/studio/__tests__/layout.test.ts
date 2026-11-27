import { describe, expect, it } from '@jest/globals';

import type { BodyAnchors } from '@/domain/types';

import {
  anchorsForCanvas,
  applySelection,
  canvasAspectFor,
  cycle,
  DEFAULT_ANCHORS,
  DEFAULT_CANVAS_ASPECT,
  defaultPlacement,
  fitCanvas,
  hipWidthOf,
  placementHeight,
  placementToBox,
  selectionFromIds,
  selectionIds,
  shuffleFill,
} from '../layout';

const A = DEFAULT_ANCHORS;
const edges = (category: Parameters<typeof defaultPlacement>[0], aspect: number, anchors: BodyAnchors = A, ca = DEFAULT_CANVAS_ASPECT) => {
  const p = defaultPlacement(category, aspect, anchors, ca);
  const h = placementHeight(p.width, aspect, ca);
  return { p, top: p.y - h / 2, bottom: p.y + h / 2 };
};

describe('defaultPlacement', () => {
  it('zentriert jedes Teil auf der Körpermitte', () => {
    const anchors = { ...A, centerX: 0.42 };
    for (const c of ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'accessories'] as const) {
      expect(defaultPlacement(c, 1, anchors).x).toBeCloseTo(0.42);
    }
  });

  it('Oberteile: knapp über der Schulter bis etwa zur Hüfte, Breite im Schulter-Korridor', () => {
    for (const aspect of [0.8, 1, 1.2]) {
      const { p, top, bottom } = edges('tops', aspect);
      expect(top).toBeLessThan(A.shoulderY);
      expect(top).toBeGreaterThan(A.shoulderY - 0.06);
      expect(bottom).toBeGreaterThan(A.waistY);
      expect(bottom).toBeLessThan(A.hipY + 0.06);
      expect(p.width).toBeGreaterThanOrEqual(A.shoulderWidth * 1.15 - 1e-9);
      expect(p.width).toBeLessThanOrEqual(A.shoulderWidth * 2.3 + 1e-9);
    }
  });

  it('sehr breite Oberteile (ausgebreitete Ärmel) stoßen an die Obergrenze', () => {
    expect(defaultPlacement('tops', 3).width).toBeCloseTo(A.shoulderWidth * 2.3);
    expect(defaultPlacement('tops', 0.3).width).toBeCloseTo(A.shoulderWidth * 1.15);
  });

  it('Jacken sind 12 % größer als Oberteile mit gleichem Bildformat', () => {
    expect(defaultPlacement('outerwear', 1.1).width).toBeCloseTo(defaultPlacement('tops', 1.1).width * 1.12);
  });

  it('Hosen: Taille bis Knöchel; Röcke hängen an der Taille und sind kürzer', () => {
    const jeans = edges('bottoms', 0.48);
    expect(jeans.top).toBeCloseTo(A.waistY, 1);
    expect(jeans.bottom).toBeCloseTo(A.ankleY, 2);
    const skirt = edges('bottoms', 1.4);
    expect(skirt.top).toBeCloseTo(jeans.top);
    expect(skirt.bottom).toBeLessThan(A.kneeY);
    expect(skirt.p.width).toBeCloseTo(hipWidthOf(A) * 1.6);
  });

  it('Kleider: ab der Schulter, Länge folgt dem Bildformat', () => {
    const sheath = edges('dresses', 0.62);
    expect(sheath.top).toBeLessThan(A.shoulderY);
    expect(sheath.bottom).toBeCloseTo(A.kneeY, 2);
    const mini = edges('dresses', 1.2);
    expect(mini.bottom).toBeLessThan(sheath.bottom);
    expect(mini.bottom).toBeGreaterThan(A.hipY);
  });

  it('Schuhe: klein, an der Fußlinie', () => {
    const { p, top, bottom } = edges('shoes', 1.2);
    expect(p.width).toBeLessThan(A.shoulderWidth);
    expect(bottom).toBeGreaterThan(A.ankleY);
    expect(bottom).toBeLessThanOrEqual(1);
    expect(top).toBeGreaterThan(A.kneeY);
  });

  it('Accessoires sitzen am Kopf', () => {
    const { bottom, top } = edges('accessories', 1);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThan(A.shoulderY);
  });

  it('Höhe folgt aus Bildformat und Canvas-Format', () => {
    const p = defaultPlacement('tops', 1, A, 0.75);
    const box = placementToBox(p, 1, 300, 400);
    expect(box.width).toBeCloseTo(box.height);
    expect(box.left + box.width / 2).toBeCloseTo(150);
    expect(box.top + box.height / 2).toBeCloseTo(p.y * 400);
  });

  it('bleibt bei kaputten Eingaben endlich und in der Canvas', () => {
    for (const aspect of [0, -1, NaN, Infinity, 100]) {
      const p = defaultPlacement('bottoms', aspect);
      expect(Number.isFinite(p.width) && Number.isFinite(p.y)).toBe(true);
      expect(p.width).toBeGreaterThan(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(1);
    }
  });
});

describe('Canvas', () => {
  it('fitCanvas passt in die Fläche und hält das Format', () => {
    expect(fitCanvas(390, 400, 9 / 16)).toEqual({ width: 225, height: 400 });
    const wide = fitCanvas(200, 900, 0.5);
    expect(wide.width).toBe(200);
    expect(wide.height).toBe(400);
    expect(fitCanvas(0, 100, 0.5)).toEqual({ width: 0, height: 0 });
  });

  it('canvasAspectFor begrenzt extreme Fotoformate', () => {
    expect(canvasAspectFor(undefined)).toBe(DEFAULT_CANVAS_ASPECT);
    expect(canvasAspectFor(0.75)).toBe(0.75);
    expect(canvasAspectFor(1.5)).toBe(0.85);
    expect(canvasAspectFor(0.2)).toBe(0.42);
  });

  it('anchorsForCanvas rechnet den Cover-Beschnitt ein', () => {
    expect(anchorsForCanvas(A, 0.6, 0.6)).toBe(A);
    const wide = anchorsForCanvas({ ...A, centerX: 0.6, shoulderWidth: 0.2 }, 1.7, 0.85);
    expect(wide.centerX).toBeCloseTo(0.7);
    expect(wide.shoulderWidth).toBeCloseTo(0.4);
    expect(wide.shoulderY).toBe(A.shoulderY);
    const tall = anchorsForCanvas({ ...A, shoulderY: 0.25, ankleY: 0.75 }, 0.21, 0.42);
    expect(tall.shoulderY).toBeCloseTo(0);
    expect(tall.ankleY).toBeCloseTo(1);
  });
});

describe('Auswahl', () => {
  const g = (id: string, category: 'tops' | 'bottoms' | 'dresses' | 'shoes' | 'outerwear' | 'accessories') => ({ id, category });
  const all = [g('t1', 'tops'), g('t2', 'tops'), g('b1', 'bottoms'), g('d1', 'dresses'), g('s1', 'shoes'), g('o1', 'outerwear')];

  it('Kleid ersetzt Oberteil und Hose und umgekehrt', () => {
    let s = applySelection({ tops: 't1', bottoms: 'b1', shoes: 's1' }, g('d1', 'dresses'));
    expect(s).toEqual({ dresses: 'd1', shoes: 's1' });
    s = applySelection(s, g('t2', 'tops'));
    expect(s).toEqual({ tops: 't2', shoes: 's1' });
  });

  it('selectionFromIds ignoriert unbekannte IDs; selectionIds liefert Zeichenreihenfolge', () => {
    const s = selectionFromIds(['o1', 'x', 't1', 's1', 'b1'], all);
    expect(selectionIds(s)).toEqual(['s1', 'b1', 't1', 'o1']);
  });

  it('cycle läuft um', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(cycle(list, 'c', 1)?.id).toBe('a');
    expect(cycle(list, 'a', -1)?.id).toBe('c');
    expect(cycle(list, undefined, 1)?.id).toBe('a');
    expect(cycle([], 'a', 1)).toBeUndefined();
  });

  it('shuffleFill füllt nur leere Slots und mischt nie Kleid mit Oberteil/Hose', () => {
    for (let i = 0; i < 50; i++) {
      const s = shuffleFill({ tops: 't2' }, all);
      expect(s.tops).toBe('t2');
      expect(s.bottoms).toBe('b1');
      expect(s.dresses).toBeUndefined();
      expect(s.shoes).toBe('s1');
      const free = shuffleFill({}, all);
      expect(!!free.dresses).toBe(!free.tops && !free.bottoms);
    }
    expect(shuffleFill({}, [g('d1', 'dresses')], () => 0.9)).toEqual({ dresses: 'd1' });
  });
});

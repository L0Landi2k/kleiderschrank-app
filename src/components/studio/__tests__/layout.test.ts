import { describe, expect, it } from '@jest/globals';

import type { BodyAnchors } from '@/domain/types';

import {
  fittedTarget,
  type FittedBox,
  anchorsForContain,
  layerOrderFor,
  tuckedOrder,
  tuckLine,
  tuckSpan,
  accessorySpot,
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
  zoneCategory,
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

describe('accessorySpot und Platzierung von Schmuck', () => {
  it('erkennt die Körperstelle aus Art und Name', () => {
    expect(accessorySpot('Baskenmütze')).toBe('head');
    expect(accessorySpot('Halskette Gold')).toBe('neck');
    expect(accessorySpot('Armbanduhr')).toBe('wrist');
    expect(accessorySpot('Ohrringe')).toBe('ear');
    expect(accessorySpot('Ring Silber')).toBe('hand');
    expect(accessorySpot('Sonnenbrille')).toBe('face');
    expect(accessorySpot('Ledergürtel')).toBe('waist');
    expect(accessorySpot('Handtasche')).toBe('bag');
    expect(accessorySpot(undefined)).toBe('head');
  });
  it('setzt Kette, Uhr und Mütze an verschiedene Stellen', () => {
    const hat = defaultPlacement('accessories', 1.3, A, DEFAULT_CANVAS_ASPECT, 'Mütze');
    const chain = defaultPlacement('accessories', 1, A, DEFAULT_CANVAS_ASPECT, 'Halskette');
    const watch = defaultPlacement('accessories', 1, A, DEFAULT_CANVAS_ASPECT, 'Armbanduhr');
    expect(hat.y).toBeLessThan(A.shoulderY);
    expect(chain.y).toBeGreaterThan(hat.y);
    expect(chain.y).toBeLessThan(A.waistY);
    expect(chain.x).toBeCloseTo(A.centerX);
    expect(watch.x).toBeGreaterThan(A.centerX + A.shoulderWidth * 0.5);
    expect(Math.abs(watch.y - A.hipY)).toBeLessThan(0.08);
    expect(watch.width).toBeLessThan(chain.width);
  });
});

describe('zoneCategory', () => {
  it('ordnet Höhen den Körperzonen zu', () => {
    expect(zoneCategory(0.02, A)).toBe('accessories');
    expect(zoneCategory((A.shoulderY + A.hipY) / 2, A)).toBe('tops');
    expect(zoneCategory((A.hipY + A.kneeY) / 2, A)).toBe('bottoms');
    expect(zoneCategory(0.99, A)).toBe('shoes');
  });
  it('wechselt mit Kleid auf dem Mannequin das Kleid', () => {
    expect(zoneCategory((A.shoulderY + A.hipY) / 2, A, { dresses: 'x' })).toBe('dresses');
    expect(zoneCategory((A.hipY + A.kneeY) / 2, A, { dresses: 'x' })).toBe('dresses');
  });
});

describe('Ebenen und Einpassen', () => {
  const g = (subcategory: string, fit: 'slim' | 'regular' = 'regular') => ({ name: subcategory, subcategory, fit });

  it('Standard: Schuhe unter der Hose, Jacke über dem Oberteil', () => {
    const order = layerOrderFor({ shoes: g('Sneaker'), bottoms: g('Jeans'), tops: g('T-Shirt'), outerwear: g('Jacke') });
    expect(order.indexOf('shoes')).toBeLessThan(order.indexOf('bottoms'));
    expect(order.indexOf('bottoms')).toBeLessThan(order.indexOf('tops'));
    expect(order.indexOf('tops')).toBeLessThan(order.indexOf('outerwear'));
  });

  it('Stiefel über enger Hose, Halskette unter der Jacke', () => {
    const order = layerOrderFor({ shoes: g('Stiefel'), bottoms: g('Skinny Jeans'), accessories: g('Halskette'), outerwear: g('Mantel') });
    expect(order.indexOf('shoes')).toBeGreaterThan(order.indexOf('bottoms'));
    expect(order.indexOf('accessories')).toBeLessThan(order.indexOf('outerwear'));
    // Schal bleibt obenauf
    const scarf = layerOrderFor({ accessories: g('Schal'), outerwear: g('Mantel') });
    expect(scarf.indexOf('accessories')).toBeGreaterThan(scarf.indexOf('outerwear'));
  });

  it('anchorsForContain: schmales Foto wird ohne Beschnitt eingepasst', () => {
    const narrow = anchorsForContain({ ...A, centerX: 0.5, shoulderWidth: 0.4, shoulderY: 0.2 }, 0.35, 0.42);
    expect(narrow.shoulderY).toBe(0.2);
    expect(narrow.shoulderWidth).toBeCloseTo(0.4 * (0.35 / 0.42));
    const wide = anchorsForContain({ ...A, shoulderY: 0 }, 1, 0.5);
    expect(wide.shoulderY).toBeCloseTo(0.25);
  });
});

describe('fittedTarget', () => {
  const layers: FittedBox[] = [
    { category: 'tops', box: [0.3, 0.2, 0.7, 0.5] },
    { category: 'outerwear', box: [0.25, 0.18, 0.75, 0.55] },
    { category: 'bottoms', box: [0.33, 0.42, 0.67, 0.92] },
    { category: 'shoes', box: [0.38, 0.88, 0.62, 0.96] },
  ];
  const worn = { tops: 1, outerwear: 1, bottoms: 1, shoes: 1 };

  it('nimmt das kleinste Teil unter dem Finger (Schuhe vor Hose)', () => {
    expect(fittedTarget(0.5, 0.9, layers, worn, 'bottoms')).toBe('shoes');
    expect(fittedTarget(0.5, 0.7, layers, worn, 'tops')).toBe('bottoms');
  });

  it('Jacke über dem Oberteil zählt, außer das Oberteil ist ausgewählt', () => {
    expect(fittedTarget(0.5, 0.3, layers, worn, 'bottoms')).toBe('outerwear');
    expect(fittedTarget(0.5, 0.3, layers, worn, 'tops')).toBe('tops');
  });

  it('neben dem Körper entscheidet die Höhe', () => {
    expect(fittedTarget(0.05, 0.05, layers, worn, 'tops')).toBe('accessories');
    expect(fittedTarget(0.05, 0.3, [], {}, 'tops')).toBe('tops');
    expect(fittedTarget(0.05, 0.7, [], { dresses: 1 }, 'tops')).toBe('dresses');
    expect(fittedTarget(0.95, 0.95, [], {}, 'tops')).toBe('shoes');
  });
});

describe('Schmuck im Studio', () => {
  const g = (name: string) => ({ name, subcategory: name, fit: 'regular' as const });

  it('Kette und Uhr unter der Jacke, Ohrringe obenauf', () => {
    const neck = layerOrderFor({ jewelry: g('Halskette'), outerwear: g('Mantel'), tops: g('Pullover') });
    expect(neck.indexOf('jewelry')).toBeLessThan(neck.indexOf('outerwear'));
    expect(neck.indexOf('jewelry')).toBeGreaterThan(neck.indexOf('tops'));
    const ear = layerOrderFor({ jewelry: g('Creolen Ohrringe'), outerwear: g('Mantel') });
    expect(ear.indexOf('jewelry')).toBeGreaterThan(ear.indexOf('outerwear'));
  });

  it('Tippen am Kopf wählt Schmuck, wenn nur Schmuck getragen wird', () => {
    expect(fittedTarget(0.5, 0.08, [], { jewelry: 1 }, 'tops')).toBe('jewelry');
    expect(fittedTarget(0.5, 0.08, [], { jewelry: 1, accessories: 1 }, 'tops')).toBe('accessories');
  });

  it('Zufallsmix füllt auch Schmuck', () => {
    const next = shuffleFill({}, [
      { id: 't', category: 'tops' },
      { id: 'b', category: 'bottoms' },
      { id: 'j', category: 'jewelry' },
    ], () => 0.9);
    expect(next.jewelry).toBe('j');
  });
});

describe('Reingesteckt im Studio', () => {
  const g = (subcategory: string, fit: 'slim' | 'regular' = 'regular') => ({ name: subcategory, subcategory, fit });
  it('legt das Oberteil direkt unter die Hose, Stiefel bleiben über enger Hose', () => {
    const order = tuckedOrder(layerOrderFor({ shoes: g('Stiefel'), bottoms: g('Skinny Jeans'), tops: g('Bluse') }));
    expect(order.indexOf('tops')).toBeLessThan(order.indexOf('bottoms'));
    expect(order.indexOf('bottoms')).toBeLessThan(order.indexOf('shoes'));
  });
});

describe('Bundlinie', () => {
  it('liegt knapp unter der Oberkante der Hose', () => {
    expect(tuckLine([0.3, 0.5, 0.7, 0.9])).toBeCloseTo(0.514);
    expect(tuckLine([0.3, 0.5, 0.7, 1.2])).toBeCloseTo(0.52);
    // Gemessener Bund liegt unter einzelnen höheren Pixeln (Gürtelschlaufe): Linie knapp darunter.
    expect(tuckLine([0.3, 0.38, 0.7, 0.67], 0.395)).toBeCloseTo(0.4037, 3);
    expect(tuckLine([0.3, 0.38, 0.7, 0.67], 0.9)).toBeCloseTo(0.39);
  });
});

describe('tuckSpan', () => {
  it('nimmt die gemessene Bundbreite, sonst den eingerückten Rahmen', () => {
    expect(tuckSpan([0.3, 0.4, 0.7, 0.9], [0.35, 0.62])).toEqual([0.35, 0.62]);
    const [a, b] = tuckSpan([0.3, 0.4, 0.7, 0.9]);
    expect(a).toBeCloseTo(0.34);
    expect(b).toBeCloseTo(0.66);
  });
});

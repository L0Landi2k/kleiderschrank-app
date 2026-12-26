import { LAYER_ORDER } from '@/domain/catalog';
import type { BodyAnchors, Category, Garment, Placement } from '@/domain/types';

/**
 * Reine Layout-Mathematik des Outfit-Studios (ohne React/Expo).
 *
 * Koordinaten: alles normiert auf die Canvas. x und width relativ zur
 * Canvas-Breite, y relativ zur Canvas-Höhe (y wächst nach unten).
 */

/** Abstand, aus dem das nächste Teil beim Wischen hereinschaut (Anteil der Canvas-Breite). */
export const PEEK_OFFSET = 0.9;

/** Seitenverhältnis (Breite/Höhe) der Canvas mit dem eingebauten Mannequin. */
export const DEFAULT_CANVAS_ASPECT = 9 / 16;

/** Ankerpunkte des eingebauten Mannequins (passend zu DefaultMannequin.tsx, viewBox 360×640). */
export const DEFAULT_ANCHORS: BodyAnchors = {
  shoulderY: 136 / 640,
  waistY: 250 / 640,
  hipY: 308 / 640,
  kneeY: 455 / 640,
  ankleY: 585 / 640,
  centerX: 0.5,
  shoulderWidth: 120 / 360,
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Hüftbreite, abgeleitet aus der Schulterbreite. */
export function hipWidthOf(anchors: BodyAnchors): number {
  return anchors.shoulderWidth * 0.95;
}

/** Höhe eines Teils in Canvas-Höhen, wenn es `width` Canvas-Breiten breit ist. */
export function placementHeight(width: number, aspect: number, canvasAspect = DEFAULT_CANVAS_ASPECT): number {
  return (width / Math.max(0.05, aspect)) * canvasAspect;
}

/**
 * Standard-Platzierung eines Teils auf dem Körper.
 *
 * Grundregel: Die BREITE kommt vom Körper (je Kategorie ein Vielfaches der
 * Schulter- bzw. Hüftbreite), die Höhe folgt aus dem Seitenverhältnis des
 * freigestellten Bildes, und das Teil hängt an der passenden Körperlinie
 * (Oberkante an Schulter/Taille, Sohle an der Fußlinie).
 *
 * Innerhalb eines engen Korridors wird die Breite so gewählt, dass die Länge
 * plausibel wird: ein Pullover mit ausgebreiteten Ärmeln (sehr breites Bild)
 * wird breiter angesetzt als ein ärmelloses Top, eine weite Hose breiter als
 * eine Skinny Jeans. Die Grenzen des Korridors bleiben körperbezogen.
 */
/**
 * Körperzone für eine Höhe auf der Canvas (0 = oben): bestimmt, welche Kategorie
 * ein Wisch neben dem Körper oder auf einem leeren Bereich wechselt.
 */
export function zoneCategory(y: number, anchors: BodyAnchors, worn: Partial<Record<Category, unknown>> = {}): Category {
  const torso = Math.max(0.05, anchors.hipY - anchors.shoulderY);
  if (y < anchors.shoulderY - torso * 0.15) return worn.jewelry && !worn.accessories ? 'jewelry' : 'accessories';
  if (y < anchors.hipY) return worn.dresses ? 'dresses' : 'tops';
  const shoeLine = anchors.ankleY - (anchors.ankleY - anchors.kneeY) * 0.35;
  if (y < shoeLine) return worn.dresses && !worn.bottoms && y < anchors.kneeY ? 'dresses' : 'bottoms';
  return 'shoes';
}

/** Wo ein Accessoire am Körper sitzt. */
export type AccessorySpot = 'head' | 'face' | 'ear' | 'neck' | 'waist' | 'wrist' | 'hand' | 'bag';

const SPOT_RULES: [AccessorySpot, RegExp][] = [
  ['face', /brille/i],
  ['ear', /ohrring|ohrstecker|creole|ohrhänger/i],
  ['wrist', /uhr|armband|armreif|armkette|bracelet/i],
  ['neck', /kette|collier|anhänger|choker|schal|tuch|krawatte|fliege/i],
  ['waist', /gürtel/i],
  ['hand', /ring\b|handschuh/i],
  ['bag', /tasche|clutch|rucksack|shopper|beutel|bag\b/i],
];

/** Leitet aus Art und Name ab, wo ein Accessoire sitzt (Standard: Kopf, z. B. Mützen und Hüte). */
export function accessorySpot(hint: string | undefined): AccessorySpot {
  if (!hint) return 'head';
  // „Ohrring“ enthält „ring“, „Armbanduhr“ enthält „uhr“: Reihenfolge der Regeln beachten.
  for (const [spot, pattern] of SPOT_RULES) if (pattern.test(hint)) return spot;
  return 'head';
}

export function defaultPlacement(
  category: Category,
  aspect: number,
  anchors: BodyAnchors = DEFAULT_ANCHORS,
  canvasAspect: number = DEFAULT_CANVAS_ASPECT,
  /** Art und Name des Teils; bestimmt bei Accessoires die Körperstelle. */
  hint?: string,
): Placement {
  const a = clamp(Number.isFinite(aspect) && aspect > 0 ? aspect : 1, 0.2, 4);
  const sw = anchors.shoulderWidth;
  const hw = hipWidthOf(anchors);
  const torso = Math.max(0.05, anchors.hipY - anchors.shoulderY);
  /** Breite (in Canvas-Breiten), bei der das Teil `h` Canvas-Höhen hoch wäre. */
  const widthForHeight = (h: number) => (h * a) / canvasAspect;
  const heightOf = (w: number) => placementHeight(w, a, canvasAspect);

  let width: number;
  let top: number;
  let centerX = anchors.centerX;

  switch (category) {
    case 'tops':
    case 'outerwear': {
      const scale = category === 'outerwear' ? 1.12 : 1;
      // Kragen sitzt etwas über der Schulterlinie, Saum knapp unter der Hüfte.
      width = clamp(widthForHeight(torso * 1.22), sw * 1.15, sw * 2.3) * scale;
      top = anchors.shoulderY - torso * (category === 'outerwear' ? 0.15 : 0.12);
      break;
    }
    case 'dresses': {
      top = anchors.shoulderY - torso * 0.1;
      width = clamp(widthForHeight(anchors.kneeY - top), sw * 1.2, sw * 2.2);
      break;
    }
    case 'bottoms': {
      top = anchors.waistY - torso * 0.03;
      // Hosen reichen bis zum Knöchel; Röcke/Shorts (breites Bild) stoßen an die
      // Obergrenze der Breite und werden dadurch automatisch kürzer.
      width = clamp(widthForHeight(anchors.ankleY - top), hw * 1.05, hw * 1.6);
      break;
    }
    case 'shoes': {
      // Hohe Bilder (Stiefel) schmaler, flache Schuhe breiter.
      width = hw * clamp(0.5 + 0.22 * a, 0.6, 0.85);
      // Sohlenlinie etwas unter dem Knöchel.
      const sole = Math.min(0.995, anchors.ankleY + (anchors.ankleY - anchors.kneeY) * 0.2);
      top = sole - heightOf(width);
      break;
    }
    case 'bags':
    case 'jewelry':
    case 'accessories':
    default: {
      const head = Math.max(0.03, anchors.waistY - anchors.shoulderY);
      const centerAt = (y: number) => y - heightOf(width) / 2;
      const spot = category === 'bags' ? 'bag' : accessorySpot(hint);
      // Schmuck ohne erkennbare Stelle (z. B. „Collier“-Varianten) sitzt am Hals, nie auf dem Kopf.
      switch (category === 'jewelry' && spot === 'head' ? 'neck' : spot) {
        case 'face':
          width = sw * 0.42;
          top = centerAt(anchors.shoulderY - head * 0.62);
          break;
        case 'ear':
          width = sw * 0.14;
          centerX += sw * 0.2;
          top = centerAt(anchors.shoulderY - head * 0.5);
          break;
        case 'neck':
          // Kette/Schal: unter dem Kinn auf dem oberen Brustbereich.
          width = sw * 0.5;
          top = anchors.shoulderY - head * 0.12;
          break;
        case 'waist':
          width = hw * 1.05;
          top = centerAt(anchors.waistY + torso * 0.04);
          break;
        case 'wrist':
          // Handgelenk: seitlich auf Hüfthöhe.
          width = sw * 0.2;
          centerX += sw * 0.78;
          top = centerAt(anchors.hipY + torso * 0.02);
          break;
        case 'hand':
          width = sw * 0.12;
          centerX += sw * 0.8;
          top = centerAt(anchors.hipY + torso * 0.2);
          break;
        case 'bag':
          width = sw * 0.75;
          centerX -= sw * 0.95;
          top = anchors.hipY - torso * 0.05;
          break;
        default:
          // Kopfbedeckung: Mittelpunkt etwa am Scheitel.
          width = sw * 0.62;
          top = centerAt(anchors.shoulderY - head * 0.82);
      }
      break;
    }
  }

  width = clamp(width, 0.05, 1.2);
  const height = heightOf(width);
  // Nie (nennenswert) aus der Canvas herausragen.
  top = clamp(top, 0, Math.max(0, 1 - height));
  return {
    x: clamp(centerX, width / 2, Math.max(width / 2, 1 - width / 2)),
    y: top + height / 2,
    width,
  };
}

/**
 * Rechnet Ankerpunkte, die auf das Foto normiert sind, auf die Canvas um,
 * wenn das Foto mit „cover“ (mittig beschnitten) in einer Canvas mit anderem
 * Seitenverhältnis liegt.
 */
export function anchorsForCanvas(anchors: BodyAnchors, photoAspect: number, canvasAspect: number): BodyAnchors {
  if (!(photoAspect > 0) || !(canvasAspect > 0) || Math.abs(photoAspect - canvasAspect) < 0.001) return anchors;
  if (photoAspect > canvasAspect) {
    // Foto ist breiter: links/rechts beschnitten.
    const visible = canvasAspect / photoAspect;
    return {
      ...anchors,
      centerX: (anchors.centerX - 0.5) / visible + 0.5,
      shoulderWidth: anchors.shoulderWidth / visible,
    };
  }
  // Foto ist höher: oben/unten beschnitten.
  const visible = photoAspect / canvasAspect;
  const mapY = (y: number) => (y - 0.5) / visible + 0.5;
  return {
    ...anchors,
    shoulderY: mapY(anchors.shoulderY),
    waistY: mapY(anchors.waistY),
    hipY: mapY(anchors.hipY),
    kneeY: mapY(anchors.kneeY),
    ankleY: mapY(anchors.ankleY),
  };
}

/**
 * Wie `anchorsForCanvas`, aber für ein Foto, das vollständig („contain“) in der
 * Canvas liegt: nichts wird abgeschnitten, das Foto wird mittig eingepasst.
 */
export function anchorsForContain(anchors: BodyAnchors, photoAspect: number, canvasAspect: number): BodyAnchors {
  if (!(photoAspect > 0) || !(canvasAspect > 0) || Math.abs(photoAspect - canvasAspect) < 0.001) return anchors;
  if (photoAspect < canvasAspect) {
    // Foto ist schmaler: volle Höhe, links/rechts Rand.
    const share = photoAspect / canvasAspect;
    return { ...anchors, centerX: (anchors.centerX - 0.5) * share + 0.5, shoulderWidth: anchors.shoulderWidth * share };
  }
  // Foto ist breiter: volle Breite, oben/unten Rand.
  const share = canvasAspect / photoAspect;
  const mapY = (y: number) => (y - 0.5) * share + 0.5;
  return {
    ...anchors,
    shoulderY: mapY(anchors.shoulderY),
    waistY: mapY(anchors.waistY),
    hipY: mapY(anchors.hipY),
    kneeY: mapY(anchors.kneeY),
    ankleY: mapY(anchors.ankleY),
  };
}

/** Teile, die eng am Bein sitzen (Stiefel werden darüber getragen). */
// Deutsch plus die gängigen Wörter der anderen App-Sprachen (Art und Name kommen in der App-Sprache).
const SLIM_LEG = /skinny|legging|slim|jegging|treggings|röhre|strumpfhose|tights|collant|medias|calze|panty|rajstop|meia-calça|külotlu/i;
const BOOT = /stiefel|boot|overknee|botte|bota|stival|laars|laarz|kozak|botki|çizme|bot\b/i;
/** Schmuck am Hals liegt unter Jacke und Mantel, Schal und Tuch darüber. */
const NECK_JEWELRY = /kette|collier|anhänger|choker|necklace|pendant|collana|ciondolo|collar|colgante|ketting|hanger|naszyjnik|wisior|colar|pingente|kolye/i;

/**
 * Stapelreihenfolge der Ebenen (unten → oben), wie man sich anzieht:
 * Schuhe, Hose, Kleid, Oberteil, Jacke, Accessoires. Ausnahmen:
 *  - Stiefel über einer engen Hose (Hose steckt im Stiefel),
 *  - Halsschmuck und Gürtel unter der Jacke (Schal, Tasche, Hut bleiben obenauf).
 */
export function layerOrderFor(garments: Partial<Record<Category, Pick<Garment, 'name' | 'subcategory' | 'fit'>>>): Category[] {
  const order: Category[] = [...LAYER_ORDER];
  const text = (g?: Pick<Garment, 'name' | 'subcategory'>) => (g ? `${g.subcategory} ${g.name}` : '');
  const move = (category: Category, above: Category) => {
    order.splice(order.indexOf(category), 1);
    order.splice(order.indexOf(above) + 1, 0, category);
  };
  const { shoes, bottoms, accessories, outerwear, jewelry } = garments;
  if (shoes && bottoms && BOOT.test(text(shoes)) && (SLIM_LEG.test(text(bottoms)) || bottoms.fit === 'slim')) move('shoes', 'bottoms');
  if (accessories && outerwear) {
    const spot = accessorySpot(text(accessories));
    if ((spot === 'neck' && NECK_JEWELRY.test(text(accessories))) || spot === 'waist') {
      order.splice(order.indexOf('accessories'), 1);
      order.splice(order.indexOf('outerwear'), 0, 'accessories');
    }
  }
  // Kette und Uhr liegen unter Jacke und Mantel; Ohrringe bleiben obenauf.
  if (jewelry && outerwear && accessorySpot(text(jewelry)) !== 'ear') {
    order.splice(order.indexOf('jewelry'), 1);
    order.splice(order.indexOf('outerwear'), 0, 'jewelry');
  }
  return order;
}

/**
 * Reingesteckt: Das Oberteil endet knapp unter der Oberkante der Hose (Bund liegt darüber und verdeckt die
 * Kante). Alle Ebenen sind deckungsgleich zum Basisbild, die Oberkante der Hosen-Ebene ist also der Bund.
 */
export function tuckLine(bottomsBox: readonly [number, number, number, number], waist?: number): number {
  const [, y0, , y1] = bottomsBox;
  // Gemessener Bund (neuere Ebenen): knapp darunter, damit kein Streifen Haut zwischen Oberteil und Bund bleibt.
  if (waist != null && waist >= y0 && waist < y1) return waist + Math.min(0.012, (y1 - y0) * 0.03);
  return y0 + Math.min(0.02, (y1 - y0) * 0.035);
}

/**
 * Breite, in der ein reingestecktes Oberteil am Bund endet (normiert). Außerhalb (Ärmel, Manschetten neben
 * der Hüfte) bleibt es sichtbar. Ohne gemessenen Bund: Rahmen der Hose etwas eingerückt.
 */
export function tuckSpan(bottomsBox: readonly [number, number, number, number], waistSpan?: readonly [number, number]): [number, number] {
  if (waistSpan && waistSpan[1] > waistSpan[0]) return [waistSpan[0], waistSpan[1]];
  const [x0, , x1] = bottomsBox;
  const inset = (x1 - x0) * 0.1;
  return [x0 + inset, x1 - inset];
}

/** Oberteil direkt unter die Hose legen (Stiefel über enger Hose bleiben, wo sie sind). */
export function tuckedOrder(order: Category[]): Category[] {
  const next: Category[] = order.filter((c) => c !== 'tops');
  next.splice(next.indexOf('bottoms'), 0, 'tops');
  return next;
}

/** Seitenverhältnis der Canvas für ein eigenes Foto (extreme Formate werden begrenzt). */
export function canvasAspectFor(photoAspect: number | undefined): number {
  if (!photoAspect || !(photoAspect > 0)) return DEFAULT_CANVAS_ASPECT;
  return clamp(photoAspect, 0.42, 0.85);
}

/** Größte Canvas mit Seitenverhältnis `aspect`, die in die verfügbare Fläche passt. */
export function fitCanvas(availableWidth: number, availableHeight: number, aspect: number): { width: number; height: number } {
  if (availableWidth <= 0 || availableHeight <= 0) return { width: 0, height: 0 };
  const width = Math.floor(Math.min(availableWidth, availableHeight * aspect));
  return { width, height: Math.floor(width / aspect) };
}

export interface PixelBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Placement → Pixelrechteck in der Canvas. */
export function placementToBox(p: Placement, aspect: number, canvasWidth: number, canvasHeight: number): PixelBox {
  const width = p.width * canvasWidth;
  const height = width / Math.max(0.05, aspect);
  return { left: p.x * canvasWidth - width / 2, top: p.y * canvasHeight - height / 2, width, height };
}

/** Hält eine frei verschobene/skalierte Platzierung in sinnvollen Grenzen. */
export function clampPlacement(p: Placement): Placement {
  return { x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1), width: clamp(p.width, 0.06, 1.6) };
}

export type Selection = Partial<Record<Category, string>>;

/**
 * Legt ein Teil in seinen Slot. Ein Kleid ersetzt Oberteil und Hose/Rock,
 * Oberteil oder Hose/Rock ersetzen das Kleid.
 */
export function applySelection(selection: Selection, garment: Pick<Garment, 'id' | 'category'>): Selection {
  const next: Selection = { ...selection, [garment.category]: garment.id };
  if (garment.category === 'dresses') {
    delete next.tops;
    delete next.bottoms;
  } else if (garment.category === 'tops' || garment.category === 'bottoms') {
    delete next.dresses;
  }
  return next;
}

/** Kategorien, deren Platz ein Teil am Körper einnimmt (Kleid statt Oberteil und Hose, und umgekehrt). */
function placesOf(category: Category): Category[] {
  if (category === 'dresses') return ['dresses', 'tops', 'bottoms'];
  if (category === 'tops' || category === 'bottoms') return [category, 'dresses'];
  return [category];
}

/**
 * Was das Modell trägt, solange neue Teile noch angepasst werden: Das bisherige Teil bleibt an, bis das neue fertig
 * ist, statt dass die Basiskleidung zu sehen ist (Andreas, 26.12.2026). `shown` = zuletzt gezeigte Teile,
 * `wanted` = aktuelle Auswahl, `ready` = Ebene ist da. Abgelegte Teile verschwinden sofort.
 */
export function wornWhileFitting<T extends { id: string }>(
  shown: Partial<Record<Category, T>>,
  wanted: Partial<Record<Category, T>>,
  ready: (g: T) => boolean,
): Partial<Record<Category, T>> {
  const out: Partial<Record<Category, T>> = {};
  const entries = Object.entries(wanted) as [Category, T][];
  for (const [category, g] of entries) if (ready(g)) out[category] = g;
  for (const [category, g] of entries) {
    if (ready(g)) continue;
    for (const place of placesOf(category)) {
      const old = shown[place];
      if (old && ready(old) && !out[place] && (place === category || !wanted[place])) out[place] = old;
    }
  }
  // Das alte Kleid bleibt an, bis Oberteil und Hose beide fertig sind (nie Kleid und Hose zugleich).
  if (out.dresses) {
    if (wanted.dresses?.id === out.dresses.id || !wanted.dresses) {
      delete out.tops;
      delete out.bottoms;
    } else if (out.tops || out.bottoms) delete out.dresses;
  }
  return out;
}

/** Baut aus einer ID-Liste (z. B. Routen-Parameter) eine gültige Auswahl. */
export function selectionFromIds(ids: string[], garments: Pick<Garment, 'id' | 'category'>[]): Selection {
  let selection: Selection = {};
  for (const id of ids) {
    const g = garments.find((x) => x.id === id);
    if (g) selection = applySelection(selection, g);
  }
  return selection;
}

/** Gewählte IDs in Zeichenreihenfolge (unten zuerst). */
export function selectionIds(selection: Selection): string[] {
  return LAYER_ORDER.map((c) => selection[c]).filter((id): id is string => !!id);
}

/** Nächstes/vorheriges Element einer Liste, umlaufend. Ohne aktuelles Element: das erste bzw. letzte. */
export function cycle<T extends { id: string }>(list: T[], currentId: string | undefined, dir: 1 | -1): T | undefined {
  if (list.length === 0) return undefined;
  const i = list.findIndex((x) => x.id === currentId);
  if (i < 0) return dir === 1 ? list[0] : list[list.length - 1];
  return list[(i + dir + list.length) % list.length];
}

/** Füllt leere Slots zufällig (Kleid nur, wenn weder Oberteil noch Hose liegt bzw. vorhanden ist). */
export function shuffleFill(
  selection: Selection,
  garments: Pick<Garment, 'id' | 'category'>[],
  random: () => number = Math.random,
): Selection {
  const by = (c: Category) => garments.filter((g) => g.category === c);
  const pick = (c: Category) => {
    const list = by(c);
    return list.length ? list[Math.floor(random() * list.length) % list.length] : undefined;
  };
  let next: Selection = { ...selection };
  const hasSeparates = !!next.tops || !!next.bottoms;
  const canSeparates = by('tops').length > 0 && by('bottoms').length > 0;
  if (!next.dresses) {
    const useDress = !hasSeparates && by('dresses').length > 0 && (!canSeparates || random() < 0.25);
    if (useDress) {
      next = applySelection(next, pick('dresses')!);
    } else {
      for (const c of ['tops', 'bottoms'] as const) {
        const g = next[c] ? undefined : pick(c);
        if (g) next = applySelection(next, g);
      }
    }
  }
  for (const c of ['shoes', 'outerwear', 'bags', 'jewelry', 'accessories'] as const) {
    const g = next[c] ? undefined : pick(c);
    if (g) next = applySelection(next, g);
  }
  return next;
}

/** Sichtbare angepasste Ebene im Studio (normierte Lage im Basisbild). */
export interface FittedBox {
  category: Category;
  box: [number, number, number, number];
}

/**
 * Welche Kategorie ein Wisch/Tipp an dieser Stelle (normiert) meint – für angepasste Ebenen.
 * Das kleinste Teil unter dem Finger gewinnt (Schuhe vor der Hose); liegt eine Jacke über dem
 * Oberteil, zählt die Jacke, außer das Oberteil ist gerade ausgewählt. Daneben entscheidet die Höhe.
 */
export function fittedTarget(
  x: number,
  y: number,
  layers: FittedBox[],
  worn: Partial<Record<Category, unknown>>,
  current: Category,
): Category {
  let hits = layers.filter(({ box: [x0, y0, x1, y1] }) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  if (current !== 'tops' && hits.some((l) => l.category === 'outerwear')) hits = hits.filter((l) => l.category !== 'tops');
  if (hits.length) {
    const area = ({ box: [x0, y0, x1, y1] }: FittedBox) => (x1 - x0) * (y1 - y0);
    return hits.reduce((best, l) => (area(l) < area(best) ? l : best)).category;
  }
  if (y < 0.13) return worn.jewelry && !worn.accessories ? 'jewelry' : 'accessories';
  if (y < 0.47) {
    if (worn.outerwear && current !== 'tops') return 'outerwear';
    return worn.dresses && !worn.tops ? 'dresses' : 'tops';
  }
  if (y < 0.86) return worn.dresses && !worn.bottoms ? 'dresses' : 'bottoms';
  return 'shoes';
}

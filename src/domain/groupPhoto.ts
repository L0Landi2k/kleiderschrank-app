import type { Category } from './types';

/**
 * Mehrere Teile auf einem Foto (z. B. alles aufs Bett gelegt): reine Logik zum Aufbereiten
 * der von der KI gefundenen Rahmen. Die KI liefert normierte Rahmen (0..1, Ursprung links oben).
 */

export interface GroupBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface GroupItem {
  /** Laufende Nummer (1, 2, …) in Lesereihenfolge, wie sie auf dem Foto eingeblendet wird. */
  n: number;
  /** Kurzer Name, z. B. „Schwarzer Blazer“ (in der Sprache der Nutzerin). */
  label: string;
  category: Category;
  box: GroupBox;
  /** Ganz zu sehen (nicht vom Bildrand abgeschnitten, kein Stapel). Sonst zunächst abgewählt. */
  complete: boolean;
}

/** Mehr Teile auf einmal werden nicht übernommen (Kosten, Übersicht). */
export const MAX_GROUP_ITEMS = 12;
/** Kleinere Rahmen (Anteil der Bildfläche) sind meist Fehlerkennungen – außer bei Schmuck. */
const MIN_AREA = 0.004;
const MIN_AREA_JEWELRY = 0.0008;
/** Zwei Rahmen derselben Kategorie, die sich so stark decken, sind dasselbe Teil. */
const SAME_ITEM_IOU = 0.8;

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

export function normalizeBox(b: GroupBox): GroupBox {
  const x0 = clamp01(Math.min(b.x0, b.x1));
  const x1 = clamp01(Math.max(b.x0, b.x1));
  const y0 = clamp01(Math.min(b.y0, b.y1));
  const y1 = clamp01(Math.max(b.y0, b.y1));
  return { x0, y0, x1, y1 };
}

export function boxArea(b: GroupBox): number {
  return Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
}

export function iou(a: GroupBox, b: GroupBox): number {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const inter = ix * iy;
  const union = boxArea(a) + boxArea(b) - inter;
  return union > 0 ? inter / union : 0;
}

export interface RawGroupItem {
  label: string;
  category: Category;
  box: GroupBox;
  complete?: boolean;
}

/**
 * Rahmen säubern: begrenzen, Winziges und Doppeltes entfernen, in Lesereihenfolge bringen
 * (Zeilen von oben nach unten, innerhalb einer Zeile von links nach rechts) und nummerieren.
 */
export function cleanGroupItems(raw: readonly RawGroupItem[]): GroupItem[] {
  const kept: RawGroupItem[] = [];
  for (const item of raw) {
    const box = normalizeBox(item.box);
    const area = boxArea(box);
    if (area < (item.category === 'jewelry' ? MIN_AREA_JEWELRY : MIN_AREA)) continue;
    const label = item.label.trim();
    if (!label) continue;
    const dup = kept.findIndex((k) => k.category === item.category && iou(k.box, box) >= SAME_ITEM_IOU);
    if (dup >= 0) {
      // Den größeren Rahmen behalten (meist der vollständigere).
      if (area > boxArea(kept[dup].box)) kept[dup] = { ...item, label, box };
      continue;
    }
    kept.push({ ...item, label, box });
  }
  const ordered = readingOrder(kept).slice(0, MAX_GROUP_ITEMS);
  return ordered.map((item, i) => ({ n: i + 1, label: item.label, category: item.category, box: item.box, complete: item.complete !== false }));
}

/** Zeilenweise sortieren: Teile, deren Mitte innerhalb einer halben Teilhöhe liegt, bilden eine Zeile. */
function readingOrder<T extends { box: GroupBox }>(items: readonly T[]): T[] {
  const cy = (b: GroupBox) => (b.y0 + b.y1) / 2;
  const cx = (b: GroupBox) => (b.x0 + b.x1) / 2;
  const byTop = [...items].sort((a, b) => cy(a.box) - cy(b.box));
  const rows: T[][] = [];
  for (const item of byTop) {
    const row = rows[rows.length - 1];
    const tolerance = row ? Math.min(...row.map((r) => r.box.y1 - r.box.y0), item.box.y1 - item.box.y0) / 2 : 0;
    if (row && Math.abs(cy(item.box) - cy(row[0].box)) <= tolerance) row.push(item);
    else rows.push([item]);
  }
  return rows.flatMap((row) => row.sort((a, b) => cx(a.box) - cx(b.box)));
}

/**
 * Ausschnitt fürs Herauslösen: Rahmen plus Rand (Ärmel und Kanten schätzt die KI oft knapp),
 * mindestens `minSide` der Bildseite, damit kleine Teile wie Schmuck genug Umgebung behalten.
 */
export function cropRect(box: GroupBox, margin = 0.08, minSide = 0.12): GroupBox {
  const b = normalizeBox(box);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  let x0 = b.x0 - w * margin;
  let x1 = b.x1 + w * margin;
  let y0 = b.y0 - h * margin;
  let y1 = b.y1 + h * margin;
  const grow = (lo: number, hi: number): [number, number] => {
    const size = hi - lo;
    if (size >= minSide) return [lo, hi];
    const pad = (minSide - size) / 2;
    return [lo - pad, hi + pad];
  };
  [x0, x1] = grow(x0, x1);
  [y0, y1] = grow(y0, y1);
  // In das Bild schieben statt abzuschneiden, wo es geht.
  const shift = (lo: number, hi: number): [number, number] => {
    if (lo < 0) return [0, Math.min(1, hi - lo)];
    if (hi > 1) return [Math.max(0, lo - (hi - 1)), 1];
    return [lo, hi];
  };
  [x0, x1] = shift(x0, x1);
  [y0, y1] = shift(y0, y1);
  return { x0, y0, x1, y1 };
}

/** Rahmen in Pixel des Ausgangsbilds (ganze Zahlen, mindestens 1 px). */
export function toPixels(box: GroupBox, width: number, height: number): { originX: number; originY: number; width: number; height: number } {
  const originX = Math.floor(box.x0 * width);
  const originY = Math.floor(box.y0 * height);
  return {
    originX,
    originY,
    width: Math.max(1, Math.min(width - originX, Math.ceil((box.x1 - box.x0) * width))),
    height: Math.max(1, Math.min(height - originY, Math.ceil((box.y1 - box.y0) * height))),
  };
}

import type { Category } from './types';

/**
 * Freistellen eines „angepassten“ Teils (ohne React/Expo, läuft im Freisteller-Worker).
 *
 * Die Bild-KI zieht dem Studio-Modell genau ein Teil an und lässt sonst alles
 * gleich. Was sich gegenüber dem Basisbild verändert hat, ist das Teil. Das
 * Ergebnis liegt deckungsgleich auf dem Basisbild, daher lassen sich mehrere
 * Teile pixelgenau übereinanderlegen.
 */

export interface FitMaskResult {
  /** Deckkraft 0..255 je Pixel (Größe w×h). */
  alpha: Uint8ClampedArray;
  /** Eng umschließender Rahmen in Pixeln [x0, y0, x1, y1) – leer, wenn nichts gefunden wurde. */
  box: [number, number, number, number] | null;
  /** Anteil des Teils an der Körperfläche (Plausibilität). */
  coverage: number;
}

/** Senkrechter Bereich je Kategorie, relativ zur Körperhöhe (0 = Scheitel, 1 = Fußsohle). */
const REGION: Record<Category, [number, number]> = {
  tops: [0.1, 0.68],
  outerwear: [0.1, 1.0],
  dresses: [0.1, 1.0],
  bottoms: [0.36, 1.0],
  shoes: [0.84, 1.03],
  accessories: [-0.05, 1.03],
};

/** Ab diesem Farbabstand (RGB, geglättet) gilt ein Pixel als verändert. */
const DIFF_THRESHOLD = 30;
/** Abstand zur Hintergrundfarbe, ab dem ein Pixel zur Person gehört. */
const PERSON_THRESHOLD = 16;

type Rgba = Uint8ClampedArray | Uint8Array;

/** Kastenweichzeichner (getrennt, Radius r) auf den RGB-Kanälen; liefert Float32 RGB. */
function blurRgb(src: Rgba, w: number, h: number, r: number): Float32Array {
  const n = w * h;
  const tmp = new Float32Array(n * 3);
  const out = new Float32Array(n * 3);
  const span = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[(y * w + Math.min(w - 1, Math.max(0, x))) * 4 + c];
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 3 + c] = acc / span;
        const add = Math.min(w - 1, x + r + 1);
        const sub = Math.max(0, x - r);
        acc += src[(y * w + add) * 4 + c] - src[(y * w + sub) * 4 + c];
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[(Math.min(h - 1, Math.max(0, y)) * w + x) * 3 + c];
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * 3 + c] = acc / span;
        const add = Math.min(h - 1, y + r + 1);
        const sub = Math.max(0, y - r);
        acc += tmp[(add * w + x) * 3 + c] - tmp[(sub * w + x) * 3 + c];
      }
    }
  }
  return out;
}

/** Hintergrundfarbe je Zeile aus den Bildrändern (Studiohintergrund hat oft einen Verlauf). */
function rowBackground(img: Float32Array, w: number, h: number): Float32Array {
  const m = Math.max(4, Math.round(w * 0.06));
  const bg = new Float32Array(h * 3);
  for (let y = 0; y < h; y++) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let x = 0; x < m; x++) {
      for (const xx of [x, w - 1 - x]) {
        const i = (y * w + xx) * 3;
        r += img[i];
        g += img[i + 1];
        b += img[i + 2];
      }
    }
    bg[y * 3] = r / (2 * m);
    bg[y * 3 + 1] = g / (2 * m);
    bg[y * 3 + 2] = b / (2 * m);
  }
  return bg;
}

function distToBg(img: Float32Array, bg: Float32Array, w: number, h: number): Float32Array {
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      d[i] = Math.hypot(img[i * 3] - bg[y * 3], img[i * 3 + 1] - bg[y * 3 + 1], img[i * 3 + 2] - bg[y * 3 + 2]);
    }
  }
  return d;
}

/** Maximum (dilate) bzw. Minimum (erode) über ein Quadrat mit Radius r, getrennt gerechnet. */
function morph(mask: Uint8Array, w: number, h: number, r: number, dilate: boolean): Uint8Array {
  if (r <= 0) return mask.slice();
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  const hit = dilate ? 1 : 0;
  // Zeilen: laufender Zähler der gesetzten Pixel im Fenster
  for (let y = 0; y < h; y++) {
    let count = 0;
    const row = y * w;
    for (let x = 0; x <= Math.min(w - 1, r); x++) count += mask[row + x];
    for (let x = 0; x < w; x++) {
      const window = Math.min(w - 1, x + r) - Math.max(0, x - r) + 1;
      tmp[row + x] = dilate ? (count > 0 ? 1 : 0) : count === window ? 1 : 0;
      if (x + r + 1 < w) count += mask[row + x + r + 1];
      if (x - r >= 0) count -= mask[row + x - r];
    }
  }
  for (let x = 0; x < w; x++) {
    let count = 0;
    for (let y = 0; y <= Math.min(h - 1, r); y++) count += tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      const window = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1;
      out[y * w + x] = dilate ? (count > 0 ? hit : 0) : count === window ? 1 : 0;
      if (y + r + 1 < h) count += tmp[(y + r + 1) * w + x];
      if (y - r >= 0) count -= tmp[(y - r) * w + x];
    }
  }
  return out;
}

const open = (m: Uint8Array, w: number, h: number, r: number) => morph(morph(m, w, h, r, false), w, h, r, true);
const close = (m: Uint8Array, w: number, h: number, r: number) => morph(morph(m, w, h, r, true), w, h, r, false);

/** Behält zusammenhängende Flächen ab `minShare` der größten. */
function keepLarge(mask: Uint8Array, w: number, h: number, minShare: number): Uint8Array {
  const labels = new Int32Array(w * h);
  const sizes: number[] = [0];
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || labels[i]) continue;
    const id = sizes.length;
    let size = 0;
    labels[i] = id;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0 && mask[p - 1] && !labels[p - 1]) (labels[p - 1] = id), stack.push(p - 1);
      if (x < w - 1 && mask[p + 1] && !labels[p + 1]) (labels[p + 1] = id), stack.push(p + 1);
      if (y > 0 && mask[p - w] && !labels[p - w]) (labels[p - w] = id), stack.push(p - w);
      if (y < h - 1 && mask[p + w] && !labels[p + w]) (labels[p + w] = id), stack.push(p + w);
    }
    sizes.push(size);
  }
  const largest = Math.max(0, ...sizes);
  const out = new Uint8Array(w * h);
  if (!largest) return out;
  for (let i = 0; i < mask.length; i++) if (labels[i] && sizes[labels[i]] >= largest * minShare) out[i] = 1;
  return out;
}

/** Oberste und unterste Zeile der Person im Basisbild. */
function bodyExtent(person: Uint8Array, w: number, h: number): [number, number] {
  const minRow = Math.max(3, Math.round(w * 0.01));
  let top = 0;
  let bottom = h - 1;
  const rowCount = (y: number) => {
    let n = 0;
    for (let x = 0; x < w; x++) n += person[y * w + x];
    return n;
  };
  while (top < h - 1 && rowCount(top) < minRow) top++;
  while (bottom > top && rowCount(bottom) < minRow) bottom--;
  return [top, bottom];
}

/**
 * Maske des angezogenen Teils: Pixel, die sich gegenüber dem Basisbild verändert haben,
 * begrenzt auf die Umgebung der Person und den Körperbereich der Kategorie.
 * `base` und `dressed` sind RGBA-Daten gleicher Größe.
 */
export function fitMask(base: Rgba, dressed: Rgba, w: number, h: number, category: Category): FitMaskResult {
  const scale = Math.max(1, Math.round(Math.max(w, h) / 700));
  const B = blurRgb(base, w, h, 2 * scale);
  const D = blurRgb(dressed, w, h, 2 * scale);
  const baseBg = distToBg(B, rowBackground(B, w, h), w, h);
  const dressedBg = distToBg(D, rowBackground(D, w, h), w, h);

  let person: Uint8Array = new Uint8Array(w * h);
  for (let i = 0; i < person.length; i++) person[i] = baseBg[i] > PERSON_THRESHOLD ? 1 : 0;
  person = open(person, w, h, 2 * scale);
  const [top, bottom] = bodyExtent(person, w, h);
  const bodyH = Math.max(1, bottom - top);
  const [r0, r1] = REGION[category];
  const y0 = Math.max(0, Math.floor(top + r0 * bodyH));
  const y1 = Math.min(h, Math.ceil(top + r1 * bodyH));

  const near = morph(person, w, h, 4 * scale, true);
  const around = morph(person, w, h, 30 * scale, true);

  let mask: Uint8Array = new Uint8Array(w * h);
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!around[i]) continue;
      // Neue Flächen neben dem Körper (z. B. weite Ärmel) zählen nur, wenn sie sich vom Hintergrund abheben.
      if (!near[i] && dressedBg[i] <= PERSON_THRESHOLD) continue;
      const d = Math.hypot(D[i * 3] - B[i * 3], D[i * 3 + 1] - B[i * 3 + 1], D[i * 3 + 2] - B[i * 3 + 2]);
      if (d > DIFF_THRESHOLD) mask[i] = 1;
    }
  }
  mask = open(mask, w, h, 3 * scale);
  mask = close(mask, w, h, 4 * scale);
  mask = keepLarge(mask, w, h, 0.15);
  // Saum ergänzen: Wo im Basisbild Körper war, im angezogenen Bild aber Hintergrund ist
  // (das Teil sitzt schmaler als der Körper), wird der Hintergrund mit übernommen.
  // Sonst schaut beim Übereinanderlegen ein Rand der Basiskleidung heraus.
  const ring = morph(mask, w, h, 8 * scale, true);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] && ring[i] && person[i] && dressedBg[i] <= PERSON_THRESHOLD) mask[i] = 1;
  }

  let count = 0;
  let personCount = 0;
  let bx0 = w;
  let by0 = h;
  let bx1 = -1;
  let by1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      personCount += person[i];
      if (!mask[i]) continue;
      count++;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  }

  // Weiche Kante (1 px Übergang).
  const alpha = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      const edge =
        (x > 0 && !mask[i - 1]) || (x < w - 1 && !mask[i + 1]) || (y > 0 && !mask[i - w]) || (y < h - 1 && !mask[i + w]);
      alpha[i] = edge ? 140 : 255;
    }
  }
  return {
    alpha,
    box: count ? [bx0, by0, bx1 + 1, by1 + 1] : null,
    coverage: personCount ? count / personCount : 0,
  };
}

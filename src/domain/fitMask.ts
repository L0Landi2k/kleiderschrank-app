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
  /**
   * false, wenn die Maske nicht zum Bild passt (z. B. Teil nur teilweise erkannt).
   * Dann lieber keine Ebene zeigen als eine löchrige.
   */
  reliable: boolean;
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
  bags: [0.1, 1.0],
  jewelry: [-0.05, 0.75],
  accessories: [-0.05, 1.03],
};

/**
 * Mindestgröße einer Ebene als Anteil der Körperfläche. Kleinere Masken gelten als
 * misslungen. Schmuck ist am ganzen Körper winzig (Ohrring, Uhr: rund 0,1 %).
 */
export const MIN_COVERAGE: Record<Category, number> = {
  tops: 0.004,
  bottoms: 0.004,
  dresses: 0.004,
  outerwear: 0.004,
  shoes: 0.004,
  bags: 0.002,
  jewelry: 0.0002,
  accessories: 0.0008,
};

/** Höchstgröße: Mehr ist bei kleinen Teilen nicht das Teil, sondern eine falsche Maske. */
const MAX_COVERAGE: Partial<Record<Category, number>> = { jewelry: 0.03, accessories: 0.25, bags: 0.3 };

/** Feine Teile (Ketten, Ohrringe): kleine Flächen der Maske nicht als Rauschen verwerfen. */
const FINE: Partial<Record<Category, boolean>> = { jewelry: true };

/** Ab diesem Farbabstand (RGB, geglättet) gilt ein Pixel als verändert. */
const DIFF_THRESHOLD = 30;
/** Abstand zur Hintergrundfarbe, ab dem ein Pixel zur Person gehört. */
const PERSON_THRESHOLD = 16;
/** Maskenbild: Grün liegt mindestens so weit über Rot und Blau. */
const MATTE_GREEN = 60;
/** Strengere Schwelle für feine Teile: Nur fast reines Grün gilt als Hintergrund. */
const MATTE_GREEN_FINE = 170;
/** Unterhalb dieses Abstands (geglättet) ist ein Pixel im angezogenen Bild gleich dem Basisbild. */
const SAME_THRESHOLD = 9;
/** Zusammenhängende unveränderte Flächen ab diesem Anteil der Maske gehören nicht zum Teil. */
const SAME_MIN_SHARE = 0.004;
/** Mindestanteil der veränderten Fläche, den die Maske abdecken muss (sonst unzuverlässig). */
const MIN_DIFF_COVERED = 0.6;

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

/** Nur Zusammenhangskomponenten mit mindestens `minSize` Pixeln behalten. */
function keepAbove(mask: Uint8Array, w: number, h: number, minSize: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    const members: number[] = [];
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      members.push(p);
      const x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < mask.length && mask[q] && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    if (members.length >= minSize) for (const p of members) out[p] = 1;
  }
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
 * Maske des angezogenen Teils.
 *
 * Mit Maskenbild (`matte`, empfohlen): Die Bild-KI hat im angezogenen Bild alles außer dem
 * Teil grün eingefärbt. Das trennt das Teil auch dann sauber, wenn es dieselbe Farbe wie
 * Haut oder Basiskleidung hat (Beige, Camel, Creme, Leo-Muster). Farben kommen immer aus
 * dem angezogenen Bild. Zusätzlich fallen große Flächen weg, die exakt dem Basisbild
 * entsprechen (die KI hat dort nichts verändert, also ist es nicht das Teil).
 *
 * Ohne Maskenbild: Unterschied zum Basisbild (für Tests und als Prüfung).
 * `base`, `dressed` und `matte` sind RGBA-Daten gleicher Größe.
 */
export function fitMask(base: Rgba, dressed: Rgba, w: number, h: number, category: Category, matte?: Rgba): FitMaskResult {
  const scale = Math.max(1, Math.round(Math.max(w, h) / 700));
  const B = blurRgb(base, w, h, 2 * scale);
  const D = blurRgb(dressed, w, h, 2 * scale);
  const baseBg = distToBg(B, rowBackground(B, w, h), w, h);
  const dressedBg = distToBg(D, rowBackground(D, w, h), w, h);
  const dist = (i: number) => Math.hypot(D[i * 3] - B[i * 3], D[i * 3 + 1] - B[i * 3 + 1], D[i * 3 + 2] - B[i * 3 + 2]);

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

  // Unterschied zum Basisbild.
  let diff: Uint8Array = new Uint8Array(w * h);
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!around[i]) continue;
      // Neue Flächen neben dem Körper (z. B. weite Ärmel) zählen nur, wenn sie sich vom Hintergrund abheben.
      if (!near[i] && dressedBg[i] <= PERSON_THRESHOLD) continue;
      if (dist(i) > DIFF_THRESHOLD) diff[i] = 1;
    }
  }
  diff = open(diff, w, h, 3 * scale);
  diff = close(diff, w, h, 4 * scale);
  diff = keepLarge(diff, w, h, 0.15);

  let mask: Uint8Array;
  let reliable = true;
  if (matte) {
    // Ungeglättet: Dünne Teile (Träger, Ketten) gingen sonst im Grün unter.
    const M = blurRgb(matte, w, h, 0);
    // Feine Teile: Mischpixel am Rand (Kette halb grün) gehören zum Teil, nur reines Grün ist Grün.
    const greenMin = FINE[category] ? MATTE_GREEN_FINE : MATTE_GREEN;
    const matteBg = distToBg(M, rowBackground(M, w, h), w, h);
    // Etwas großzügigerer Bereich als beim Unterschied: Die Maske ist semantisch.
    const ym0 = Math.max(0, Math.floor(top + (r0 - 0.04) * bodyH));
    const ym1 = Math.min(h, Math.ceil(top + (r1 + 0.04) * bodyH));
    mask = new Uint8Array(w * h);
    for (let y = ym0; y < ym1; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!around[i]) continue;
        const g = M[i * 3 + 1];
        const green = g > 110 && g - Math.max(M[i * 3], M[i * 3 + 2]) > greenMin;
        // Manchmal färbt die KI nur die Person grün und lässt den Hintergrund grau: Dessen Farbe gehört nie zum Teil.
        if (!green && matteBg[i] > PERSON_THRESHOLD) mask[i] = 1;
      }
    }
    // Dünne Säume an der Grenze Grün/Hintergrund entfernen (nicht bei feinem Schmuck).
    if (!FINE[category]) mask = open(mask, w, h, scale);
    mask = close(mask, w, h, scale);
    mask = keepAbove(mask, w, h, (FINE[category] ? 3 : 30) * scale * scale);
    // Große unveränderte Flächen (z. B. Basiskleidung, die die KI mit maskiert hat) entfernen.
    let total = 0;
    for (let i = 0; i < mask.length; i++) total += mask[i];
    const same = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) if (mask[i] && dist(i) < SAME_THRESHOLD) same[i] = 1;
    const sameOpen = open(same, w, h, 2 * scale);
    const big = keepAbove(sameOpen, w, h, Math.max(50, total * SAME_MIN_SHARE));
    for (let i = 0; i < mask.length; i++) if (big[i]) mask[i] = 0;
    // Prüfung: Die Maske muss den größten Teil der veränderten Fläche abdecken.
    // Etwas Spielraum: Der Unterschied ist geglättet und geschlossen, also etwas größer als das Teil.
    const maskWide = morph(mask, w, h, 6 * scale, true);
    let diffCount = 0;
    let covered = 0;
    let maskCount = 0;
    let personPixels = 0;
    for (let i = 0; i < mask.length; i++) {
      personPixels += person[i];
      maskCount += mask[i];
      if (diff[i]) {
        diffCount++;
        covered += maskWide[i];
      }
    }
    // Kleine Teile (Schuhe, Accessoires): Der Unterschied enthält dort oft verschobene Körperstellen.
    const large = category !== 'shoes' && category !== 'accessories' && category !== 'bags' && category !== 'jewelry';
    if (large && diffCount > personPixels * 0.02 && covered < diffCount * MIN_DIFF_COVERED) reliable = false;
    if (maskCount < personPixels * MIN_COVERAGE[category]) reliable = false;
    const max = MAX_COVERAGE[category];
    if (max && maskCount > personPixels * max) reliable = false;
  } else {
    mask = diff;
  }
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
  const alpha = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      personCount += person[i];
      if (!mask[i]) continue;
      // Keine weiche Kante: Die Randpixel des angezogenen Bilds sind schon gegen den Hintergrund
      // geglättet, halbtransparent ergäben sie einen hellen Saum.
      alpha[i] = 255;
      count++;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  }
  return {
    alpha,
    reliable: reliable && count > 0,
    box: count ? [bx0, by0, bx1 + 1, by1 + 1] : null,
    coverage: personCount ? count / personCount : 0,
  };
}

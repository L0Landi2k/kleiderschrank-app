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
  /** Pixel, die nur den schmaler gewordenen Körper mit Hintergrund abdecken (kein Stoff), siehe `COVER_ALPHA`. */
  added: Uint8Array;
}

/**
 * Deckkraft, an der `studioCut.ts` eine Abdeckung erkennt: Vor dem grauen Studiohintergrund deckt sie wie bisher voll,
 * vor einer Kulisse wird sie zum Loch. Stoff hat immer 255.
 */
export const COVER_ALPHA = 254;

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
 * Ergänzt die Maske um veränderte Pixel (`diff`), deren Farbe im Teil häufig vorkommt und die zusammenhängend
 * an die Maske grenzen. Farbhistogramm mit 16 Stufen je Kanal, damit auch gemusterte Teile passen.
 */
function repairMask(mask: Uint8Array, diff: Uint8Array, D: Float32Array, B: Float32Array, w: number, h: number): Uint8Array {
  const n = w * h;
  const bin = (i: number) => ((D[i * 3] >> 4) << 8) | ((D[i * 3 + 1] >> 4) << 4) | (D[i * 3 + 2] >> 4);
  const hist = new Uint32Array(4096);
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    hist[bin(i)]++;
    total++;
  }
  if (!total) return mask;
  // Nachbarstufen mitzählen: Schattierte Ärmel liegen oft genau an einer Stufengrenze.
  const near = new Uint32Array(4096);
  for (let r = 0; r < 16; r++) {
    for (let g = 0; g < 16; g++) {
      for (let b = 0; b < 16; b++) {
        let sum = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dg = -1; dg <= 1; dg++) {
            for (let db = -1; db <= 1; db++) {
              const rr = r + dr;
              const gg = g + dg;
              const bb = b + db;
              if (rr < 0 || gg < 0 || bb < 0 || rr > 15 || gg > 15 || bb > 15) continue;
              sum += hist[(rr << 8) | (gg << 4) | bb];
            }
          }
        }
        near[(r << 8) | (g << 4) | b] = sum;
      }
    }
  }
  const minCount = Math.max(3, total * 0.002);
  // Farbton (normiertes RGB) des Teils, für die Nachbarstufen.
  const tone = (img: Float32Array, i: number): [number, number] => {
    const sum = img[i * 3] + img[i * 3 + 1] + img[i * 3 + 2] || 1;
    return [img[i * 3] / sum, img[i * 3 + 2] / sum];
  };
  let tr = 0;
  let tb = 0;
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    const [r, b] = tone(D, i);
    tr += r;
    tb += b;
  }
  tr /= total;
  tb /= total;
  /** Liegt der Farbton deutlich näher am Teil als am Basisbild an dieser Stelle? */
  const garmentTone = (i: number) => {
    const [r, b] = tone(D, i);
    const [br, bb] = tone(B, i);
    return Math.hypot(r - tr, b - tb) < 0.5 * Math.hypot(r - br, b - bb);
  };
  const out = new Uint8Array(mask);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) if (mask[i]) queue[tail++] = i;
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    for (const j of [i - 1, i + 1, i - w, i + w]) {
      if (j < 0 || j >= n || out[j] || !diff[j]) continue;
      if ((j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue;
      // Genau getroffene Stufe genügt; Nachbarstufen nur, wenn der Farbton klar der des Teils ist und nicht der des
      // Basisbilds (blauer Ärmel über Haut), sonst wüchse die Maske in beschattete Basiskleidung gleichen Tons.
      if (hist[bin(j)] < minCount && (near[bin(j)] < minCount || !garmentTone(j))) continue;
      out[j] = 1;
      queue[tail++] = j;
    }
  }
  return out;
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
    // Maskenbild reparieren: Manchmal färbt die KI Teile des Kleidungsstücks mit grün (z. B. die Ärmel
    // eines Hemds). Veränderte Flächen in den Farben des Teils, die an die Maske grenzen, gehören dazu.
    if (!FINE[category] && category !== 'shoes' && category !== 'bags') {
      mask = repairMask(mask, diff, D, B, w, h);
      // Kleine Löcher im Teil (Hautflecken im Ärmel, wo Maske und Unterschied beide lückenhaft sind) schließen.
      const holes = new Uint8Array(w * h);
      for (let i = 0; i < holes.length; i++) holes[i] = mask[i] ? 0 : 1;
      const keep = keepAbove(holes, w, h, Math.round(w * h * 0.003));
      for (let i = 0; i < holes.length; i++) if (holes[i] && !keep[i]) mask[i] = 1;
    }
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
  // (Nackte Zehen neben Schuhen deckt refineLayer ab.)
  const ring = morph(mask, w, h, 8 * scale, true);
  const added = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] && ring[i] && person[i] && dressedBg[i] <= PERSON_THRESHOLD) {
      // Schuhe: nur wo im Basisbild Haut war, nicht der Fußschatten auf dem Boden (sonst helle Flecken neben der Sohle).
      if (category === 'shoes' && Math.max(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]) - Math.min(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]) < 20) continue;
      mask[i] = 1;
      added[i] = 1;
    }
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
    added,
  };
}

/* ---------- Feinschliff der Ebene: weiche Kanten ohne Farbsaum, echte Schatten ---------- */

export interface RefinedLayer {
  /** RGBA des ganzen Bildes (w×h×4): Teil mit weicher Kante, darum der Schatten (schwarz, halbdurchsichtig). */
  rgba: Uint8ClampedArray;
  /** Rahmen inkl. Schatten [x0, y0, x1, y1). */
  box: [number, number, number, number] | null;
  /** Nur Hosen/Röcke: Oberkante des Bunds in Pixeln (dort endet ein reingestecktes Oberteil). */
  waist?: number;
  /** Nur Hosen/Röcke: linke und rechte Kante des Bunds in Pixeln (Breite, in der ein reingestecktes Oberteil endet). */
  waistSpan?: [number, number];
}

/**
 * Oberkante des Bunds: erste Zeile, in der die Hose mindestens 60 % der typischen Breite im oberen Bereich hat.
 * Einzelne höhere Pixel (Gürtelschlaufe, Knopf) zählen so nicht; sonst bliebe beim Reinstecken eine Lücke.
 */
export function waistRow(m: Uint8Array, w: number, h: number): number | undefined {
  const rows: number[] = [];
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    let k = 0;
    for (let x = 0; x < w; x++) k += m[y * w + x];
    rows.push(k);
    if (k > 0) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (top < 0) return undefined;
  const span = Math.max(1, Math.round((bottom - top) * 0.15));
  const sample = rows.slice(top, top + span).filter((k) => k > 0).sort((a, b) => a - b);
  const typical = sample[Math.floor(sample.length * 0.75)] ?? 0;
  for (let y = top; y <= bottom; y++) if (rows[y] >= typical * 0.6) return y;
  return top;
}

/** Breite des Kantenbands (Pixel bei 768 px Bildbreite). */
const EDGE_BAND = 3;
/**
 * Reichweite des Schattens um das Teil (Anteil der Bildbreite). Klein bei Schuhen und Taschen: Dort verschiebt die
 * Bild-KI gern Beine oder Hände, das sähe sonst wie ein Fleck aus. Schmuck wirft keinen sichtbaren Schatten.
 */
const SHADOW_REACH: Record<Category, number> = {
  tops: 0.025,
  bottoms: 0.025,
  dresses: 0.025,
  outerwear: 0.025,
  shoes: 0.008,
  bags: 0.01,
  jewelry: 0,
  accessories: 0.01,
};
/** Stärkster Schatten (Deckkraft), damit nichts schwarz absäuft. */
const SHADOW_MAX = 0.55;
/** Farbton-Toleranz: Schatten ändern die Helligkeit, nicht die Farbe (normiertes RGB). */
const SHADOW_CHROMA = 0.035;

/** Mittelwert der Farben unter `weight` (0/1) im Fenster r, je Pixel; `count` = Gewichtssumme. */
function maskedMean(img: Rgba, weight: Uint8Array, w: number, h: number, r: number): { mean: Float32Array; count: Float32Array } {
  const n = w * h;
  const tmp = new Float32Array(n * 4);
  const out = new Float32Array(n * 4);
  for (let y = 0; y < h; y++) {
    const acc = [0, 0, 0, 0];
    const at = (x: number, c: number) => (c === 3 ? weight[y * w + x] : img[(y * w + x) * 4 + c] * weight[y * w + x]);
    for (let x = 0; x <= Math.min(w - 1, r); x++) for (let c = 0; c < 4; c++) acc[c] += at(x, c);
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) tmp[(y * w + x) * 4 + c] = acc[c];
      const add = x + r + 1;
      const sub = x - r;
      for (let c = 0; c < 4; c++) {
        if (add < w) acc[c] += at(add, c);
        if (sub >= 0) acc[c] -= at(sub, c);
      }
    }
  }
  for (let x = 0; x < w; x++) {
    const acc = [0, 0, 0, 0];
    for (let y = 0; y <= Math.min(h - 1, r); y++) for (let c = 0; c < 4; c++) acc[c] += tmp[(y * w + x) * 4 + c];
    for (let y = 0; y < h; y++) {
      for (let c = 0; c < 4; c++) out[(y * w + x) * 4 + c] = acc[c];
      const add = y + r + 1;
      const sub = y - r;
      for (let c = 0; c < 4; c++) {
        if (add < h) acc[c] += tmp[(add * w + x) * 4 + c];
        if (sub >= 0) acc[c] -= tmp[(sub * w + x) * 4 + c];
      }
    }
  }
  const mean = new Float32Array(n * 3);
  const count = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = out[i * 4 + 3];
    count[i] = k;
    if (k > 0) for (let c = 0; c < 3; c++) mean[i * 3 + c] = out[i * 4 + c] / k;
  }
  return { mean, count };
}

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/**
 * Macht aus der harten Maske eine Ebene, die sich wie ein Foto einfügt:
 * 1. Kante: Randpixel des angezogenen Bilds sind eine Mischung aus Teil und Basisbild. Weil das Basisbild
 *    bekannt ist, lässt sich die Mischung auflösen: echte Deckkraft und reine Teilfarbe, ohne hellen oder
 *    hautfarbenen Saum.
 * 2. Schatten: Wo das angezogene Bild neben dem Teil dunkler ist als das Basisbild (bei gleicher Farbe),
 *    hat die Bild-KI einen Schatten gemalt (Jacke auf Hose, Rock auf Beine). Der wird als schwarze,
 *    halbdurchsichtige Fläche mitgenommen und fällt so auch auf andere Ebenen.
 * Kostet nichts: Rechnet nur mit den gespeicherten Bildern.
 */
export function refineLayer(base: Rgba, dressed: Rgba, mask: Uint8ClampedArray | Uint8Array, w: number, h: number, category: Category, added?: Uint8Array): RefinedLayer {
  const n = w * h;
  const scale = Math.max(1, Math.round(w / 768));
  const m = new Uint8Array(n);
  for (let i = 0; i < n; i++) m[i] = mask[i] > 127 ? 1 : 0;
  const Bb = blurRgb(base, w, h, scale);
  const Db = blurRgb(dressed, w, h, scale);

  // Gesamthelligkeit: Die Bild-KI ändert die Belichtung oft leicht; Median des Verhältnisses fern vom Teil.
  const reach = Math.round(w * SHADOW_REACH[category]);
  const far = morph(m, w, h, Math.max(12, reach * 3), true);
  const ratios: number[] = [];
  for (let i = 0; i < n; i += 7) {
    if (far[i]) continue;
    const lb = luma(Bb[i * 3], Bb[i * 3 + 1], Bb[i * 3 + 2]);
    if (lb > 30) ratios.push(luma(Db[i * 3], Db[i * 3 + 1], Db[i * 3 + 2]) / lb);
  }
  ratios.sort((p, q) => p - q);
  const gain = ratios.length ? ratios[Math.floor(ratios.length / 2)] : 1;

  // Abdeckung: Wo das Teil schmaler sitzt als der Körper des Basisbilds, zeigt das KI-Bild dort Hintergrund
  // (fitMask nimmt diese Pixel mit). Sie müssen voll decken, sonst scheint Haut als Saum durch, und ihre
  // Farbe kommt aus dem Hintergrund des Basisbilds daneben (das KI-Bild malt den Boden oft heller: heller Hof
  // um Schuhe). Den Schattenverlauf des KI-Bilds behält sie (Verhältnis zum Hintergrund daneben).
  const distB = distToBg(Bb, rowBackground(Bb, w, h), w, h);
  const distD = distToBg(Db, rowBackground(Db, w, h), w, h);
  const cover = new Uint8Array(n);
  const backdrop = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    backdrop[i] = !m[i] && distB[i] <= PERSON_THRESHOLD && distD[i] <= PERSON_THRESHOLD ? 1 : 0;
    cover[i] = m[i] && distD[i] <= PERSON_THRESHOLD && distB[i] > PERSON_THRESHOLD * 2 ? 1 : 0;
  }
  const { mean: BGb, count: bgk } = maskedMean(base, backdrop, w, h, 16 * scale);
  const { mean: BGd } = maskedMean(dressed, backdrop, w, h, 16 * scale);
  /** Farbe eines Abdeckungs-Pixels (oder des freigelegten Bodens neben Schuhen). */
  const fillBackdrop = (i: number, out: Uint8ClampedArray) => {
    const o = i * 4;
    if (!bgk[i]) {
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(dressed[o + c] / gain);
      return;
    }
    const ld = luma(BGd[i * 3], BGd[i * 3 + 1], BGd[i * 3 + 2]);
    const shadeRatio = ld > 20 ? Math.max(0.93, Math.min(1.02, luma(Db[i * 3], Db[i * 3 + 1], Db[i * 3 + 2]) / ld)) : 1;
    for (let c = 0; c < 3; c++) out[o + c] = Math.round(BGb[i * 3 + c] * shadeRatio);
  };

  // Kante nach Farbe nachziehen: Das Maskenbild sitzt oft ein paar Pixel zu weit (grauer Saum der
  // Basiskleidung im Jackenausschnitt, Hintergrund an der Kante, Treppenstufen). Randpixel, die praktisch
  // die Farbe direkt außerhalb haben, fallen weg.
  if (category !== 'jewelry' && category !== 'bags') {
    const zone = 6 * scale;
    const deep = morph(m, w, h, zone, false);
    const ring = morph(m, w, h, zone, true);
    const outside = new Uint8Array(n);
    for (let i = 0; i < n; i++) outside[i] = ring[i] && !m[i] ? 1 : 0;
    const { mean: G, count: gk } = maskedMean(dressed, deep, w, h, 10 * scale);
    const { mean: O, count: ok } = maskedMean(dressed, outside, w, h, 10 * scale);
    for (let pass = 0; pass < zone; pass++) {
      for (let i = 0; i < n; i++) {
        if (!m[i] || deep[i] || cover[i] || !gk[i] || !ok[i]) continue;
        const o = i * 4;
        const k = i * 3;
        const sep = Math.hypot(G[k] - O[k], G[k + 1] - O[k + 1], G[k + 2] - O[k + 2]);
        if (sep < 40) continue;
        const dg = Math.hypot(dressed[o] - G[k], dressed[o + 1] - G[k + 1], dressed[o + 2] - G[k + 2]);
        const dout = Math.hypot(dressed[o] - O[k], dressed[o + 1] - O[k + 1], dressed[o + 2] - O[k + 2]);
        // Nur, wenn ein Nachbar schon außen liegt: die Kante wandert von außen nach innen, keine Löcher.
        const x = i % w;
        const edge = (x > 0 && !m[i - 1]) || (x < w - 1 && !m[i + 1]) || (i >= w && !m[i - w]) || (i + w < n && !m[i + w]);
        // Nur, was praktisch wie das Außen aussieht (Besätze und Paspeln in anderer Farbe bleiben).
        if (edge && dout < 22 && dout < dg * 0.6) m[i] = 0;
      }
    }
  }
  /** Schattenstärke (0 = keiner): dunkler als das Basisbild bei gleichem Farbton. */
  const shade = (i: number): number => {
    const lb = luma(Bb[i * 3], Bb[i * 3 + 1], Bb[i * 3 + 2]);
    if (lb < 20) return 0;
    const s = 1 - luma(Db[i * 3], Db[i * 3 + 1], Db[i * 3 + 2]) / (lb * gain);
    const sb = Bb[i * 3] + Bb[i * 3 + 1] + Bb[i * 3 + 2];
    const sd = Db[i * 3] + Db[i * 3 + 1] + Db[i * 3 + 2];
    if (sb <= 0 || sd <= 0) return 0;
    let chroma = 0;
    for (let c = 0; c < 2; c++) chroma = Math.max(chroma, Math.abs(Bb[i * 3 + c] / sb - Db[i * 3 + c] / sd));
    // Dunkle Hauttöne werden im Schatten etwas satter: Toleranz wächst mit der Schattenstärke.
    if (chroma > SHADOW_CHROMA + 0.12 * Math.max(0, s)) return 0;
    return Math.max(0, s);
  };

  // Rand der Maske, der in Wahrheit Basisbild ist (das Maskenbild sitzt nie pixelgenau): Hat das Pixel den
  // Farbton des Basisbilds und ist weit weg von der Farbe des Teils daneben, ist es Basis bzw. ihr Schatten
  // (z. B. dunkle Linie unter dem Saum auf der hellen Basiskleidung). Dann Schatten statt Stoff.
  const edgeShade = new Float32Array(n);
  // Nur bei Kleidung am Körper: Leder (Henkel, Stiefel) über Haut sähe sonst wie Schatten aus.
  const worn = category === 'tops' || category === 'bottoms' || category === 'dresses' || category === 'outerwear';
  if (worn) {
    const deep = morph(m, w, h, 5 * scale, false);
    const rim = morph(m, w, h, 4 * scale, false);
    const { mean: G, count: gk } = maskedMean(dressed, deep, w, h, 8 * scale);
    for (let i = 0; i < n; i++) {
      if (!m[i] || rim[i] || !gk[i]) continue;
      const toGarment = Math.hypot(Db[i * 3] - G[i * 3], Db[i * 3 + 1] - G[i * 3 + 1], Db[i * 3 + 2] - G[i * 3 + 2]);
      const toBase = Math.hypot(Db[i * 3] - Bb[i * 3] * gain, Db[i * 3 + 1] - Bb[i * 3 + 1] * gain, Db[i * 3 + 2] - Bb[i * 3 + 2] * gain);
      const baseToGarment = Math.hypot(Bb[i * 3] - G[i * 3], Bb[i * 3 + 1] - G[i * 3 + 1], Bb[i * 3 + 2] - G[i * 3 + 2]);
      // Nur wo Teil und Basis sich klar unterscheiden (beiges Teil auf beiger Basis bleibt Stoff).
      if (baseToGarment < 45 || toGarment < 40) continue;
      const s = shade(i);
      if (s > 0 || toBase < 18) {
        m[i] = 0;
        edgeShade[i] = Math.min(SHADOW_MAX, s);
      }
    }
  }
  // Umriss glätten (Mehrheit im Fenster): Das Maskenbild ist gröber gerastert, Treppenstufen an Säumen fielen
  // sonst als Zacken auf. Nicht bei Schuhen (helle Sohlen auf hellem Boden zerfielen), Taschen und Schmuck.
  if (worn) {
    const r = 2 * scale;
    const area = (2 * r + 1) * (2 * r + 1);
    const rows = new Uint16Array(n);
    for (let y = 0; y < h; y++) {
      let run = 0;
      for (let x = -r; x < w; x++) {
        if (x + r < w) run += m[y * w + x + r];
        if (x - r - 1 >= 0) run -= m[y * w + x - r - 1];
        if (x >= 0) rows[y * w + x] = run;
      }
    }
    const smooth = new Uint8Array(n);
    for (let x = 0; x < w; x++) {
      let run = 0;
      for (let y = -r; y < h; y++) {
        if (y + r < h) run += rows[(y + r) * w + x];
        if (y - r - 1 >= 0) run -= rows[(y - r - 1) * w + x];
        if (y >= 0) smooth[y * w + x] = run * 2 > area ? 1 : 0;
      }
    }
    // Nur Abdeckung bleibt, wie sie ist (sie schließt an das Basisbild an).
    for (let i = 0; i < n; i++) if (!cover[i]) m[i] = smooth[i];
  }
  const band = EDGE_BAND * scale;
  const inner = morph(m, w, h, band, false);
  const outer = morph(m, w, h, band, true);
  const { mean: F, count } = maskedMean(dressed, inner, w, h, 3 * band);
  // Ausgefressene Lichter der Bild-KI (reinweißer Fleck auf hellem Stoff) durch die Stofffarbe daneben ersetzen.
  const { mean: HG, count: hk } = maskedMean(dressed, inner, w, h, 16 * scale);

  // Farbe am Rand: die des nächsten Stoffpixels innen (von innen nach außen weitergereicht). Ein Mittelwert
  // über ein Fenster mischte an Besätzen Schwarz und Creme zu einem grauen Band.
  const edgeColor = new Float32Array(n * 3);
  const hasEdgeColor = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (!inner[i]) continue;
    hasEdgeColor[i] = 1;
    for (let c = 0; c < 3; c++) edgeColor[i * 3 + c] = dressed[i * 4 + c];
  }
  for (let pass = 0; pass < 2 * band + 1; pass++) {
    const next: number[] = [];
    for (let i = 0; i < n; i++) {
      if (hasEdgeColor[i] || !outer[i]) continue;
      const x = i % w;
      let r = 0;
      let g = 0;
      let b = 0;
      let k = 0;
      for (const j of [i - 1, i + 1, i - w, i + w]) {
        if (j < 0 || j >= n || hasEdgeColor[j] !== 1) continue;
        if ((j === i - 1 && x === 0) || (j === i + 1 && x === w - 1)) continue;
        r += edgeColor[j * 3];
        g += edgeColor[j * 3 + 1];
        b += edgeColor[j * 3 + 2];
        k++;
      }
      if (!k) continue;
      edgeColor[i * 3] = r / k;
      edgeColor[i * 3 + 1] = g / k;
      edgeColor[i * 3 + 2] = b / k;
      next.push(i);
    }
    if (!next.length) break;
    for (const i of next) hasEdgeColor[i] = 1;
  }

  const alpha = new Float32Array(n);
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (cover[i]) {
      alpha[i] = 1;
      fillBackdrop(i, rgba);
      continue;
    }
    if (inner[i]) {
      alpha[i] = 1;
      // Belichtung an das Basisbild angleichen (die Bild-KI hellt oder dunkelt das ganze Bild leicht ab).
      if (hk[i] && luma(dressed[o], dressed[o + 1], dressed[o + 2]) >= 249 && luma(HG[i * 3], HG[i * 3 + 1], HG[i * 3 + 2]) <= luma(dressed[o], dressed[o + 1], dressed[o + 2]) - 10) {
        for (let c = 0; c < 3; c++) rgba[o + c] = HG[i * 3 + c] / gain;
        continue;
      }
      rgba[o] = dressed[o] / gain;
      rgba[o + 1] = dressed[o + 1] / gain;
      rgba[o + 2] = dressed[o + 2] / gain;
      continue;
    }
    if (!outer[i]) continue;
    // Taschen, Schmuck, Accessoires: dünne Henkel und Ketten bestehen fast nur aus Rand; dort bleibt die Maske hart.
    if (!worn && category !== 'shoes') {
      if (!m[i]) continue;
      alpha[i] = 1;
      for (let c = 0; c < 3; c++) rgba[o + c] = dressed[o + c] / gain;
      continue;
    }
    // Kantenband: C = a·F + (1−a)·B nach a auflösen (Projektion auf die Strecke B→F).
    const C = [dressed[o], dressed[o + 1], dressed[o + 2]];
    const Bc = [base[o], base[o + 1], base[o + 2]];
    let a: number;
    let contrast = 0;
    if (count[i] > 0) {
      const Fc = [F[i * 3], F[i * 3 + 1], F[i * 3 + 2]];
      const fb = [Fc[0] - Bc[0], Fc[1] - Bc[1], Fc[2] - Bc[2]];
      const len2 = fb[0] ** 2 + fb[1] ** 2 + fb[2] ** 2;
      contrast = Math.sqrt(len2);
      if (len2 < 25 * 25) a = m[i];
      else a = Math.max(0, Math.min(1, ((C[0] - Bc[0]) * fb[0] + (C[1] - Bc[1]) * fb[1] + (C[2] - Bc[2]) * fb[2]) / len2));
    } else {
      a = m[i];
    }
    // Innerhalb der Maske nie ganz durchsichtig (Muster mit basisähnlichen Farben), außerhalb nur echte Ausläufer.
    // Bei starkem Kontrast (schwarzer Stiefel über Haut) schiene das Basisbild sonst als farbiger Saum durch.
    // Liegt das Pixel nah an der Stofffarbe daneben, ist es Stoff (Struktur dünner Teile wie Henkel oder Riemen).
    const nearF = count[i] > 0 && Math.hypot(C[0] - F[i * 3], C[1] - F[i * 3 + 1], C[2] - F[i * 3 + 2]) < 25;
    // Zeigt das KI-Bild dort eindeutig das Basisbild (Maske etwas zu breit), bleibt es frei.
    const onBase = contrast > 45 && Math.hypot(C[0] - Bc[0] * gain, C[1] - Bc[1] * gain, C[2] - Bc[2] * gain) < 22;
    if (m[i]) a = nearF ? 1 : onBase ? 0 : Math.max(a, contrast > 90 ? 0.85 : 0.35);
    else if (a < 0.15) a = 0;
    if (a <= 0) continue;
    alpha[i] = a;
    // Farbe am Rand: die des Teils daneben. Die Randpixel der Bild-KI tragen oft einen fremden Farbstich
    // (dunkelbraune Linie zwischen Navy und Beige), aufgelöst blieben sie als Saum sichtbar.
    if (nearF) for (let c = 0; c < 3; c++) rgba[o + c] = Math.round(C[c] / gain);
    else if (hasEdgeColor[i]) for (let c = 0; c < 3; c++) rgba[o + c] = Math.round(edgeColor[i * 3 + c] / gain);
    else if (count[i] > 0) for (let c = 0; c < 3; c++) rgba[o + c] = Math.round(F[i * 3 + c] / gain);
    else for (let c = 0; c < 3; c++) rgba[o + c] = Math.round(Bc[c] + (C[c] - Bc[c]) / a);
  }

  // Kantenglättung: Die Maske stammt aus einem gröber gerasterten Maskenbild (Treppenstufen). Ein kleiner
  // Weichzeichner nur auf der Deckkraft an der Kante, nur nach innen.
  {
    const a2 = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const s =
          alpha[i] * 4 +
          (alpha[i - 1] + alpha[i + 1] + alpha[i - w] + alpha[i + w]) * 2 +
          alpha[i - w - 1] + alpha[i - w + 1] + alpha[i + w - 1] + alpha[i + w + 1];
        a2[i] = s / 16;
      }
    }
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (a2[i] === alpha[i]) continue;
        // Nur nach innen weich machen: kein neuer Saum außen (der wirkte als grauer Schleier).
        if (alpha[i] === 0 || a2[i] >= alpha[i]) continue;
        alpha[i] = a2[i];
      }
    }
  }

  // Schatten neben dem Teil: dunkler als das Basisbild bei gleichem Farbton (sonst hat sich dort etwas
  // anderes verändert, z. B. Haut statt Hintergrund oder ein verschobener Arm).
  // Schuhe: Schatten und freigelegter Boden nur im unteren Teil (Füße), sonst träfe es am Schaftende das Knie.
  let feet = 0;
  if (category === 'shoes') {
    let top = h;
    let bottom = 0;
    for (let i = 0; i < n; i++) {
      if (!m[i]) continue;
      const y = (i / w) | 0;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
    feet = Math.floor(top + (bottom - top) * 0.6);
  }
  const zone = reach > 0 ? morph(m, w, h, reach, true) : new Uint8Array(n);
  const shadow = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (alpha[i] > 0) continue;
    if (edgeShade[i] > 0) {
      shadow[i] = edgeShade[i];
      continue;
    }
    if (!zone[i] || i < feet * w) continue;
    const s = shade(i);
    if (s >= 0.03) shadow[i] = Math.min(SHADOW_MAX, s);
  }
  // Weich auslaufen lassen (kleiner Kastenfilter) und mit dem Abstand zum Teil abschwächen.
  const soft = new Float32Array(n);
  const r = 2 * scale;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let k = 0;
      for (let dy = -r; dy <= r; dy += r) {
        for (let dx = -r; dx <= r; dx += r) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy < 0 || yy >= h || xx < 0 || xx >= w) continue;
          sum += shadow[yy * w + xx];
          k++;
        }
      }
      soft[y * w + x] = k ? sum / k : 0;
    }
  }
  for (let i = 0; i < n; i++) {
    if (alpha[i] > 0 || soft[i] < 0.02) continue;
    alpha[i] = soft[i];
    rgba[i * 4] = 0;
    rgba[i * 4 + 1] = 0;
    rgba[i * 4 + 2] = 0;
  }

  // Abdeckungen merken (nicht helle Sohlen, die zufällig wie der Hintergrund aussehen: die gehören zur Maske der KI).
  let holes: Uint8Array = new Uint8Array(n);
  if (added) {
    // Hebt sich das Teil klar vom Hintergrund ab, ist auch innerhalb der KI-Maske alles Hintergrundfarbene ein Loch
    // (z. B. zwischen Arm und Körper).
    let far = 0;
    let all = 0;
    for (let i = 0; i < n; i += 5) {
      if (!m[i] || cover[i]) continue;
      all++;
      if (distD[i] > PERSON_THRESHOLD * 1.5) far++;
    }
    const distinct = category !== 'shoes' && far > all * 0.85;
    const cand = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (m[i] && distD[i] <= PERSON_THRESHOLD && (added[i] || (distinct && distB[i] > PERSON_THRESHOLD))) cand[i] = 1;
    // Nur, was am echten Hintergrund hängt: Neben einem weißen Shirt in der offenen Jacke ist kein Durchblick.
    const queue: number[] = [];
    const visit = (j: number) => {
      if (j < 0 || j >= n || !cand[j] || holes[j]) return;
      holes[j] = 1;
      queue.push(j);
    };
    const around = (i: number) => {
      const x = i % w;
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      visit(i - w);
      visit(i + w);
    };
    const edge = new Uint8Array(n);
    for (let y = 0; y < h; y++) edge[y * w] = edge[y * w + w - 1] = 1;
    const outside = reachable(backdrop, edge, w, h);
    for (let i = 0; i < n; i++) if (outside[i]) around(i);
    while (queue.length) around(queue.pop()!);
    // Einzelne Pixel sind Bildrauschen an der Kante.
    holes = open(holes, w, h, scale);
  }

  // Freigelegter Boden: Schuhe sind oft schmaler als die nackten Füße des Basisbilds. Wo das KI-Bild neben
  // dem Schuh grauen Boden zeigt (farblos, hell), das Basisbild aber Haut (farbig), deckt die Ebene den Fuß ab.
  if (category === 'shoes') {
    const near = morph(m, w, h, Math.round(w * 0.03), true);
    const chroma = (img: Float32Array, i: number) =>
      Math.max(img[i * 3], img[i * 3 + 1], img[i * 3 + 2]) - Math.min(img[i * 3], img[i * 3 + 1], img[i * 3 + 2]);
    const revealed = new Uint8Array(n);
    for (let k = feet * w; k < n; k++) {
      if (!near[k] || alpha[k] >= 0.99) continue;
      if (chroma(Db, k) > 16 || chroma(Bb, k) < 20) continue;
      // Nur echte Haut im Basisbild (ungeglättet), sonst entstehen helle Bodenflecken neben der Sohle.
      const bo = k * 4;
      if (Math.max(base[bo], base[bo + 1], base[bo + 2]) - Math.min(base[bo], base[bo + 1], base[bo + 2]) < 25) continue;
      if (luma(Db[k * 3], Db[k * 3 + 1], Db[k * 3 + 2]) < 110) continue;
      alpha[k] = 1;
      revealed[k] = 1;
      holes[k] = 1;
      fillBackdrop(k, rgba);
    }
    // Den Rand der Zehen mitnehmen: sonst bleibt eine feine hautfarbene Linie um die freigelegte Fläche.
    for (let pass = 0; pass < 2 * scale; pass++) {
      const add: number[] = [];
      for (let k = feet * w; k < n; k++) {
        if (!near[k] || alpha[k] >= 0.99) continue;
        const bo = k * 4;
        if (Math.max(base[bo], base[bo + 1], base[bo + 2]) - Math.min(base[bo], base[bo + 1], base[bo + 2]) < 18) continue;
        const x = k % w;
        const next = (x > 0 && revealed[k - 1]) || (x < w - 1 && revealed[k + 1]) || revealed[k - w] || (k + w < n && revealed[k + w]);
        if (next) add.push(k);
      }
      for (const k of add) {
        revealed[k] = 1;
        holes[k] = 1;
        alpha[k] = 1;
        fillBackdrop(k, rgba);
      }
    }
  }

  // Kontaktschatten unter dem Saum: Oberteile, Kleider und Jacken werfen einen schmalen, weichen Schatten
  // auf das, was darunter liegt (Rock, Hose, Beine). Nur auf dem Körper, nicht auf dem Hintergrund, und
  // nie schwächer als der aus dem KI-Bild gemessene.
  if (category === 'tops' || category === 'dresses' || category === 'outerwear') {
    const R = Math.max(3, Math.round(w * 0.012));
    for (let x = 0; x < w; x++) {
      let low = -1;
      for (let y = h - 1; y >= 0; y--) {
        if (alpha[y * w + x] >= 0.5) {
          low = y;
          break;
        }
      }
      if (low < 0) continue;
      for (let k = 1; k <= R && low + k < h; k++) {
        const i = (low + k) * w + x;
        const strength = 0.22 * (1 - k / (R + 1));
        if (alpha[i] >= strength) continue;
        if (alpha[i] > 0 && (rgba[i * 4] | rgba[i * 4 + 1] | rgba[i * 4 + 2]) !== 0) continue;
        const o = i * 4;
        const cb = Math.max(base[o], base[o + 1], base[o + 2]) - Math.min(base[o], base[o + 1], base[o + 2]);
        if (cb < 14 && luma(base[o], base[o + 1], base[o + 2]) > 170) continue;
        alpha[i] = strength;
        rgba[o] = 0;
        rgba[o + 1] = 0;
        rgba[o + 2] = 0;
      }
    }
  }

  // Offene Jacke: Die Vorderkanten werfen einen weichen Schatten nach innen auf das, was darunter liegt
  // (Bluse, Kleid). Ohne ihn wirkt die Jacke wie aufgeklebt. Nur in Lücken zwischen zwei Jackenteilen derselben Zeile.
  if (category === 'outerwear') {
    const R = Math.max(3, Math.round(w * 0.014));
    const put = (i: number, strength: number) => {
      if (alpha[i] >= strength) return;
      if (alpha[i] > 0 && (rgba[i * 4] | rgba[i * 4 + 1] | rgba[i * 4 + 2]) !== 0) return;
      alpha[i] = strength;
      rgba[i * 4] = 0;
      rgba[i * 4 + 1] = 0;
      rgba[i * 4 + 2] = 0;
    };
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let x = 0;
      while (x < w && alpha[row + x] < 0.5) x++;
      while (x < w) {
        // Ende eines Jackenstücks suchen, dann die Lücke bis zum nächsten.
        while (x < w && alpha[row + x] >= 0.5) x++;
        const gap0 = x;
        while (x < w && alpha[row + x] < 0.5) x++;
        const gap1 = x;
        if (gap1 >= w || gap1 - gap0 < 2 || gap1 - gap0 > w * 0.4) continue;
        const reachIn = Math.min(R, Math.floor((gap1 - gap0) / 2));
        for (let k = 0; k < reachIn; k++) {
          const strength = 0.2 * (1 - k / (reachIn + 1));
          put(row + gap0 + k, strength);
          put(row + gap1 - 1 - k, strength);
        }
      }
    }
  }

  const waist = category === 'bottoms' ? waistRow(m, w, h) : undefined;
  let waistSpan: [number, number] | undefined;
  if (waist != null) {
    // Breiteste Stelle der ersten Zeilen am Bund (die oberste Zeile ist oft schräg angeschnitten).
    let sx0 = w;
    let sx1 = -1;
    for (let y = waist; y < Math.min(h, waist + 3 * scale); y++) {
      for (let x = 0; x < w; x++) {
        if (!m[y * w + x]) continue;
        if (x < sx0) sx0 = x;
        if (x > sx1) sx1 = x;
      }
    }
    if (sx1 > sx0) waistSpan = [sx0, sx1 + 1];
  }
  let bx0 = w;
  let by0 = h;
  let bx1 = -1;
  let by1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let a = Math.round(alpha[i] * 255);
      if (a >= COVER_ALPHA) a = holes[i] ? COVER_ALPHA : 255;
      rgba[i * 4 + 3] = a;
      if (!a) continue;
      if (x < bx0) bx0 = x;
      if (x > bx1) bx1 = x;
      if (y < by0) by0 = y;
      if (y > by1) by1 = y;
    }
  }
  return { rgba, box: bx1 >= 0 ? [bx0, by0, bx1 + 1, by1 + 1] : null, waist, waistSpan };
}

/** Ergebnis von `outerwearHalo`: Pixel des KI-Bilds seitlich neben Jacke/Sakko, eng beschnitten. */
export interface HaloLayer {
  rgba: Uint8ClampedArray;
  box: [number, number, number, number];
}

/** Alles in `m`, was mit einem Pixel aus `seed` zusammenhängt. */
function reachable(m: Uint8Array, seed: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(m.length);
  const queue: number[] = [];
  const add = (i: number) => {
    if (i < 0 || i >= w * h || !m[i] || out[i]) return;
    out[i] = 1;
    queue.push(i);
  };
  for (let i = 0; i < m.length; i++) if (seed[i]) add(i);
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % w;
    if (x > 0) add(i - 1);
    if (x < w - 1) add(i + 1);
    add(i - w);
    add(i + w);
  }
  return out;
}

/** Breite des Saums neben der Jacke (Anteil der Bildbreite) und wie tief er reicht (Anteil der Jackenhöhe). */
const HALO_REACH = 0.08;
const HALO_DEPTH = 0.9;

/**
 * Überlappung im Studio: Ein Oberteil wurde allein angezogen und ist oft breiter als die Jacke darüber
 * (Puffärmel, weite Schultern), und die Bild-KI zeichnet die Jacke oft schmaler als die Schultern des
 * Basisbilds. Damit nichts seitlich unter Jacke/Sakko herausschaut, liegt zwischen Oberteil und Jacke ein
 * Saum aus dem KI-Bild der Jacke (dort ist neben ihr Hintergrund): in jeder Zeile links und rechts neben dem Umriss der
 * Jacke, nur in der oberen Hälfte (Schultern, Oberarme; Hände und Hüfte bleiben frei). Innerhalb der
 * Jacke (Revers-Ausschnitt) bleibt das Oberteil sichtbar. Rechnet ohne KI aus Basisbild und Ebene.
 */
export function outerwearHalo(dressed: Rgba, layer: Rgba, w: number, h: number): HaloLayer | null {
  const reach = Math.max(4, Math.round(w * HALO_REACH));
  const left = new Int32Array(h).fill(-1);
  const right = new Int32Array(h).fill(-1);
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (layer[(y * w + x) * 4 + 3] < 128) continue;
      if (left[y] < 0) left[y] = x;
      right[y] = x;
    }
    if (left[y] >= 0) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (top < 0) return null;
  // Schmale Zeilen (nur eine Kragenspitze) nicht: Der Saum läge sonst nach innen auf dem Hals.
  let widest = 0;
  for (let y = top; y <= bottom; y++) if (left[y] >= 0) widest = Math.max(widest, right[y] - left[y]);
  const last = Math.min(bottom, top + Math.round((bottom - top) * HALO_DEPTH));
  const fade = Math.max(2, Math.round(reach * 0.35));
  const rgba = new Uint8ClampedArray(w * h * 4);
  let bx0 = w;
  let bx1 = -1;
  let by0 = h;
  let by1 = -1;
  for (let y = top; y <= last; y++) {
    if (left[y] < 0 || right[y] - left[y] < widest * 0.5) continue;
    // Nach unten weich auslaufen, damit keine Kante quer über den Arm läuft.
    const down = Math.min(1, (last - y) / fade);
    for (const [from, to, edge] of [
      [Math.max(0, left[y] - reach), left[y] - 1, Math.max(0, left[y] - reach)],
      [right[y] + 1, Math.min(w - 1, right[y] + reach), Math.min(w - 1, right[y] + reach)],
    ] as const) {
      for (let x = from; x <= to; x++) {
        const o = (y * w + x) * 4;
        const out = Math.min(1, Math.abs(x - edge) / fade);
        const a = Math.round(255 * out * down);
        if (!a) continue;
        rgba[o] = dressed[o];
        rgba[o + 1] = dressed[o + 1];
        rgba[o + 2] = dressed[o + 2];
        rgba[o + 3] = a;
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      }
    }
  }
  if (bx1 < 0) return null;
  return { rgba, box: [bx0, by0, bx1 + 1, by1 + 1] };
}

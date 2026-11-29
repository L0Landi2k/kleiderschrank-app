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
   * 1 = Schatten auf der Basiskleidung bzw. Haut (kein Stoff des Teils): wird als schwarze,
   * halbtransparente Abdunklung übernommen statt mit der Farbe der Basiskleidung.
   */
  shade: Uint8Array;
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
/** Basiskleidung/Haut im angezogenen Bild: höchstens diese Abweichung der Chromatizität vom Basisbild. */
const SHADE_CHROMA = 0.05;
/** Eindeutiger Stoff: Chromatizität weicht mindestens so stark vom Basisbild ab (für die Palette). */
const SURE_CHROMA = 0.08;
/** … und höchstens so viel heller (heller = durchsichtig, nur dunkler wird als Schatten übernommen). */
const SHADE_MAX = 1.15;
/** Schatten nicht dunkler als dieser Faktor (sonst ist es Stoff, z. B. ein schwarzes Teil). */
const SHADE_MIN = 0.3;
/** Sind mehr Pixel „Schatten“ als dieser Anteil, hat das Teil die Farbe der Basiskleidung: keine Schattenerkennung. */
const SHADE_MAX_SHARE = 0.35;
/** Spielraum (Grad) um den Farbton von Haut/Basiskleidung. */
const SKIN_HUE_MARGIN = 4;
/** Hautton mindestens so hell wie die Basis (relativ): ganz durchsichtig statt leichter Schatten. */
const SKIN_CLEAR = 0.85;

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

  // Heller Saum außen: Randpixel außerhalb des Körpers, die fast Hintergrundfarbe haben.
  {
    const inner = morph(mask, w, h, 1, false);
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] && !inner[i] && !person[i] && dressedBg[i] <= PERSON_THRESHOLD * 3) mask[i] = 0;
    }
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

  // Schatten und unveränderte Basiskleidung innerhalb der Maske (z. B. unter der Jacke, am Saum):
  // Dort hat das angezogene Bild dieselbe Farbe wie das Basisbild, nur dunkler. Übernommen würde
  // sonst beige Basiskleidung über dem darunterliegenden Teil. Stattdessen nur die Abdunklung.
  const shade = new Uint8Array(w * h);
  const shadeAlpha = new Uint8ClampedArray(w * h);
  let shadeCount = 0;
  // Farbpalette des Teils aus eindeutigen Pixeln (anderer Farbton als die Basiskleidung).
  // Ein dunkles Oliv kann wie beschattetes Beige aussehen; liegt die Farbe in der Palette, ist es Stoff.
  const bin = (i: number) => ((D[i * 3] >> 4) << 8) | ((D[i * 3 + 1] >> 4) << 4) | (D[i * 3 + 2] >> 4);
  // Farben der Basiskleidung und Haut im Basisbild (Haare, Haut, Unterwäsche).
  const binB = (i: number) => ((B[i * 3] >> 4) << 8) | ((B[i * 3 + 1] >> 4) << 4) | (B[i * 3 + 2] >> 4);
  const baseHist = new Uint32Array(4096);
  let personPixels = 0;
  for (let i = 0; i < person.length; i++) {
    if (!person[i]) continue;
    baseHist[binB(i)]++;
    personPixels++;
  }
  const basePalette = new Uint8Array(4096);
  for (let c = 0; c < 4096; c++) if (baseHist[c] > Math.max(3, personPixels * 0.002)) basePalette[c] = 1;
  // Farbtöne (Chromatizität, 0,01-Raster) der Basiskleidung und Haut, unabhängig von der Helligkeit:
  // erkennt auch beschattete Basiskleidung an verschobener Stelle.
  const chromaBin = (img: Float32Array, i: number) => {
    const sum = img[i * 3] + img[i * 3 + 1] + img[i * 3 + 2] + 6;
    const r = Math.min(99, Math.floor(((img[i * 3] + 2) / sum) * 100));
    const g = Math.min(99, Math.floor(((img[i * 3 + 1] + 2) / sum) * 100));
    return r * 100 + g;
  };
  const chromaHist = new Uint32Array(10000);
  for (let i = 0; i < person.length; i++) if (person[i] && baseBg[i] > PERSON_THRESHOLD * 2) chromaHist[chromaBin(B, i)]++;
  const baseChroma = new Uint8Array(10000);
  for (let c = 0; c < 10000; c++) if (chromaHist[c] > Math.max(3, personPixels * 0.001)) baseChroma[c] = 1;
  const baseLike = (i: number) => {
    const c = chromaBin(D, i);
    const r = Math.floor(c / 100);
    const g = c % 100;
    for (let dr = -2; dr <= 2; dr++)
      for (let dg = -2; dg <= 2; dg++) {
        const rr = r + dr;
        const gg = g + dg;
        if (rr >= 0 && rr < 100 && gg >= 0 && gg < 100 && baseChroma[rr * 100 + gg]) return true;
      }
    return false;
  };
  // Hautton/Basiskleidung über den Farbton (Hue): Beschattete Haut wird dunkler und gesättigter,
  // behält aber ihren orangen Farbton. Oliv, Grau oder Blau liegen außerhalb.
  const hueSat = (img: Rgba | Float32Array, i: number): [number, number] => {
    const r = img[i * 3];
    const g = img[i * 3 + 1];
    const b = img[i * 3 + 2];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const c = mx - mn;
    if (c < 1 || mx < 1) return [-1, 0];
    let hue: number;
    if (mx === r) hue = ((g - b) / c) * 60;
    else if (mx === g) hue = ((b - r) / c) * 60 + 120;
    else hue = ((r - g) / c) * 60 + 240;
    if (hue < 0) hue += 360;
    return [hue, c / mx];
  };
  const hueHist = new Uint32Array(360);
  let hueCount = 0;
  for (let i = 0; i < person.length; i++) {
    if (!person[i] || baseBg[i] <= PERSON_THRESHOLD * 2) continue;
    const [hue, sat] = hueSat(B, i);
    if (hue < 0 || sat < 0.12) continue;
    hueHist[Math.floor(hue) % 360]++;
    hueCount++;
  }
  // Kern des Hauttons: 10.–90. Perzentil (Haare, Lippen und Ausreißer fallen heraus).
  let hueLo = 0;
  let hueHi = -1;
  if (hueCount > 50) {
    let acc = 0;
    hueLo = -1;
    for (let hh = 0; hh < 360; hh++) {
      acc += hueHist[hh];
      if (hueLo < 0 && acc >= hueCount * 0.1) hueLo = hh;
      if (acc >= hueCount * 0.9) {
        hueHi = hh + 1;
        break;
      }
    }
    hueLo -= SKIN_HUE_MARGIN;
    hueHi += SKIN_HUE_MARGIN;
  }
  let lumSum = 0;
  let lumN = 0;
  for (let i = 0; i < person.length; i++) {
    if (!person[i] || baseBg[i] <= PERSON_THRESHOLD * 2) continue;
    lumSum += B[i * 3] + B[i * 3 + 1] + B[i * 3 + 2] + 6;
    lumN++;
  }
  const baseLum = lumN ? lumSum / lumN : 1;
  const skinTone = (i: number) => {
    const [hue, sat] = hueSat(D, i);
    return hue >= hueLo && hue <= hueHi && sat >= 0.12 && sat <= 0.85;
  };
  const personWide = morph(person, w, h, 6 * scale, true);
  const hist = new Uint32Array(4096);
  let sure = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const sb = B[i * 3] + B[i * 3 + 1] + B[i * 3 + 2] + 6;
    const sd = D[i * 3] + D[i * 3 + 1] + D[i * 3 + 2] + 6;
    const dr = (D[i * 3] + 2) / sd - (B[i * 3] + 2) / sb;
    const dg = (D[i * 3 + 1] + 2) / sd - (B[i * 3 + 1] + 2) / sb;
    // Eindeutig Stoff: deutlich außerhalb des Körpers (dort gab es keine Basiskleidung), ganz anderer
    // Farbton oder sehr dunkel. Knapp neben dem Körper nicht: Konturen verschieben sich leicht.
    const outsideBody = !personWide[i] && dressedBg[i] > PERSON_THRESHOLD;
    // Hauttöne kommen nie in die Palette: Ein Teil in Hautfarbe (Camel, Beige) erkennt der Anteil-Check.
    if (!skinTone(i) && (outsideBody || Math.hypot(dr, dg) > SURE_CHROMA || sd / sb < SHADE_MIN)) {
      hist[bin(i)]++;
      sure++;
    }
  }
  const palette = new Uint8Array(4096);
  for (let c = 0; c < 4096; c++) if (hist[c] > Math.max(3, sure * 0.002)) palette[c] = 1;
  const inPal = (pal: Uint8Array, i: number) => {
    const r = D[i * 3] >> 4;
    const g = D[i * 3 + 1] >> 4;
    const b = D[i * 3 + 2] >> 4;
    for (let dr = -1; dr <= 1; dr++)
      for (let dg = -1; dg <= 1; dg++)
        for (let db = -1; db <= 1; db++) {
          const rr = r + dr;
          const gg = g + dg;
          const bb = b + db;
          if (rr >= 0 && rr < 16 && gg >= 0 && gg < 16 && bb >= 0 && bb < 16 && pal[(rr << 8) | (gg << 4) | bb]) return true;
        }
    return false;
  };
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || dressedBg[i] <= PERSON_THRESHOLD) continue;
    // Hauttöne sind nie in der Palette (siehe oben); benachbarte Stofftöne zählen hier nicht.
    const skin = skinTone(i);
    if (!skin && inPal(palette, i)) continue;
    // Haut und Basiskleidung sind warm (rot > blau); neutrale Grau-/Schwarztöne sind Stoff oder Hintergrund.
    if ((D[i * 3] - D[i * 3 + 2]) / (D[i * 3] + D[i * 3 + 1] + D[i * 3 + 2] + 6) < 0.05) continue;
    // Näher am Hintergrund als am Basisbild: freigelegter (beschatteter) Hintergrund, bleibt deckend.
    // Nicht bei Hauttönen: Der Hintergrund ist neutral, ein grauer Hintergrund liegt aber nah an Beige.
    if (!skin && dressedBg[i] < Math.hypot(D[i * 3] - B[i * 3], D[i * 3 + 1] - B[i * 3 + 1], D[i * 3 + 2] - B[i * 3 + 2])) continue;
    const sb = B[i * 3] + B[i * 3 + 1] + B[i * 3 + 2] + 6;
    const sd = D[i * 3] + D[i * 3 + 1] + D[i * 3 + 2] + 6;
    const k = sd / sb;
    const dr = (D[i * 3] + 2) / sd - (B[i * 3] + 2) / sb;
    const dg = (D[i * 3 + 1] + 2) / sd - (B[i * 3 + 1] + 2) / sb;
    if (person[i] && k >= SHADE_MIN && k <= SHADE_MAX && Math.hypot(dr, dg) <= SHADE_CHROMA) {
      // Gleicher Farbton wie im Basisbild, nur dunkler: Schatten auf der Basiskleidung.
      shadeAlpha[i] = Math.round(Math.max(0, Math.min(1, 1 - k)) * 255);
    } else if (personWide[i] && skin) {
      // Hautton an verschobener Stelle oder im tiefen Schatten (Innenseite offener Jacken, Saum):
      // nur die Abdunklung gegenüber der Basiskleidung bleibt, helle Stellen werden durchsichtig.
      const kk = sd / (person[i] ? sb : baseLum);
      shadeAlpha[i] = kk >= SKIN_CLEAR ? 0 : Math.round(Math.max(0, Math.min(1, 1 - kk)) * 255);
    } else if (sd > 120 && dressedBg[i] > PERSON_THRESHOLD * 3 && (inPal(basePalette, i) || (k <= 1.05 && baseLike(i)))) {
      // Haut oder Basiskleidung an verschobener Stelle (Körper sitzt minimal anders): durchsichtig.
      shadeAlpha[i] = 0;
    } else {
      continue;
    }
    shade[i] = 1;
    shadeCount++;
  }
  // Basiskleidung schaut nur an Öffnungen heraus (offene Jacke, Saum): Schattenflächen mitten im
  // Stoff (Reißverschluss, Glanzlicht) sind Teil des Kleidungsstücks.
  if (shadeCount) {
    const outside = morph(mask, w, h, 2 * scale, false);
    const labels = new Int32Array(w * h);
    const stack: number[] = [];
    let id = 0;
    for (let i = 0; i < shade.length; i++) {
      if (!shade[i] || labels[i]) continue;
      id++;
      const members: number[] = [];
      let open = false;
      labels[i] = id;
      stack.push(i);
      while (stack.length) {
        const p = stack.pop()!;
        members.push(p);
        if (!outside[p]) open = true;
        const x = p % w;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
          if (q >= 0 && q < shade.length && shade[q] && !labels[q]) {
            labels[q] = id;
            stack.push(q);
          }
        }
      }
      if (!open) {
        for (const p of members) shade[p] = 0;
        shadeCount -= members.length;
      }
    }
  }
  // Teil in Farbe der Basiskleidung (z. B. beiger Mantel): Stoff nicht für Schatten halten.
  const useShade = !(count && shadeCount > count * SHADE_MAX_SHARE);
  if (!useShade) shade.fill(0);

  const alpha = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      if (useShade && shade[i]) {
        alpha[i] = shadeAlpha[i];
        continue;
      }
      // Keine weiche Kante: Die Randpixel des angezogenen Bilds sind schon gegen den Hintergrund geglättet,
      // halbtransparent ergäben sie einen hellen Saum.
      alpha[i] = 255;
    }
  }
  return {
    alpha,
    shade,
    box: count ? [bx0, by0, bx1 + 1, by1 + 1] : null,
    coverage: personCount ? count / personCount : 0,
  };
}

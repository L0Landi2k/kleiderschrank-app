/**
 * Person vom schlichten Studiohintergrund lösen (ohne React/Expo, ohne KI, läuft im Freisteller-Worker).
 *
 * Persönliches Modell und Anprobe-Foto haben immer denselben ruhigen, hellen Hintergrund: Alles, was vom Rand aus
 * zusammenhängend danach aussieht, fällt weg. Die eingebauten Modelle liegen fertig freigestellt in der App
 * (`assets/studio/cut-*.webp`); die Kleidung kommt über `studioCut.ts` dazu.
 */

type Rgba = Uint8ClampedArray | Uint8Array;

export interface PersonMatte {
  /** RGBA (w×h×4): Person mit weicher Kante ohne Hintergrundfarbe, sonst durchsichtig. */
  rgba: Uint8ClampedArray;
  /** Rahmen der Person in Pixeln [x0, y0, x1, y1). */
  box: [number, number, number, number];
  /** Anteil der Person am Bild. */
  coverage: number;
  /** false: Das Ergebnis ist kein plausibler Mensch vor schlichtem Hintergrund, lieber nicht zeigen. */
  reliable: boolean;
}

/** Farbabweichung (ohne Helligkeit), bis zu der ein Pixel Hintergrund sein kann. */
const CHROMA = 9;
/** Helligkeitsabweichung nach unten bzw. oben. */
const DARKER = 16;
const BRIGHTER = 13;
/** Bodenschatten an den Füßen: deutlich dunkler, aber ohne eigene Farbe. */
const SHADOW = 95;
/** Größter Helligkeitssprung zwischen Nachbarn, über den die Hintergrundfläche weiterwächst. */
const STEP = 7;
/** Am Boden steiler: Kontaktschatten unter den Sohlen. */
const STEP_FLOOR = 15;
/** Zwischen Arm und Körper färbt die Haut den Hintergrund leicht mit. */
const POCKET = { darker: 45, chroma: 15 } as const;

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Löst ein kleines lineares Gleichungssystem (Gauß mit Zeilentausch). */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    [b[i], b[p]] = [b[p], b[i]];
    const d = a[i][i] || 1e-9;
    for (let r = i + 1; r < n; r++) {
      const f = a[r][i] / d;
      for (let c = i; c < n; c++) a[r][c] -= f * a[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= a[i][c] * x[c];
    x[i] = s / (a[i][i] || 1e-9);
  }
  return x;
}

/** Glatter Hintergrund (Polynom 3. Grades je Kanal), geschätzt aus `mask`. */
function fitBackdrop(img: Rgba, mask: Uint8Array, w: number, h: number): Float32Array {
  const K = 10;
  const basis = (x: number, y: number, out: number[]) => {
    out[0] = 1; out[1] = x; out[2] = y; out[3] = x * x; out[4] = x * y; out[5] = y * y;
    out[6] = x * x * x; out[7] = x * x * y; out[8] = x * y * y; out[9] = y * y * y;
  };
  const ata = Array.from({ length: K }, () => new Array<number>(K).fill(0));
  const atb = [0, 1, 2].map(() => new Array<number>(K).fill(0));
  const v = new Array<number>(K).fill(0);
  const step = Math.max(1, Math.round(w / 180));
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = y * w + x;
      if (!mask[i]) continue;
      basis((x / w) * 2 - 1, (y / h) * 2 - 1, v);
      for (let a = 0; a < K; a++) {
        for (let b = 0; b < K; b++) ata[a][b] += v[a] * v[b];
        for (let c = 0; c < 3; c++) atb[c][a] += v[a] * img[i * 4 + c];
      }
    }
  }
  const coef = atb.map((b) => solve(ata.map((r) => r.slice()), b.slice()));
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      basis((x / w) * 2 - 1, (y / h) * 2 - 1, v);
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let k = 0; k < K; k++) s += coef[c][k] * v[k];
        out[(y * w + x) * 3 + c] = s;
      }
    }
  }
  return out;
}

/** 3×3-Mittel, dämpft Bildrauschen vor dem Vergleich. */
function smooth(img: Rgba, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(h - 1, Math.max(0, y + dy));
          for (let dx = -1; dx <= 1; dx++) s += img[(yy * w + Math.min(w - 1, Math.max(0, x + dx))) * 4 + c];
        }
        out[(y * w + x) * 3 + c] = s / 9;
      }
    }
  }
  return out;
}

/** Fläche vom Bildrand aus: `ok` entscheidet je Pixel, Sprünge über `STEP` halten an. */
function flood(ok: (i: number, y: number) => boolean, light: Float32Array, w: number, h: number, floor = h): Uint8Array {
  const out = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const add = (i: number, y: number) => {
    if (out[i] || !ok(i, y)) return;
    out[i] = 1;
    queue[tail++] = i;
  };
  for (let y = 0; y < h; y++) {
    add(y * w, y);
    add(y * w + w - 1, y);
  }
  for (let x = 0; x < w; x++) {
    add(x, 0);
    add((h - 1) * w + x, h - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    const y = (i - x) / w;
    const l = light[i];
    const jump = y > floor ? STEP_FLOOR : STEP;
    if (x > 0 && Math.abs(light[i - 1] - l) < jump) add(i - 1, y);
    if (x < w - 1 && Math.abs(light[i + 1] - l) < jump) add(i + 1, y);
    if (y > 0 && Math.abs(light[i - w] - l) < jump) add(i - w, y - 1);
    if (y < h - 1 && Math.abs(light[i + w] - l) < jump) add(i + w, y + 1);
  }
  return out;
}

/** Oberste und unterste Zeile mit nennenswert Fläche (-1, wenn nichts da ist). */
function extent(m: Uint8Array, w: number, h: number): [number, number] {
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < h; y++) {
    let k = 0;
    for (let x = 0; x < w; x++) k += m[y * w + x];
    if (k >= w * 0.02) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  return [top, bottom];
}

/** Wächst (`on` = 1) bzw. schrumpft (0) eine Fläche um einen Pixel (Vierernachbarn). */
function step1(m: Uint8Array, w: number, h: number, on: 0 | 1): Uint8Array {
  const out = m.slice();
  for (let i = 0; i < m.length; i++) {
    if (m[i] === on) continue;
    const x = i % w;
    if ((x > 0 && m[i - 1] === on) || (x < w - 1 && m[i + 1] === on) || (i >= w && m[i - w] === on) || (i + w < w * h && m[i + w] === on)) out[i] = on;
  }
  return out;
}

const grow = (m: Uint8Array, w: number, h: number, n: number, on: 0 | 1 = 1) => {
  let out = m;
  for (let k = 0; k < n; k++) out = step1(out, w, h, on);
  return out;
};

/** Mehrheit im Quadrat mit Radius `r`. */
function majority(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const W = w + 1;
  const sum = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += m[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const out = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r) * W;
    const yb = Math.min(h, y + r + 1) * W;
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r);
      const xb = Math.min(w, x + r + 1);
      if ((sum[yb + xb] - sum[ya + xb] - sum[yb + xa] + sum[ya + xa]) * 2 > ((yb - ya) / W) * (xb - xa)) out[y * w + x] = 1;
    }
  }
  return out;
}

/** Nur die größte Fläche und alles, was mindestens `share` davon hat. */
export function mainParts(m: Uint8Array, w: number, h: number, share: number): Uint8Array {
  const label = new Int32Array(m.length);
  const size = [0];
  const stack: number[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || label[s]) continue;
    const id = size.length;
    let n = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      n++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < m.length && m[j] && !label[j]) {
          label[j] = id;
          stack.push(j);
        }
      }
    }
    size.push(n);
  }
  const max = size.reduce((a, b) => Math.max(a, b), 0);
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) if (label[i] && size[label[i]] >= max * share) out[i] = 1;
  return out;
}

export interface PersonHints {
  /** Grobe Personenmaske des Freistell-Modells (0–255, w×h): Form ist sicher, die Kante auf einige Pixel ungenau. */
  guide?: Uint8Array;
}

/** Mit Maske: sicher Person bzw. sicher Hintergrund. */
const SURE_PERSON = 235;
const SURE_BACKDROP = 12;
/** Außerhalb der Maskenkante darf der Hintergrund deutlich dunkler sein (Verlauf, Schlagschatten). */
const GUIDED_DARKER = 60;
/** Innerhalb der Maskenkante zählt nur, was dem Hintergrund fast gleicht: sonst fransen weiße Shirts und Sneaker aus. */
const TIGHT = { darker: 7, brighter: 5, chroma: 6 } as const;

/** Hintergrundfarbe je Pixel als Mittel des sicheren Hintergrunds in der Nähe (großes Fenster, wo nahe nichts liegt). */
function localBackdrop(img: Rgba, sure: Uint8Array, w: number, h: number): Float32Array {
  const W = w + 1;
  const sums = [0, 1, 2, 3].map(() => new Float64Array(W * (h + 1)));
  for (let y = 0; y < h; y++) {
    const row = [0, 0, 0, 0];
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (sure[i]) {
        for (let c = 0; c < 3; c++) row[c] += img[i * 4 + c];
        row[3]++;
      }
      const q = (y + 1) * W + x + 1;
      for (let c = 0; c < 4; c++) sums[c][q] = sums[c][q - W] + row[c];
    }
  }
  const out = new Float32Array(w * h * 3);
  const radii = [0.02, 0.05, 0.12, 0.3, 1].map((r) => Math.max(4, Math.round(r * w)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (const r of radii) {
        const xa = Math.max(0, x - r);
        const xb = Math.min(w, x + r + 1);
        const ya = Math.max(0, y - r) * W;
        const yb = Math.min(h, y + r + 1) * W;
        const box = (s: Float64Array) => s[yb + xb] - s[ya + xb] - s[yb + xa] + s[ya + xa];
        const k = box(sums[3]);
        if (k < 40 && r !== radii[radii.length - 1]) continue;
        for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = k ? box(sums[c]) / k : 220;
        break;
      }
    }
  }
  return out;
}

/** Eingeschlossene Hintergrundflecken (zwischen Arm und Körper, zwischen den Beinen). */
function openPockets(person: Uint8Array, isBackdrop: (i: number) => boolean, w: number, h: number, maxWidth: number): Uint8Array {
  const cand = new Uint8Array(w * h);
  for (let i = 0; i < cand.length; i++) if (person[i] && isBackdrop(i)) cand[i] = 1;
  const core = grow(cand, w, h, 1, 0);
  const seen = new Uint8Array(w * h);
  const out = person.slice();
  const minSize = Math.max(12, w * h * 0.00006);
  for (let s = 0; s < core.length; s++) {
    if (!core[s] || seen[s]) continue;
    const members = [s];
    seen[s] = 1;
    // Mittlere Breite je Zeile: Ein Spalt ist schmal, helle Basiskleidung über dem Bauch breit.
    let y0 = h;
    let y1 = 0;
    for (let k = 0; k < members.length; k++) {
      const i = members[k];
      const x = i % w;
      const y = (i - x) / w;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < core.length && core[j] && !seen[j]) {
          seen[j] = 1;
          members.push(j);
        }
      }
    }
    if (members.length < minSize || members.length / (y1 - y0 + 1) > maxWidth) continue;
    for (const i of members) {
      out[i] = 0;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < cand.length && cand[j]) out[j] = 0;
    }
  }
  return out;
}

export function personMatte(img: Rgba, w: number, h: number, hints: PersonHints = {}): PersonMatte {
  const n = w * h;
  const { guide } = hints;
  const S = smooth(img, w, h);
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) light[i] = luma(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]);
  let bg: Float32Array;
  const near = (i: number, darker: number, brighter: number, chroma: number) => {
    const dl = light[i] - luma(bg[i * 3], bg[i * 3 + 1], bg[i * 3 + 2]);
    if (dl < -darker || dl > brighter) return false;
    let c2 = 0;
    for (let c = 0; c < 3; c++) c2 += (S[i * 3 + c] - bg[i * 3 + c] - dl) ** 2;
    return Math.sqrt(c2) < chroma;
  };
  const invert = (m: Uint8Array) => m.map((v) => (v ? 0 : 1)) as Uint8Array;
  let person: Uint8Array;

  // Hintergrund erst aus den Rändern schätzen, dann aus der gefundenen Fläche genauer.
  const inner = guide ? grow(guide.map((v) => (v > SURE_PERSON ? 1 : 0)), w, h, Math.max(2, Math.round(w * 0.004)), 0) : undefined;
  const outer = guide ? grow(guide.map((v) => (v > SURE_BACKDROP ? 1 : 0)), w, h, 3) : undefined;
  let bgMask: Uint8Array = new Uint8Array(n);
  const rim = Math.max(3, Math.round(w * 0.12));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (outer ? !outer[y * w + x] : x < rim || x >= w - rim || y < h * 0.03) bgMask[y * w + x] = 1;
  bg = guide ? localBackdrop(img, bgMask, w, h) : fitBackdrop(img, bgMask, w, h);
  if (guide && inner && outer) {
    const backdrop = (i: number) => {
      if (!outer[i]) return true;
      if (inner[i]) return false;
      return guide[i] > 127 ? guide[i] < 190 && near(i, TIGHT.darker, TIGHT.brighter, TIGHT.chroma) : near(i, GUIDED_DARKER, BRIGHTER, CHROMA) || guide[i] < 40;
    };
    person = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (!backdrop(i)) person[i] = 1;
    // Kante beruhigen: Mehrheit der Umgebung, damit an hellem Stoff keine Zacken stehen bleiben.
    person = majority(majority(person, w, h, 3), w, h, 2);
    bg = localBackdrop(img, grow(person, w, h, 2).map((v) => (v ? 0 : 1)), w, h);
  } else {
    const backdrop = (i: number) => near(i, DARKER, BRIGHTER, CHROMA);
    for (let pass = 0; pass < 2; pass++) {
      bgMask = flood(backdrop, light, w, h);
      bg = fitBackdrop(img, bgMask, w, h);
    }
    bgMask = flood(backdrop, light, w, h);
    // Füße finden, dort zusätzlich den Bodenschatten zum Hintergrund zählen.
    person = mainParts(invert(bgMask), w, h, 0.02);
    const [top0, bottom0] = extent(person, w, h);
    if (top0 >= 0) {
      const floor = top0 + (bottom0 - top0) * 0.9;
      bgMask = flood((i, y) => (y > floor ? near(i, SHADOW, BRIGHTER, CHROMA) : backdrop(i)), light, w, h, floor);
      person = invert(bgMask);
    }
    // Ab hier zählt die Farbe direkt daneben (Verläufe, Schatten).
    bg = localBackdrop(img, grow(bgMask, w, h, 2, 0), w, h);
    person = openPockets(person, (i) => near(i, POCKET.darker, BRIGHTER, POCKET.chroma), w, h, w * 0.07);
  }
  person = mainParts(grow(grow(person, w, h, 1, 0), w, h, 1), w, h, 0.02);

  let count = 0;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  const rgba = new Uint8ClampedArray(n * 4);
  // Kante: Deckkraft aus der Mischung von Hintergrund und nächstem sicheren Innenpixel, Farbe ohne Hintergrundanteil.
  const deep = grow(person, w, h, 3, 0);
  const from = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) if (deep[i]) { from[i] = i; queue[tail++] = i; }
  const reach = grow(person, w, h, 1);
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= n || from[j] >= 0 || !reach[j]) continue;
      from[j] = from[i];
      queue[tail++] = j;
    }
  }
  for (let i = 0; i < n; i++) {
    if (!reach[i]) continue;
    const o = i * 4;
    const f = from[i];
    let a = 1;
    if (!deep[i] && f >= 0) {
      let num = 0;
      let den = 0;
      for (let c = 0; c < 3; c++) {
        const d = S[f * 3 + c] - bg[i * 3 + c];
        num += (img[o + c] - bg[i * 3 + c]) * d;
        den += d * d;
      }
      // Fast gleiche Farben (weißes Shirt): die Mischung ist nicht lösbar, die Fläche entscheidet.
      a = den > 900 ? Math.min(1, Math.max(0, (num / den - 0.08) / 0.8)) : person[i] ? 1 : 0;
      if (!person[i]) a = Math.min(a, 0.5);
    } else if (!deep[i]) a = person[i];
    if (a <= 0.02) continue;
    rgba[o + 3] = Math.round(a * 255);
    for (let c = 0; c < 3; c++) {
      const own = a >= 0.99 ? img[o + c] : (img[o + c] - (1 - a) * bg[i * 3 + c]) / a;
      rgba[o + c] = f >= 0 && a < 0.99 ? own * 0.4 + S[f * 3 + c] * 0.6 : own;
    }
    if (a > 0.5) {
      count++;
      const x = i % w;
      const y = (i - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const coverage = count / n;
  const tall = (y1 - y0) / h;
  return { rgba, box: [x0, y0, x1 + 1, y1 + 1], coverage, reliable: count > 0 && coverage > 0.08 && coverage < 0.6 && tall > 0.6 && x0 > 0 && x1 < w - 1 };
}

/**
 * Freigestelltes Anprobe-Foto in den Rahmen des Modells setzen: höchstens so groß wie das Modell, Mitte auf Mitte, Füße auf demselben Boden.
 * Die Bild-KI liefert 3:4, das eingebaute Modell ist 9:16; ohne Umrechnung stünde die Person gestaucht auf der Bühne.
 * Ausgerichtet wird an der Bildmitte, nicht am Körperrahmen: Eine Handtasche macht ihn einseitig breiter.
 */
export function placeOnModel(box: readonly number[], model: readonly number[], w: number, h: number, aspect: number): { width: number; scale: number; dx: number; dy: number } {
  const width = Math.round(h * aspect);
  // Nie größer als das Modell, sonst ragt der Kopf in die Leiste oben.
  const scale = Math.min(1, ((model[3] - model[1]) * h) / Math.max(1, box[3] - box[1]));
  return { width, scale, dx: (width - w * scale) / 2, dy: model[3] * h - box[3] * scale };
}

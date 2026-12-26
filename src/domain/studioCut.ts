import { COVER_ALPHA } from './fitMask';
import { mainParts } from './personMatte';

/**
 * Outfit ohne Studiohintergrund zusammenlegen (ohne React/Expo, ohne KI, läuft im Freisteller-Worker).
 *
 * Die angepassten Ebenen sind für den grauen Studiohintergrund gemacht: Neben schmalen Teilen decken sie den Körper mit
 * Hintergrundfarbe ab, neben Jacken liegt ein Saum. Vor einer Kulisse wären das helle Ränder. Hier liegt alles auf dem
 * freigestellten Modell; Abdeckung und Saum werden zu Löchern statt zu Farbe.
 */

type Rgba = Uint8ClampedArray | Uint8Array;

export interface CutLayer {
  /** Ebene in voller Bildgröße (w×h×4). */
  rgba: Rgba;
  /** Saum neben der Jacke in voller Bildgröße (siehe `outerwearHalo`), liegt unter der Ebene. */
  halo?: Rgba;
  /** Reingestecktes Oberteil: unterhalb von `line` nur außerhalb von `span` sichtbar (Pixel). */
  clip?: { line: number; span: readonly [number, number] };
}

const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
/** Saum: So farblos und so nah an der Helligkeit des Hintergrunds ist nur der Hintergrund des KI-Bilds. */
const HALO_CHROMA = 16;
const HALO_LIGHT = 30;
/** Halbdurchsichtiger Schleier (heller Bodenschein neben Schuhen): darf etwas dunkler sein als der Saum. */
const HAZE_LIGHT = 55;

/** Neben einer Abdeckung ist die Stoffkante mit Hintergrund gemischt: weich auslaufen lassen, Farbe von weiter innen. */
function edgeOf(rgba: Rgba, i: number, w: number, n: number): { a: number; from: number } | null {
  const x = i % w;
  for (const near of [1, 2]) {
    for (const step of [-1, 1, -w, w]) {
      if ((step === -1 && x < near) || (step === 1 && x >= w - near)) continue;
      const c = i + step * near;
      if (c < 0 || c >= n || rgba[c * 4 + 3] !== COVER_ALPHA) continue;
      const f = i - step * (4 - near);
      const inside = f >= 0 && f < n && rgba[f * 4 + 3] === 255 && Math.abs((f % w) - x) < 4;
      return { a: near === 1 ? 0.4 : 0.9, from: inside ? f : i };
    }
  }
  return null;
}

/** `model` = freigestelltes Modell, `base` = dasselbe Modell mit Hintergrund. Ebenen von unten nach oben. */
export function composeCut(model: Rgba, base: Rgba, layers: readonly CutLayer[], w: number, h: number): Uint8ClampedArray {
  const n = w * h;
  const out = new Uint8ClampedArray(model);
  // Helligkeit des Hintergrunds je Zeile, vom linken und rechten Rand des Basisbilds.
  const backdrop = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    const l = (y * w + 2) * 4;
    const r = (y * w + w - 3) * 4;
    backdrop[y] = Math.min(luma(base[l], base[l + 1], base[l + 2]), luma(base[r], base[r + 1], base[r + 2]));
  }
  const pale = (img: Rgba, i: number, below: number) => {
    const o = i * 4;
    return Math.max(img[o], img[o + 1], img[o + 2]) - Math.min(img[o], img[o + 1], img[o + 2]) <= HALO_CHROMA && luma(img[o], img[o + 1], img[o + 2]) >= backdrop[Math.floor(i / w)] - below;
  };
  for (const { rgba, halo, clip } of layers) {
    if (halo) {
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        if (halo[o + 3] && out[o + 3] && pale(halo, i, HALO_LIGHT)) out[o + 3] = (out[o + 3] * (255 - halo[o + 3])) / 255;
      }
    }
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const raw = rgba[o + 3];
      if (!raw) continue;
      if (clip && i >= Math.round(clip.line) * w) {
        const x = i % w;
        if (x >= clip.span[0] && x < clip.span[1]) continue;
      }
      if (raw === COVER_ALPHA) {
        out[o + 3] = 0;
        continue;
      }
      if (raw < COVER_ALPHA && !out[o + 3] && pale(rgba, i, HAZE_LIGHT)) continue;
      let a = raw / 255;
      let from = o;
      if (raw === 255) {
        const edge = edgeOf(rgba, i, w, n);
        if (edge) {
          a = edge.a;
          from = edge.from * 4;
          // Unter der Kante lag nur Körper, der hier schmaler ist: nicht durchscheinen lassen.
          out[o + 3] = 0;
        }
      }
      const under = (out[o + 3] / 255) * (1 - a);
      const sum = a + under;
      if (sum <= 0) continue;
      for (let c = 0; c < 3; c++) out[o + c] = (rgba[from + c] * a + out[o + c] * under) / sum;
      out[o + 3] = Math.round(sum * 255);
    }
  }
  // Krümel neben der Person (Reste von Kanten kleiner Löcher) entfernen.
  const solid = new Uint8Array(n);
  for (let i = 0; i < n; i++) solid[i] = out[i * 4 + 3] > 60 ? 1 : 0;
  const parts = mainParts(solid, w, h, 0.004);
  for (let i = 0; i < n; i++) if (solid[i] && !parts[i]) out[i * 4 + 3] = 0;
  return out;
}

import { COLOR_INFO } from './catalog';
import { COLOR_NAMES, type ColorName } from './types';

export interface Hsl {
  h: number; // 0..360
  s: number; // 0..1
  l: number; // 0..1
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

/** true, wenn auf der Farbe dunkle Schrift besser lesbar ist. */
export function isLightColor(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150;
}

/**
 * Ordnet einen beliebigen Hex-Wert der nächsten Farbfamilie zu. Dient als
 * Rückfall, wenn keine KI-Analyse verfügbar ist, und zur Plausibilisierung.
 */
export function nearestColorName(hex: string): ColorName {
  const { h, s, l } = hexToHsl(hex);
  // Unbunte und fast unbunte Töne.
  if (l < 0.12) return 'black';
  if (s < 0.1) {
    if (l > 0.9) return 'white';
    if (l < 0.2) return 'black';
    return l > 0.72 ? 'silver' : 'grey';
  }
  if (l > 0.93) return 'white';
  // Dunkles, kühles Blau.
  if (h >= 200 && h <= 260 && l < 0.28) return 'navy';
  // Erdtöne (gelb-orange Bereich mit geringer Sättigung).
  if (h >= 20 && h <= 55) {
    if (s < 0.45) {
      if (l > 0.85) return 'cream';
      if (l > 0.66) return 'beige';
      if (l > 0.45) return h > 42 ? 'khaki' : 'camel';
      return 'brown';
    }
    if (l < 0.32) return 'brown';
  }
  if (h < 20 && l < 0.3 && s < 0.6) return 'brown';
  if (h >= 55 && h <= 95 && s < 0.5 && l < 0.5) return 'olive';
  if (h >= 195 && h <= 235 && s < 0.4 && l >= 0.28 && l < 0.65) return 'denim';

  let best: ColorName = 'grey';
  let bestD = Infinity;
  const [r, g, b] = hexToRgb(hex);
  for (const name of COLOR_NAMES) {
    const [r2, g2, b2] = hexToRgb(COLOR_INFO[name].hex);
    const rm = (r + r2) / 2;
    // „Redmean“-Abstand: günstige Näherung an wahrgenommene Farbdifferenz.
    const d = (2 + rm / 256) * (r - r2) ** 2 + 4 * (g - g2) ** 2 + (2 + (255 - rm) / 256) * (b - b2) ** 2;
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

export function pairKey(a: ColorName, b: ColorName): string {
  return a <= b ? `${a}|${b}` : `${b}|${a}`;
}

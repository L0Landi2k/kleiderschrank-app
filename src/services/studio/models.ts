/** Modellauswahl ohne Abhängigkeiten (testbar). */
/** best = Pro, fast = Nano Banana 2.1, lite = Nano Banana 2 Lite (am schnellsten, für die Anprobe). */
export type ModelQuality = 'best' | 'fast' | 'lite';

/**
 * Bevorzugte Modelle (Stand 11/2026, per ListModels geprüft). Fehlen sie,
 * greift die Heuristik unten, damit neue Modellnamen ohne Update funktionieren.
 */
const PREFERRED: Record<ModelQuality, string[]> = {
  best: ['gemini-3-pro-image', 'gemini-3-pro-image-preview'],
  fast: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image'],
  lite: ['gemini-3.1-flash-lite-image'],
};

/** Wählt das passende Modell: höchste Version, Pro für „best“, Flash für „fast“. */
export function pickModel(models: string[], quality: ModelQuality): string | undefined {
  const preferred = PREFERRED[quality].find((m) => models.includes(m));
  if (preferred) return preferred;
  const version = (name: string) => (name.match(/\d+(\.\d+)?/g) ?? ['0']).map(Number);
  const newer = (a: string, b: string) => {
    const va = version(a);
    const vb = version(b);
    for (let i = 0; i < Math.max(va.length, vb.length); i++) if ((va[i] ?? 0) !== (vb[i] ?? 0)) return (vb[i] ?? 0) - (va[i] ?? 0);
    // Stabile Modelle vor „preview“/„exp“.
    return Number(/preview|exp/.test(a)) - Number(/preview|exp/.test(b));
  };
  const pro = models.filter((m) => /pro/i.test(m)).sort(newer);
  const fast = models.filter((m) => !/pro|lite/i.test(m)).sort(newer);
  const lite = models.filter((m) => /lite/i.test(m)).sort(newer);
  if (quality === 'lite') return lite[0] ?? fast[0] ?? pro[0];
  return quality === 'best' ? (pro[0] ?? fast[0]) : (fast[0] ?? pro[0]);
}

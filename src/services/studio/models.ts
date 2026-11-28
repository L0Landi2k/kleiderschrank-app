/** Modellauswahl ohne Abhängigkeiten (testbar). */
export type ModelQuality = 'best' | 'fast';

/** Wählt das passende Modell: höchste Version, Pro für „best“, Flash für „fast“. */
export function pickModel(models: string[], quality: ModelQuality): string | undefined {
  const version = (name: string) => (name.match(/\d+(\.\d+)?/g) ?? ['0']).map(Number);
  const newer = (a: string, b: string) => {
    const va = version(a);
    const vb = version(b);
    for (let i = 0; i < Math.max(va.length, vb.length); i++) if ((va[i] ?? 0) !== (vb[i] ?? 0)) return (vb[i] ?? 0) - (va[i] ?? 0);
    // Stabile Modelle vor „preview“/„exp“.
    return Number(/preview|exp/.test(a)) - Number(/preview|exp/.test(b));
  };
  const pro = models.filter((m) => /pro/i.test(m)).sort(newer);
  const fast = models.filter((m) => !/pro/i.test(m)).sort(newer);
  return quality === 'best' ? (pro[0] ?? fast[0]) : (fast[0] ?? pro[0]);
}

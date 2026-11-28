/**
 * Automatische Modellwahl für Shop-Fotos, ohne Abhängigkeiten (testbar):
 * erst das Standardmodell, Prüfung durch Claude, bei Mängeln einmal Pro.
 */
export interface Check {
  score: number;
  passed: boolean;
}

export interface Candidate {
  dataUri: string;
  model: string;
  check?: Check;
}

export type Mode = 'auto' | 'fast' | 'best';

export async function generateWithQuality(
  mode: Mode,
  generate: (quality: 'fast' | 'best') => Promise<Candidate>,
  check?: (c: Candidate) => Promise<Check | undefined>,
): Promise<Candidate> {
  const first = await generate(mode === 'best' ? 'best' : 'fast');
  if (mode !== 'auto' || !check) return first;
  first.check = await check(first);
  // Prüfung nicht möglich (z. B. kein Claude-Schlüssel) oder bestanden → fertig.
  if (!first.check || first.check.passed) return first;
  const retry = await generate('best').catch(() => null);
  if (!retry) return first;
  retry.check = await check(retry);
  return (retry.check?.score ?? 0) >= first.check.score ? retry : first;
}

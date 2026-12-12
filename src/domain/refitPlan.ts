/**
 * Neues persönliches Modell (oder neue Anpass-Version): Welche Teile werden sofort neu angepasst?
 *
 * Neu angepasst wird „nach und nach“: Teile ohne jede Ebene (gerade aufgenommen) und die meistgetragenen
 * Teile sofort, alle anderen erst, wenn sie im Studio gebraucht werden. Das Ergebnis ist dasselbe, seltene
 * Teile brauchen nur beim ersten Antippen einige Sekunden. Ein Wechsel kostet so typisch ca. 3 $ statt bis
 * zu 25 $ bei einem großen Schrank (10 ct je Teil).
 */

/** So viele bereits angepasste Teile werden nach einem Modellwechsel sofort neu angepasst. */
export const REFIT_EAGER = 30;

export interface RefitCandidate {
  id: string;
  /** Hat schon eine (veraltete) Ebene, z. B. für das vorige Modell. */
  stale: boolean;
  wearCount: number;
  createdAt: number;
}

/** IDs, die jetzt angepasst werden sollen: alle ohne Ebene, dazu die `limit` meistgetragenen veralteten. */
export function eagerRefits(candidates: RefitCandidate[], priority: string[] = [], limit: number = REFIT_EAGER): string[] {
  const fresh = candidates.filter((c) => !c.stale).map((c) => c.id);
  const stale = candidates
    .filter((c) => c.stale)
    .sort((a, b) => b.wearCount - a.wearCount || b.createdAt - a.createdAt)
    .slice(0, limit)
    .map((c) => c.id);
  const known = new Set(candidates.map((c) => c.id));
  const first = priority.filter((id) => known.has(id));
  return [...new Set([...first, ...fresh, ...stale])];
}

/**
 * Aufräumen der Shop-Anproben: Gemerktes bleibt, alles andere verschwindet nach einiger Zeit,
 * damit sich keine Screenshots auf dem Handy sammeln. Übernommene Teile liegen als eigene
 * Kopie im Schrank, die Anprobe darf also auch weg.
 */

/** So lange bleiben nicht gemerkte Anproben in „Zuletzt anprobiert“. */
export const SHOP_KEEP_DAYS = 30;
/** Höchstens so viele nicht gemerkte Anproben (die neuesten bleiben). */
export const SHOP_KEEP_MAX = 40;

const DAY = 24 * 60 * 60 * 1000;

export interface RetainableTryOn {
  id: string;
  createdAt: number;
  saved?: boolean;
  adoptedId?: string;
  status: string;
}

/** IDs der Anproben, die weg können. Laufende und gemerkte (nicht übernommene) bleiben immer. */
export function expiredShopTryOns(items: readonly RetainableTryOn[], now: number): string[] {
  const keep = (i: RetainableTryOn) => (i.saved && !i.adoptedId) || i.status === 'analyzing' || i.status === 'dressing';
  const rest = items.filter((i) => !keep(i)).sort((a, b) => b.createdAt - a.createdAt);
  return rest.filter((i, index) => index >= SHOP_KEEP_MAX || now - i.createdAt > SHOP_KEEP_DAYS * DAY).map((i) => i.id);
}

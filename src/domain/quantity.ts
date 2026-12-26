import type { Garment } from './types';

/** Mehrfach vorhandene Teile („3 weiße Hemden“): ein Eintrag im Schrank mit Anzahl statt drei gleicher. */
export const MAX_QUANTITY = 20;

/** Gleiche Exemplare im Schrank, mindestens eins. */
export function quantityOf(g: Pick<Garment, 'quantity'>): number {
  const n = Math.floor(g.quantity ?? 1);
  return n >= 1 ? Math.min(n, MAX_QUANTITY) : 1;
}

/** Was alle Exemplare zusammen gekostet haben (`price` gilt je Stück). */
export function paidFor(g: Pick<Garment, 'price' | 'quantity'>): number {
  return (g.price ?? 0) * quantityOf(g);
}

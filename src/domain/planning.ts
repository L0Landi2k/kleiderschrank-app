import { addDays } from './rotation';
import type { Garment, PlannedOutfit } from './types';

/**
 * Outfits vorausplanen: reine Hilfen ohne Speicher. Ein Plan je Tag; vergangene, nie bestätigte
 * Pläne zeigt die Oberfläche einfach nicht mehr an.
 */

/** So lange bleiben alte Pläne liegen, bevor sie beim nächsten Planen aufgeräumt werden. */
export const PLAN_KEEP_DAYS = 30;

/** Plan für ein Datum (YYYY-MM-DD). */
export function planFor(planned: readonly PlannedOutfit[], date: string): PlannedOutfit | undefined {
  return planned.find((p) => p.date === date);
}

/** Gültig = alle Teile gibt es noch und keines ist aussortiert. */
export function isPlanValid(plan: PlannedOutfit, garments: readonly Pick<Garment, 'id' | 'archivedAt'>[]): boolean {
  if (!plan.garmentIds.length) return false;
  const byId = new Map(garments.map((g) => [g.id, g]));
  return plan.garmentIds.every((id) => {
    const g = byId.get(id);
    return !!g && !g.archivedAt;
  });
}

/** Gültiger Plan für ein Datum, sonst undefined. */
export function validPlanFor(
  planned: readonly PlannedOutfit[],
  date: string,
  garments: readonly Pick<Garment, 'id' | 'archivedAt'>[],
): PlannedOutfit | undefined {
  const plan = planFor(planned, date);
  return plan && isPlanValid(plan, garments) ? plan : undefined;
}

/** Nächster gültiger Plan ab heute (heute eingeschlossen). */
export function nextPlan(
  planned: readonly PlannedOutfit[],
  today: string,
  garments: readonly Pick<Garment, 'id' | 'archivedAt'>[],
): PlannedOutfit | undefined {
  return [...planned]
    .filter((p) => p.date >= today && isPlanValid(p, garments))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0];
}

/**
 * Fügt einen Plan ein: ersetzt den Plan desselben Tages und räumt Pläne auf, die älter als
 * `PLAN_KEEP_DAYS` sind.
 */
export function upsertPlan(planned: readonly PlannedOutfit[], plan: PlannedOutfit, today: string): PlannedOutfit[] {
  const cutoff = addDays(today, -PLAN_KEEP_DAYS);
  return [...planned.filter((p) => p.date !== plan.date && p.date >= cutoff), plan].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
}

/** Entfernt Teile aus allen Plänen; Pläne ohne Teile fallen weg. */
export function dropGarmentsFromPlans(planned: readonly PlannedOutfit[], removed: ReadonlySet<string>): PlannedOutfit[] {
  return planned
    .map((p) => (p.garmentIds.some((id) => removed.has(id)) ? { ...p, garmentIds: p.garmentIds.filter((id) => !removed.has(id)) } : p))
    .filter((p) => p.garmentIds.length > 0);
}

import { isoDate } from '@/domain/catalog';
import type { QuotaStatus } from '@/domain/plans';
import { wardrobeSummary, type WardrobeSummary } from '@/domain/summary';
import { currentPlan, useAccount } from '@/store/account';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Eigene Teile, die auf die Schrankgröße angerechnet werden: alles außer Demo-Teilen,
 * genau wie beim Hinzufügen (`AddGarmentFlow`), damit Hinweis und Sperre übereinstimmen.
 */
export function useOwnItemCount(): number {
  return useWardrobe((s) => s.garments.filter((g) => !g.demo).length);
}

/** Belegung der Schrankgröße; null im Prototyp (ohne Backend gibt es keine Limits). */
export function useItemUsage(): QuotaStatus | null {
  const status = useAccount((s) => s.status);
  const used = useOwnItemCount();
  const plan = currentPlan(status);
  if (!plan) return null;
  return { key: 'items', used, limit: plan.limits.maxItems, lifetime: false };
}

/** Bilanz des Schranks („Das hast du dir aufgebaut“) aus den Stores. */
export function useWardrobeSummary(): WardrobeSummary {
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const outfits = useWardrobe((s) => s.outfits);
  const prefs = useWardrobe((s) => s.prefs);
  return wardrobeSummary(garments, wearLog, outfits, prefs, isoDate());
}

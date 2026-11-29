import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { PLANS, type Plan, type QuotaKey, type QuotaStatus } from '@/domain/plans';
import { fetchAccount, isBackendMode, releaseGarment, syncGarments, type AccountStatus } from '@/services/backend/api';
import { kvStorage } from '@/services/storage/kv';

/**
 * Konto und Abo-Stufe. Der Server ist maßgeblich; hier liegt der zuletzt
 * bekannte Stand (auch offline sichtbar).
 */
interface AccountState {
  status: AccountStatus | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  clear: () => void;
}

export const useAccount = create<AccountState>()(
  persist(
    (set) => ({
      status: null,
      loading: false,
      error: null,
      refresh: async () => {
        if (!isBackendMode()) return;
        set({ loading: true });
        try {
          set({ status: await fetchAccount(), error: null, loading: false });
        } catch (e) {
          set({ error: e instanceof Error ? e.message : 'Konto nicht erreichbar.', loading: false });
        }
      },
      clear: () => set({ status: null, error: null }),
    }),
    {
      name: 'account-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ status: s.status }),
    },
  ),
);

/** Aktuelle Stufe; ohne Backend (Prototyp mit eigenen Schlüsseln) gibt es keine Limits. */
export function currentPlan(status: AccountStatus | null = useAccount.getState().status): Plan | null {
  if (!isBackendMode()) return null;
  return status ? PLANS[status.user.plan] : PLANS.free;
}

export function quotaOf(key: QuotaKey, status: AccountStatus | null = useAccount.getState().status): QuotaStatus | undefined {
  return status?.quotas.find((q) => q.key === key);
}

/**
 * Darf noch ein Teil in den Schrank? Prüft lokal gegen die Schrankgröße der
 * Stufe, damit die Nutzerin nicht erst nach dem Fotografieren davon erfährt.
 */
export function canAddGarment(localCount: number): { ok: true } | { ok: false; limit: number } {
  const plan = currentPlan();
  if (!plan || localCount < plan.limits.maxItems) return { ok: true };
  return { ok: false, limit: plan.limits.maxItems };
}

/** Beim App-Start: Konto anlegen bzw. prüfen, Schrank abgleichen, Stand laden. */
export async function initAccount(garmentIds: string[]): Promise<void> {
  if (!isBackendMode()) return;
  await syncGarments(garmentIds).catch(() => undefined);
  await useAccount.getState().refresh();
}

/** Teil gelöscht oder Entwurf verworfen: Platz auf dem Server freigeben. */
export function releaseGarmentSlot(id: string): void {
  if (!isBackendMode()) return;
  releaseGarment(id)
    .then(() => useAccount.getState().refresh())
    .catch(() => undefined);
}

/** Dürfen (weitere) Shop-Fotos erzeugt werden? Gratis gibt es nur wenige zum Ausprobieren. */
export function shopPhotosLeft(status: AccountStatus | null = useAccount.getState().status): number {
  const plan = currentPlan(status);
  if (!plan || plan.limits.shopPhotos === 'all') return Number.POSITIVE_INFINITY;
  return Math.max(0, plan.limits.shopPhotos - (quotaOf('shopPhotos', status)?.used ?? 0));
}

/** „Look des Tages“ (oberster Vorschlag automatisch angezogen): ab Plus bzw. im Prototyp ohne Backend. */
export function dailyLookIncluded(status: AccountStatus | null = useAccount.getState().status): boolean {
  const plan = currentPlan(status);
  return !plan || plan.id !== 'free';
}

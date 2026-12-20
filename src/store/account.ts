import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { limitsFor, planHas, PLANS, trialStatus, type Plan, type PlanFeature, type QuotaKey, type QuotaStatus, type TrialStatus } from '@/domain/plans';
import { t } from '@/i18n';
import { fetchAccount, isBackendMode, releaseGarment, syncGarments, type AccountStatus } from '@/services/backend/api';
import { connectPurchases } from '@/services/purchases';
import { kvStorage } from '@/services/storage/kv';
import { backupHydrated, isRestoring, useBackup } from '@/store/backup';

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
        // Abgemeldetes Handy: keine Abfragen mehr, bis wiederhergestellt oder neu begonnen wird.
        if (!isBackendMode() || useBackup.getState().signedOut) return;
        set({ loading: true });
        try {
          const status = await fetchAccount();
          set({ status, error: null, loading: false });
          // Store-Käufe laufen unter der Konto-ID (auch nach einer Wiederherstellung die neue).
          void connectPurchases(status.user.id);
        } catch (e) {
          set({ error: e instanceof Error ? e.message : t('Konto nicht erreichbar.'), loading: false });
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

/**
 * Gehört die Funktion zur aktuellen Stufe? Ohne Backend (Prototyp mit eigenen Schlüsseln) ist alles frei.
 * Die kostenlose Stufe hat keine Abo-Funktionen (`PLAN_FEATURES`).
 */
export function hasFeature(feature: PlanFeature, status: AccountStatus | null = useAccount.getState().status): boolean {
  const plan = currentPlan(status);
  return !plan || planHas(plan.id, feature);
}

/** Wie `hasFeature`, als Hook (für Sperren und Abo-Hinweise). */
export function useFeature(feature: PlanFeature): boolean {
  const status = useAccount((s) => s.status);
  return hasFeature(feature, status);
}

/** Kostenlose Stufe (mit Backend, ohne Abo)? */
export function useIsFree(): boolean {
  const status = useAccount((s) => s.status);
  return currentPlan(status)?.id === 'free';
}

/** Übrige Anproben im aktuellen Zeitraum (kostenlos: die einmalige Kostprobe); ohne Backend unbegrenzt. */
export function tryOnsLeft(status: AccountStatus | null = useAccount.getState().status): number {
  const plan = currentPlan(status);
  if (!plan) return Number.POSITIVE_INFINITY;
  const q = quotaOf('tryOns', status);
  const limit = q?.limit ?? limitsFor(plan.id, !!status?.user.storeTrial).tryOns.count;
  return Math.max(0, limit - (q?.used ?? 0));
}

export function quotaOf(key: QuotaKey, status: AccountStatus | null = useAccount.getState().status): QuotaStatus | undefined {
  return status?.quotas.find((q) => q.key === key);
}

/**
 * Stand der Testphase (nur ohne Abo und mit Backend). Gerechnet wird mit dem Ende, das der
 * Server meldet, damit die Sperre auch offline pünktlich greift.
 */
export function trialOf(status: AccountStatus | null = useAccount.getState().status, now: number = Date.now()): TrialStatus | null {
  const plan = currentPlan(status);
  if (!plan?.trialDays || !status?.user.trialEndsAt) return null;
  return trialStatus(plan, status.user.trialEndsAt - plan.trialDays * 24 * 60 * 60 * 1000, now);
}

/** Testphase vorbei und kein Abo: Heute, Studio und alles mit KI brauchen ein Abo. */
export function isTrialOver(status: AccountStatus | null = useAccount.getState().status): boolean {
  return !!status?.user.trialExpired || !!trialOf(status)?.expired;
}

/** Testphase-Stand als Hook (für Hinweise und Sperren). */
export function useTrial(): TrialStatus | null {
  const status = useAccount((s) => s.status);
  // Abgemeldet: Die Testphase gehört zum umgezogenen Konto, nichts Veraltetes anzeigen.
  const signedOut = useBackup((s) => s.signedOut);
  const trial = signedOut ? null : trialOf(status);
  if (status?.user.trialExpired && trial && !trial.expired) return { ...trial, daysLeft: 0, expired: true };
  return trial;
}

export const MESSAGE_TRIAL_OVER = t('Die kostenlosen Funktionen sind für dieses Konto nicht verfügbar. Mit Plus oder Premium geht es weiter, deine Teile bleiben erhalten.');

/**
 * Darf noch ein Teil in den Schrank? Prüft lokal gegen die Schrankgröße der
 * Stufe, damit die Nutzerin nicht erst nach dem Fotografieren davon erfährt.
 */
export function canAddGarment(localCount: number): { ok: true } | { ok: false; limit: number; reason: 'full' | 'trial' } {
  const plan = currentPlan();
  if (plan && isTrialOver()) return { ok: false, limit: plan.limits.maxItems, reason: 'trial' };
  if (!plan || localCount < plan.limits.maxItems) return { ok: true };
  return { ok: false, limit: plan.limits.maxItems, reason: 'full' };
}

/** Beim App-Start: Konto anlegen bzw. prüfen, Schrank abgleichen, Stand laden. */
export async function initAccount(garmentIds: string[], forSale?: number): Promise<void> {
  if (!isBackendMode()) return;
  // Während einer Wiederherstellung ist der Schrank hier noch leer: kein Abgleich, sonst gibt der Server alle Plätze frei.
  await backupHydrated();
  if (!isRestoring() && !useBackup.getState().signedOut) await syncGarments(garmentIds, forSale).catch(() => undefined);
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
  if (plan && isTrialOver(status)) return 0;
  if (!plan) return Number.POSITIVE_INFINITY;
  const limit = limitsFor(plan.id, !!status?.user.storeTrial).shopPhotos;
  if (limit === 'all') return Number.POSITIVE_INFINITY;
  return Math.max(0, limit - (quotaOf('shopPhotos', status)?.used ?? 0));
}

/** „Look des Tages“ (oberster Vorschlag automatisch angezogen): ab Plus bzw. im Prototyp ohne Backend. */
export function dailyLookIncluded(status: AccountStatus | null = useAccount.getState().status): boolean {
  const plan = currentPlan(status);
  return !plan || plan.id !== 'free';
}

/**
 * Nach einem Kauf: Der Server erfährt ihn per Webhook von RevenueCat, meist binnen Sekunden.
 * Fragt einige Male nach und liefert true, sobald die Stufe angekommen ist.
 */
export async function waitForPlan(plan: Plan['id'], tries = 8, delayMs = 2500): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    await useAccount.getState().refresh();
    if (useAccount.getState().status?.user.plan === plan) return true;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return false;
}

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { HouseholdStatus, PartnerSuggestion, SharedWardrobe } from '@/domain/household';
import { kvStorage } from '@/services/storage/kv';

/**
 * Haushalt (Partner verknüpfen): Zwischenspeicher dessen, was der Server weiß, damit die App sofort etwas zeigt.
 * Bewusst nicht in der Cloud-Sicherung: Nach einem Handywechsel kommt alles wieder vom Server.
 */
export interface HouseholdState {
  status: HouseholdStatus | null;
  hydrated: boolean;
  /** Eigener Einladungscode (der Server kennt nur den Hash, daher hier gemerkt, bis er eingelöst oder abgelaufen ist). */
  invite: { code: string; expiresAt: number } | null;
  /** Kennung des zuletzt hochgeladenen geteilten Schranks (Änderungen erkennen). */
  shareSig: string | null;
  partnerWardrobe: SharedWardrobe | null;
  partnerEtag: string | null;
  incoming: PartnerSuggestion[];
  outgoing: PartnerSuggestion[];
  // Nur zur Laufzeit:
  loading: boolean;
  sharing: boolean;
  /** Lokale Adressen der geladenen Bilder des Partners (Dateiname → Adresse). */
  partnerUris: Record<string, string>;
  partnerProgress: { done: number; total: number } | null;
}

const EMPTY = {
  status: null,
  invite: null,
  shareSig: null,
  partnerWardrobe: null,
  partnerEtag: null,
  incoming: [] as PartnerSuggestion[],
  outgoing: [] as PartnerSuggestion[],
  partnerUris: {} as Record<string, string>,
  partnerProgress: null,
};

export const useHouseholdStore = create<HouseholdState & { reset: () => void }>()(
  persist(
    (set) => ({
      ...EMPTY,
      hydrated: false,
      loading: false,
      sharing: false,
      reset: () => set({ ...EMPTY, loading: false, sharing: false }),
    }),
    {
      name: 'household-v1',
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ status, invite, shareSig, partnerWardrobe, partnerEtag, incoming, outgoing }) => ({ status, invite, shareSig, partnerWardrobe, partnerEtag, incoming, outgoing }),
      onRehydrateStorage: () => () => useHouseholdStore.setState({ hydrated: true }),
    },
  ),
);

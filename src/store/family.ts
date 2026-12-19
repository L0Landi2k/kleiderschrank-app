import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { EMPTY_FAMILY, type FamilyDoc } from '@/domain/children';
import { kvStorage } from '@/services/storage/kv';

/**
 * Kinderprofile: letzter Stand vom Server plus eigene, noch nicht übertragene Änderungen (`dirty`).
 * Bewusst nicht in der Cloud-Sicherung: Die Liste liegt am Konto bzw. Haushalt und kommt vom Server zurück.
 */
export interface FamilyState {
  /** null = noch nie geladen. */
  info: { enabled: boolean; maxChildren: number; itemsPerChild: number; shared: boolean; baby?: boolean; babyDemo?: boolean } | null;
  doc: FamilyDoc;
  /** Stand des Servers, auf dem `doc` aufbaut. */
  rev: number;
  dirty: boolean;
  hydrated: boolean;
}

const EMPTY = { info: null, doc: EMPTY_FAMILY, rev: 0, dirty: false };

export const useFamilyStore = create<FamilyState & { reset: () => void }>()(
  persist(
    (set) => ({
      ...EMPTY,
      hydrated: false,
      reset: () => set({ ...EMPTY }),
    }),
    {
      name: 'family-v1',
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ info, doc, rev, dirty }) => ({ info, doc, rev, dirty }),
      onRehydrateStorage: () => () => useFamilyStore.setState({ hydrated: true }),
    },
  ),
);

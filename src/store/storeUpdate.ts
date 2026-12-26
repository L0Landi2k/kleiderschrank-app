import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStorage } from '@/services/storage/kv';

interface StoreUpdateState {
  hydrated: boolean;
  /** Mit „Später“ ausgeblendete Store-Fassung und wann. */
  snoozed: { build: number; at: number } | null;
  snooze: (build: number) => void;
}

/** Ausgeblendeter Hinweis auf eine neue Store-Fassung; gehört zum Gerät und kommt deshalb bewusst nicht in die Sicherung. */
export const useStoreUpdate = create<StoreUpdateState>()(
  persist(
    (set) => ({
      hydrated: false,
      snoozed: null,
      snooze: (build) => set({ snoozed: { build, at: Date.now() } }),
    }),
    {
      name: 'store-update-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({ snoozed: s.snoozed }),
      onRehydrateStorage: () => () => useStoreUpdate.setState({ hydrated: true }),
    },
  ),
);

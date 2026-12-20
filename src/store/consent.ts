import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { acceptConsent, EMPTY_CONSENT, needsConsent, withdrawConsent, type ConsentRecord } from '@/domain/legal';
import { kvStorage } from '@/services/storage/kv';

/**
 * Einwilligungen auf diesem Gerät (eigener Schlüssel `consent-v1`).
 *
 * Bewusst NICHT in der Cloud-Sicherung: Eine Einwilligung gilt für die Installation, auf der sie
 * gegeben wurde. Nach einem Handywechsel fragt die App neu, das ist auch der sauberere Nachweis.
 */
interface ConsentState extends ConsentRecord {
  hydrated: boolean;
  accept: (crashReports: boolean, usageStats?: boolean) => void;
  setCrashReports: (on: boolean) => void;
  setUsageStats: (on: boolean) => void;
  setBodyPhoto: (on: boolean) => void;
  withdraw: () => void;
}

const record = (s: ConsentState): ConsentRecord => ({ version: s.version, acceptedAt: s.acceptedAt, bodyPhotoAt: s.bodyPhotoAt, crashReports: s.crashReports, usageStats: s.usageStats });

export const useConsent = create<ConsentState>()(
  persist(
    (set, get) => ({
      ...EMPTY_CONSENT,
      hydrated: false,
      accept: (crashReports, usageStats) => set(acceptConsent(record(get()), crashReports, undefined, undefined, usageStats ?? get().usageStats !== false)),
      setCrashReports: (crashReports) => set({ crashReports }),
      setUsageStats: (usageStats) => set({ usageStats }),
      setBodyPhoto: (on) => set({ bodyPhotoAt: on ? Date.now() : null }),
      withdraw: () => set(withdrawConsent(record(get()))),
    }),
    {
      name: 'consent-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => record(s),
      onRehydrateStorage: () => () => {
        // Auch bei Fehlern: ohne Flag bliebe die App hinter dem Dialog hängen.
        useConsent.setState({ hydrated: true });
      },
    },
  ),
);

/** Einwilligungsdialog zeigen? Erst nach dem Laden entscheiden, sonst blitzt er bei jedem Start auf. */
export function useNeedsConsent(): boolean {
  return useConsent((s) => s.hydrated && needsConsent(record(s)));
}

/** Darf das eigene Körperfoto an die KI (persönliches Modell)? */
export function hasBodyPhotoConsent(): boolean {
  return useConsent.getState().bodyPhotoAt != null;
}

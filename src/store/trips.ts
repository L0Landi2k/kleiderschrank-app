import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { isoDate } from '@/domain/catalog';
import { newId } from '@/domain/id';
import { dropGarmentsFromTrips, upsertTrip } from '@/domain/trip';
import type { Trip, TripDay } from '@/domain/types';
import { track } from '@/services/metrics/bus';
import { kvStorage } from '@/services/storage/kv';

/**
 * Reisen („Koffer packen“). Eigener Speicher neben dem Schrank, damit Reisen unabhängig wachsen
 * können; gelöschte Teile räumt der Schrank-Store über `dropGarments` mit ab.
 */
interface TripsState {
  trips: Trip[];
  /** Gespeicherte Reisen sind geladen (Web lädt asynchron aus IndexedDB). */
  hydrated: boolean;
  saveTrip: (trip: Trip) => void;
  removeTrip: (id: string) => void;
  togglePacked: (tripId: string, garmentId: string) => void;
  /** Outfit eines Tages ersetzen (von Hand gewählt = `locked`), optional mit anderem Anlass. */
  toggleExtra: (tripId: string, extraId: string) => void;
  addExtra: (tripId: string, label: string) => void;
  removeExtra: (tripId: string, extraId: string) => void;
  /** Merkfelder einer Reise setzen (Kalender übernommen, zuletzt gefragt). */
  markTrip: (tripId: string, patch: Partial<Pick<Trip, 'adoptedAt' | 'askedOn'>>) => void;
  /** Neue Tage (Wetter und ggf. Outfits) übernehmen. */
  updateTripWeather: (tripId: string, days: TripDay[], weatherAt: number) => void;
  /** Teile aus allen Reisen entfernen (Teil gelöscht). */
  dropGarments: (ids: ReadonlySet<string>) => void;
  reset: () => void;
  /** Alle Reisen ersetzen (Wiederherstellen aus der Cloud-Sicherung). */
  replaceAll: (trips: Trip[]) => void;
}

const patchTrip = (trips: Trip[], id: string, fn: (t: Trip) => Trip) => trips.map((t) => (t.id === id ? fn(t) : t));

export const useTrips = create<TripsState>()(
  persist(
    (set, get) => ({
      trips: [],
      hydrated: false,
      saveTrip: (trip) => {
        const known = get().trips.some((t) => t.id === trip.id);
        set((s) => ({ trips: upsertTrip(s.trips, trip, isoDate()) }));
        track(known ? 'trip_edit' : 'trip_new');
      },
      removeTrip: (id) => set((s) => ({ trips: s.trips.filter((t) => t.id !== id) })),
      togglePacked: (tripId, garmentId) =>
        set((s) => ({
          trips: patchTrip(s.trips, tripId, (t) => ({
            ...t,
            packed: t.packed.includes(garmentId) ? t.packed.filter((x) => x !== garmentId) : [...t.packed, garmentId],
          })),
        })),
      toggleExtra: (tripId, extraId) =>
        set((s) => ({
          trips: patchTrip(s.trips, tripId, (t) => ({
            ...t,
            extras: t.extras.map((e) => (e.id === extraId ? { ...e, packed: !e.packed } : e)),
          })),
        })),
      addExtra: (tripId, label) => {
        const text = label.trim();
        if (!text) return;
        set((s) => ({
          trips: patchTrip(s.trips, tripId, (t) => ({ ...t, extras: [...t.extras, { id: newId('c_'), label: text.slice(0, 60), packed: false }] })),
        }));
      },
      removeExtra: (tripId, extraId) =>
        set((s) => ({ trips: patchTrip(s.trips, tripId, (t) => ({ ...t, extras: t.extras.filter((e) => e.id !== extraId) })) })),
      markTrip: (tripId, patch) => set((s) => ({ trips: patchTrip(s.trips, tripId, (t) => ({ ...t, ...patch })) })),
      updateTripWeather: (tripId, days, weatherAt) =>
        set((s) => ({ trips: patchTrip(s.trips, tripId, (t) => ({ ...t, days, weatherAt })) })),
      dropGarments: (ids) => set((s) => ({ trips: dropGarmentsFromTrips(s.trips, ids) })),
      reset: () => set({ trips: [] }),
      replaceAll: (trips) => set({ trips: Array.isArray(trips) ? trips : [] }),
    }),
    {
      name: 'trips-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ trips }) => ({ trips }),
      onRehydrateStorage: () => (state) => {
        if (state) state.trips ??= [];
        // Auch bei Fehlern: ohne Flag bliebe die Reise-Ansicht ewig beim Laden.
        useTrips.setState({ hydrated: true });
      },
    },
  ),
);

export function useTrip(id: string | undefined): Trip | undefined {
  return useTrips((s) => (id ? s.trips.find((t) => t.id === id) : undefined));
}

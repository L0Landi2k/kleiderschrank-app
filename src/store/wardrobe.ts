import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { isoDate } from '@/domain/catalog';
import { newId } from '@/domain/id';
import { applyFeedback } from '@/domain/outfitEngine';
import {
  EMPTY_PREFS,
  type Garment,
  type Occasion,
  type Outfit,
  type OutfitFeedback,
  type Profile,
  type StylePrefs,
  type WearEntry,
} from '@/domain/types';
import { releaseGarmentSlot } from '@/store/account';
import { deleteImage, rebaseImageUri } from '@/services/storage/images';
import { kvStorage } from '@/services/storage/kv';

interface WardrobeData {
  garments: Garment[];
  outfits: Outfit[];
  wearLog: WearEntry[];
  feedback: OutfitFeedback[];
  prefs: StylePrefs;
  profile: Profile;
}

interface WardrobeState extends WardrobeData {
  /** true, sobald der gespeicherte Zustand geladen ist. */
  hydrated: boolean;

  addGarment: (garment: Garment) => void;
  addGarments: (garments: Garment[]) => void;
  updateGarment: (id: string, patch: Partial<Garment>) => void;
  removeGarment: (id: string) => void;
  toggleFavorite: (id: string) => void;

  /** Legt ein Outfit an (oder aktualisiert es, wenn die id existiert). */
  saveOutfit: (outfit: Omit<Outfit, 'id' | 'createdAt'> & { id?: string }) => Outfit;
  removeOutfit: (id: string) => void;

  /** „Heute getragen“: schreibt das Trage-Log und zählt die Teile hoch. */
  logWear: (entry: { garmentIds: string[]; outfitId?: string; occasion?: Occasion; date?: string }) => void;
  removeWear: (id: string) => void;

  /** Bewertung eines Vorschlags; passt das gelernte Stilprofil an. */
  recordFeedback: (feedback: Omit<OutfitFeedback, 'at'>) => void;

  setProfile: (patch: Partial<Profile>) => void;
  removeDemoData: () => void;
  resetAll: () => void;
}

const EMPTY: WardrobeData = {
  garments: [],
  outfits: [],
  wearLog: [],
  feedback: [],
  prefs: EMPTY_PREFS,
  profile: {},
};

/** Alle Bilddateien eines Teils (ohne Duplikate). */
function imageFiles(g: Garment): string[] {
  return [...new Set([g.imageUri, g.originalUri, g.cutout?.uri, g.studio?.uri].filter((u): u is string => !!u))];
}

export const useWardrobe = create<WardrobeState>()(
  persist(
    (set, get) => ({
      ...EMPTY,
      hydrated: false,

      addGarment: (garment) => set((s) => ({ garments: [garment, ...s.garments] })),
      addGarments: (garments) => set((s) => ({ garments: [...garments, ...s.garments] })),

      updateGarment: (id, patch) =>
        set((s) => ({ garments: s.garments.map((g) => (g.id === id ? { ...g, ...patch } : g)) })),

      removeGarment: (id) => {
        const g = get().garments.find((x) => x.id === id);
        if (g) {
          for (const uri of imageFiles(g)) void deleteImage(uri);
          releaseGarmentSlot(g.id);
        }
        set((s) => ({
          garments: s.garments.filter((x) => x.id !== id),
          outfits: s.outfits
            .map((o) => ({ ...o, garmentIds: o.garmentIds.filter((x) => x !== id) }))
            .filter((o) => o.garmentIds.length > 0),
        }));
      },

      toggleFavorite: (id) =>
        set((s) => ({ garments: s.garments.map((g) => (g.id === id ? { ...g, favorite: !g.favorite } : g)) })),

      saveOutfit: (input) => {
        const existing = input.id ? get().outfits.find((o) => o.id === input.id) : undefined;
        const outfit: Outfit = existing
          ? { ...existing, ...input, id: existing.id, createdAt: existing.createdAt }
          : { ...input, id: newId('o_'), createdAt: Date.now() };
        set((s) => ({
          outfits: existing ? s.outfits.map((o) => (o.id === outfit.id ? outfit : o)) : [outfit, ...s.outfits],
        }));
        return outfit;
      },

      removeOutfit: (id) => set((s) => ({ outfits: s.outfits.filter((o) => o.id !== id) })),

      logWear: ({ garmentIds, outfitId, occasion, date }) => {
        const day = date ?? isoDate();
        const entry: WearEntry = { id: newId('w_'), date: day, garmentIds, outfitId, occasion };
        set((s) => ({
          wearLog: [entry, ...s.wearLog],
          garments: s.garments.map((g) =>
            garmentIds.includes(g.id)
              ? {
                  ...g,
                  wearCount: g.wearCount + 1,
                  lastWornAt: !g.lastWornAt || g.lastWornAt < day ? day : g.lastWornAt,
                }
              : g,
          ),
        }));
      },

      removeWear: (id) => {
        const entry = get().wearLog.find((w) => w.id === id);
        if (!entry) return;
        set((s) => {
          const wearLog = s.wearLog.filter((w) => w.id !== id);
          return {
            wearLog,
            garments: s.garments.map((g) => {
              if (!entry.garmentIds.includes(g.id)) return g;
              const last = wearLog
                .filter((w) => w.garmentIds.includes(g.id))
                .reduce<string | undefined>((m, w) => (!m || w.date > m ? w.date : m), undefined);
              return { ...g, wearCount: Math.max(0, g.wearCount - 1), lastWornAt: last };
            }),
          };
        });
      },

      recordFeedback: (input) => {
        const feedback: OutfitFeedback = { ...input, at: Date.now() };
        set((s) => ({
          feedback: [feedback, ...s.feedback].slice(0, 500),
          prefs: applyFeedback(s.prefs, feedback, s.garments),
        }));
      },

      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),

      removeDemoData: () => {
        const demo = get().garments.filter((g) => g.demo);
        const demoIds = new Set(demo.map((g) => g.id));
        for (const g of demo) for (const uri of imageFiles(g)) void deleteImage(uri);
        set((s) => ({
          garments: s.garments.filter((g) => !g.demo),
          outfits: s.outfits
            .map((o) => ({ ...o, garmentIds: o.garmentIds.filter((id) => !demoIds.has(id)) }))
            .filter((o) => o.garmentIds.length > 0),
          wearLog: s.wearLog
            .map((w) => ({ ...w, garmentIds: w.garmentIds.filter((id) => !demoIds.has(id)) }))
            .filter((w) => w.garmentIds.length > 0),
        }));
      },

      resetAll: () => {
        for (const g of get().garments) for (const uri of imageFiles(g)) void deleteImage(uri);
        void deleteImage(get().profile.mannequinUri);
        void deleteImage(get().profile.avatarUri);
        set({ ...EMPTY });
      },
    }),
    {
      name: 'wardrobe-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ garments, outfits, wearLog, feedback, prefs, profile }) => ({
        garments,
        outfits,
        wearLog,
        feedback,
        prefs,
        profile,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          // Pfade nach App-Update auf den aktuellen Dokumentenordner umbiegen.
          state.garments = state.garments.map((g) => ({
            ...g,
            imageUri: rebaseImageUri(g.imageUri) ?? g.imageUri,
            originalUri: rebaseImageUri(g.originalUri),
            cutout: g.cutout && { ...g.cutout, uri: rebaseImageUri(g.cutout.uri) ?? g.cutout.uri },
            studio: g.studio && { ...g.studio, uri: rebaseImageUri(g.studio.uri) ?? g.studio.uri },
          }));
          state.profile = {
            ...state.profile,
            mannequinUri: rebaseImageUri(state.profile.mannequinUri),
            avatarUri: rebaseImageUri(state.profile.avatarUri),
          };
        }
        useWardrobe.setState({ hydrated: true });
      },
    },
  ),
);

/** Bequemer Zugriff außerhalb von React (Services, Tests). */
export const wardrobe = () => useWardrobe.getState();

export function useGarment(id: string | undefined): Garment | undefined {
  return useWardrobe((s) => (id ? s.garments.find((g) => g.id === id) : undefined));
}

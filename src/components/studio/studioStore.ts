import { create } from 'zustand';

import type { Tuck } from '@/domain/styling';
import type { Category, Garment, Placement } from '@/domain/types';

import { track } from '@/services/metrics/bus';

import { applySelection, clampPlacement, type Selection } from './layout';

/** Letzter Wechsel in einem Slot: steuert die Ein-/Ausblend-Animation. */
export interface SwapInfo {
  category: Category;
  /** 1 = weiter (altes Teil geht nach links), -1 = zurück, 0 = ohne Richtung. */
  dir: 1 | -1 | 0;
  /** Horizontaler Versatz (px), bei dem der Finger losgelassen hat. */
  fromX: number;
  seq: number;
  /** Zeitpunkt des Wechsels: Kommt die Ebene erst später an, blendet sie über, statt hereinzugleiten. */
  at: number;
}

interface StudioState {
  selection: Selection;
  active: Category;
  /** Individuelle Platzierungen je Garment-ID (nur im aktuellen Outfit). */
  placements: Record<string, Placement>;
  adjust: boolean;
  /** Gesetzt, wenn das Studio mit einem gespeicherten Outfit geöffnet wurde. */
  outfitId?: string;
  swap: SwapInfo;
  /** Modell von vorn oder von hinten (Rückansicht, z. B. für Backprints). */
  view: 'front' | 'back';
  /** Wahl „Reingesteckt/Drüber“ für dieses Oberteil; bleibt beim Tauschen der Hose bestehen (sonst gilt die Regel). */
  tuck?: { value: Tuck; top: string };
  /** Zuletzt am Modell gezeigte Teile: bleiben an, bis ein neues Teil angepasst ist (`wornWhileFitting`). */
  shown: Selection;
  /** Frühere Zusammenstellungen für „Rückgängig“ (neueste zuletzt). */
  past: Selection[];

  put: (garment: Pick<Garment, 'id' | 'category'>, dir?: 1 | -1 | 0, fromX?: number) => void;
  remove: (category: Category) => void;
  setActive: (category: Category) => void;
  setSelection: (selection: Selection) => void;
  setPlacement: (garmentId: string, placement: Placement) => void;
  resetPlacement: (garmentId: string) => void;
  setAdjust: (adjust: boolean) => void;
  load: (selection: Selection, placements?: Record<string, Placement>, outfitId?: string) => void;
  clear: () => void;
  undo: () => void;
  setView: (view: 'front' | 'back') => void;
  setTuck: (tuck: StudioState['tuck']) => void;
  setShown: (shown: Selection) => void;
}

/** So viele Schritte lassen sich zurücknehmen. */
const UNDO_STEPS = 20;
const remember = (s: Pick<StudioState, 'past' | 'selection'>): Selection[] => [...s.past, s.selection].slice(-UNDO_STEPS);

/** Zustand des Outfit-Studios. Bewusst nicht persistiert, überlebt aber Tab-Wechsel. */
export const useStudio = create<StudioState>((set) => ({
  selection: {},
  active: 'tops',
  placements: {},
  adjust: false,
  outfitId: undefined,
  swap: { category: 'tops', dir: 0, fromX: 0, seq: 0, at: 0 },
  view: 'front',
  shown: {},
  past: [],

  put: (garment, dir = 0, fromX = 0) =>
    set((s) => ({
      past: remember(s),
      selection: applySelection(s.selection, garment),
      active: garment.category,
      swap: { category: garment.category, dir, fromX, seq: s.swap.seq + 1, at: Date.now() },
    })),
  remove: (category) =>
    set((s) => {
      const selection = { ...s.selection };
      delete selection[category];
      return { selection, past: remember(s) };
    }),
  setActive: (active) => set({ active }),
  setSelection: (selection) => set((s) => ({ selection, past: remember(s), swap: { ...s.swap, dir: 0, fromX: 0, seq: s.swap.seq + 1 } })),
  setPlacement: (garmentId, placement) =>
    set((s) => ({ placements: { ...s.placements, [garmentId]: clampPlacement(placement) } })),
  resetPlacement: (garmentId) =>
    set((s) => {
      const placements = { ...s.placements };
      delete placements[garmentId];
      return { placements };
    }),
  setAdjust: (adjust) => set({ adjust }),
  load: (selection, placements = {}, outfitId) =>
    set((s) => ({
      selection,
      placements: { ...placements },
      outfitId,
      adjust: false,
      shown: {},
      past: [],
      swap: { ...s.swap, dir: 0, fromX: 0, seq: s.swap.seq + 1 },
    })),
  clear: () => set((s) => ({ past: remember(s), selection: {}, shown: {}, placements: {}, outfitId: undefined, adjust: false })),
  undo: () =>
    set((s) => {
      const selection = s.past.at(-1);
      if (!selection) return {};
      return { selection, past: s.past.slice(0, -1), swap: { ...s.swap, dir: 0, fromX: 0, seq: s.swap.seq + 1 } };
    }),
  setView: (view) => set((s) => ({ view, swap: { ...s.swap, dir: 0, fromX: 0, seq: s.swap.seq + 1 } })),
  setTuck: (tuck) => set({ tuck }),
  setShown: (shown) => set({ shown }),
}));

// Kennzahlen: Rückansicht und Reingesteckt/Drüber zählen, egal von welchem Knopf aus umgeschaltet wird.
useStudio.subscribe((s, prev) => {
  if (s.view === 'back' && prev.view !== 'back') track('studio_back');
  if (s.tuck && s.tuck.value !== prev.tuck?.value) track('studio_tuck', s.tuck.value);
});

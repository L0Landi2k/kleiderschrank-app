import { isPlanValid } from './planning';
import { addDays } from './rotation';
import type { Garment, PlannedOutfit, WearEntry } from './types';

/** So viele Tage zeigt die Zeitleiste im Planer vor und nach heute. */
export const TIMELINE_SIDE = 3;

export interface TimelineDay {
  date: string;
  when: 'past' | 'today' | 'future';
  /** Eingetragen, geplant (nur ab heute) oder noch frei. */
  state: 'worn' | 'planned' | 'open';
  garmentIds: string[];
}

/** Drei Tage zurück, heute, drei Tage voraus: was getragen wurde und was geplant ist. */
export function timeline(
  wearLog: readonly Pick<WearEntry, 'date' | 'garmentIds'>[],
  planned: readonly PlannedOutfit[],
  garments: readonly Pick<Garment, 'id' | 'archivedAt'>[],
  today: string,
): TimelineDay[] {
  return Array.from({ length: TIMELINE_SIDE * 2 + 1 }, (_, i) => {
    const date = addDays(today, i - TIMELINE_SIDE);
    const when = date < today ? 'past' : date === today ? 'today' : 'future';
    // Mehrere Einträge am Tag: der jüngste steht vorn im Log.
    const worn = when === 'future' ? undefined : wearLog.find((w) => w.date === date);
    if (worn) return { date, when, state: 'worn', garmentIds: worn.garmentIds };
    const plan = when === 'past' ? undefined : planned.find((p) => p.date === date && isPlanValid(p, garments));
    if (plan) return { date, when, state: 'planned', garmentIds: plan.garmentIds };
    return { date, when, state: 'open', garmentIds: [] };
  });
}

const MAIN_ORDER = ['dresses', 'tops', 'outerwear', 'bottoms', 'shoes', 'bags', 'jewelry', 'accessories'];
const SECOND_ORDER = ['bottoms', 'shoes', 'outerwear', 'bags', 'jewelry', 'accessories', 'tops', 'dresses'];

/** Das Teil, an dem man ein Outfit wiedererkennt (Kleid, Oberteil …). */
export function mainGarment<T extends Pick<Garment, 'category'>>(items: readonly T[]): T | undefined {
  return [...items].sort((a, b) => MAIN_ORDER.indexOf(a.category) - MAIN_ORDER.indexOf(b.category))[0];
}

/** Zwei Teile für eine schmale Vorschau: Hauptteil und das passende darunter (Hose, sonst Schuhe). */
export function previewPair<T extends Pick<Garment, 'category'>>(items: readonly T[]): T[] {
  const main = mainGarment(items);
  if (!main) return [];
  const second = items.filter((g) => g !== main).sort((a, b) => SECOND_ORDER.indexOf(a.category) - SECOND_ORDER.indexOf(b.category))[0];
  return second ? [main, second] : [main];
}

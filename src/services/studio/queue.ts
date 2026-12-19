import { create } from 'zustand';

import { useWardrobe } from '@/store/wardrobe';

import { fitIfInDemand } from './fit';
import { createStudioImage } from './index';
import { describeStudioError, StudioError } from './types';

/**
 * Hintergrund-Warteschlange für Shop-Fotos (neue Teile automatisch, „Alle
 * umwandeln“ im Profil). Läuft nacheinander, damit Kosten und Last planbar bleiben.
 */
interface StudioQueueState {
  pending: string[];
  running?: string;
  done: number;
  failed: number;
  lastError?: string;
}

export const useStudioQueue = create<StudioQueueState>(() => ({ pending: [], done: 0, failed: 0 }));

let active = false;

export function enqueueStudio(ids: string[]): void {
  const s = useStudioQueue.getState();
  const known = new Set([...s.pending, ...(s.running ? [s.running] : [])]);
  const add = ids.filter((id) => !known.has(id));
  if (!add.length) return;
  // Auftrag am Teil vermerken, damit er nach einem App-Neustart weiterläuft.
  for (const id of add) useWardrobe.getState().updateGarment(id, { studioPending: true });
  useStudioQueue.setState({ pending: [...s.pending, ...add], done: 0, failed: 0, lastError: undefined });
  void run();
}

export function cancelStudioQueue(): void {
  for (const id of useStudioQueue.getState().pending) useWardrobe.getState().updateGarment(id, { studioPending: undefined });
  useStudioQueue.setState({ pending: [] });
}

/** Beim App-Start: offene Aufträge (z. B. App wurde geschlossen) fortsetzen. */
export function resumeStudioQueue(): void {
  const ids = useWardrobe
    .getState()
    .garments.filter((g) => g.studioPending)
    .map((g) => g.id);
  if (ids.length) enqueueStudio(ids);
}

/** true, solange das Teil wartet oder gerade umgewandelt wird. */
export function isQueued(state: StudioQueueState, id: string): boolean {
  return state.running === id || state.pending.includes(id);
}

async function run(): Promise<void> {
  if (active) return;
  active = true;
  try {
    for (;;) {
      const [next, ...rest] = useStudioQueue.getState().pending;
      if (!next) break;
      useStudioQueue.setState({ pending: rest, running: next });
      const garment = useWardrobe.getState().garments.find((g) => g.id === next);
      if (!garment) continue;
      try {
        await createStudioImage(garment);
        useStudioQueue.setState((s) => ({ done: s.done + 1 }));
        // Mit dem Shop-Foto als Ausgangsbild ans Studio-Modell anpassen (sofort nur, wenn gebraucht).
        fitIfInDemand([next]);
      } catch (e) {
        const message = describeStudioError(e);
        useStudioQueue.setState((s) => ({ failed: s.failed + 1, lastError: message }));
        // Bei Schlüssel- oder Guthabenproblemen und beim Kostenschutz des Servers (429) nicht weiter Anfragen
        // verschwenden; die Aufträge bleiben vermerkt und laufen beim nächsten Start weiter.
        if (/Schlüssel|Guthaben/.test(message) || (e instanceof StudioError && (e.status === 402 || e.status === 429))) {
          useStudioQueue.setState({ pending: [] });
        } else {
          useWardrobe.getState().updateGarment(next, { studioPending: undefined, studioError: message });
          fitIfInDemand([next]);
        }
      }
    }
  } finally {
    active = false;
    useStudioQueue.setState({ running: undefined });
  }
}

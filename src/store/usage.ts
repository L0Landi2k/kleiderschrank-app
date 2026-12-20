import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { claudeCostUsd, imageCost, type ClaudeUsage, type GeminiUsage, type UsageEvent, type UsageKind } from '@/domain/costs';
import { newId } from '@/domain/id';
import { kvStorage } from '@/services/storage/kv';
import { trackAiKind } from '@/services/metrics/bus';

/** Obergrenze, damit der Speicher klein bleibt; die ältesten Einträge fallen heraus. */
const MAX_EVENTS = 2000;

interface UsageState {
  events: UsageEvent[];
  record: (event: Omit<UsageEvent, 'id' | 'at'>) => void;
  clear: () => void;
}

/** Protokoll aller KI-Aufrufe mit geschätzten Kosten (nur auf dem Gerät gespeichert). */
export const useUsage = create<UsageState>()(
  persist(
    (set) => ({
      events: [],
      record: (event) => set((s) => ({ events: [...s.events, { ...event, id: newId('u_'), at: Date.now() }].slice(-MAX_EVENTS) })),
      clear: () => set({ events: [] }),
    }),
    { name: 'usage-v1', version: 1, storage: createJSONStorage(() => kvStorage) },
  ),
);

/** Claude-Aufruf festhalten. Darf den eigentlichen Vorgang nie stören. */
export function recordClaudeUsage(kind: UsageKind, model: string, usage: ClaudeUsage | null | undefined, ref?: string): void {
  try {
    const u = usage ?? {};
    useUsage.getState().record({
      kind,
      provider: 'anthropic',
      model,
      inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      outputTokens: u.output_tokens ?? 0,
      images: 0,
      costUsd: claudeCostUsd(model, u),
      ref,
    });
    trackAiKind(kind);
  } catch {
    // Kosten-Protokoll ist nur Beiwerk.
  }
}

/** Bildmodell-Aufruf (Google) festhalten. */
export function recordImageUsage(kind: UsageKind, model: string, usage: GeminiUsage | undefined, images: number, inputImages: number, ref?: string): void {
  try {
    const cost = imageCost(model, usage, images, inputImages);
    useUsage.getState().record({ kind, provider: 'google', model, images, ref, ...cost });
    trackAiKind(kind);
  } catch {
    // Kosten-Protokoll ist nur Beiwerk.
  }
}

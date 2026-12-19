import { answerText, needsPriceLookup, parsePriceAnswer, priceLookupInput, priceLookupKey, priceLookupRequest, type NewPriceCheck, type PriceLookupInput, type PriceLookupResult } from '@/domain/newPrice';
import { getAiClient } from '@/services/ai/client';
import { apiFetch, errorFrom, isBackendMode } from '@/services/backend/api';
import { hasFeature } from '@/store/account';
import { useSettings } from '@/store/settings';
import { recordClaudeUsage } from '@/store/usage';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Neupreis-Suche im Hintergrund: Für jedes Teil mit Marke einmal im Netz nachsehen, was es neu
 * kostet (Grundlage der Wertschätzung). Mit Backend fragt der Server und merkt sich das Ergebnis
 * für alle Nutzer; ohne Backend sucht die App selbst mit dem eigenen Schlüssel.
 *
 * Niemand wartet darauf: Fehler werden still übergangen und beim nächsten App-Start erneut versucht.
 */

const PARALLEL = 2;
const pending: string[] = [];
const running = new Set<string>();
/** In dieser Sitzung gescheitert: nicht endlos wiederholen. */
const failed = new Set<string>();
let workers = 0;
let stopped = false;

function aiAvailable(): boolean {
  return isBackendMode() || !!useSettings.getState().apiKey;
}

async function lookup(input: PriceLookupInput, ref: string): Promise<PriceLookupResult> {
  if (isBackendMode()) {
    const res = await apiFetch('/v1/prices/lookup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...input, ref }),
    });
    if (!res.ok) throw await errorFrom(res);
    return (await res.json()) as PriceLookupResult;
  }
  const client = await getAiClient('price-lookup', ref);
  const msg = await client.messages.create(priceLookupRequest(input));
  recordClaudeUsage('price-lookup', msg.model, msg.usage, ref);
  return parsePriceAnswer(answerText(msg.content), input.category);
}

async function work(): Promise<void> {
  for (;;) {
    const id = pending.shift();
    if (!id || stopped) return;
    const g = useWardrobe.getState().garments.find((x) => x.id === id);
    if (!g || !needsPriceLookup(g)) continue;
    const input = priceLookupInput(g)!;
    const key = priceLookupKey(input);
    running.add(id);
    try {
      const result = await lookup(input, id);
      const check: NewPriceCheck = { key, at: Date.now(), ...result };
      // Angaben können sich während der Suche geändert haben: nur speichern, wenn der Schlüssel noch passt.
      const now = useWardrobe.getState().garments.find((x) => x.id === id);
      const nowInput = now && priceLookupInput(now);
      if (nowInput && priceLookupKey(nowInput) === key) useWardrobe.getState().updateGarment(id, { newPriceCheck: check });
    } catch (e) {
      failed.add(id);
      // Kontingent oder Schlüssel: für diese Sitzung aufhören statt jedes Teil scheitern zu lassen.
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 402 || status === 403 || status === 429) stopped = true;
    } finally {
      running.delete(id);
    }
  }
}

/** Alle Teile vormerken, für die eine Suche fällig ist (App-Start, nach Änderungen am Schrank). */
export function resumePriceLookups(): void {
  // Der Wert der Teile gehört zum Abo: ohne ihn keine Neupreis-Suche (nach dem Upgrade läuft sie von selbst an).
  if (!aiAvailable() || stopped || !hasFeature('value')) return;
  for (const g of useWardrobe.getState().garments) {
    if (!failed.has(g.id) && !running.has(g.id) && !pending.includes(g.id) && needsPriceLookup(g)) pending.push(g.id);
  }
  while (workers < PARALLEL && pending.length) {
    workers++;
    void work().finally(() => {
      workers--;
    });
  }
}

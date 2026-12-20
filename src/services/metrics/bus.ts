import type { AppEvent } from '@/domain/metrics';

/**
 * Leichter Einstieg zum Melden ohne Abhängigkeiten (für Dienste, die keine Speicher laden dürfen, z. B. Käufe und
 * Kosten-Protokoll). Die eigentliche Verarbeitung meldet `index.ts` an; bis dahin wird kurz gepuffert.
 */
type Sink = (name: AppEvent, kind?: string) => void;

let sink: Sink | null = null;
let pending: [AppEvent, string | undefined][] = [];

export function track(name: AppEvent, kind?: string): void {
  if (sink) sink(name, kind);
  else pending = [...pending, [name, kind] as [AppEvent, string | undefined]].slice(-50);
}

/** KI-Aufrufe, die einen Schritt im Trichter bedeuten (aus dem Kosten-Protokoll, store/usage.ts). */
const AI_KIND_EVENT: Record<string, AppEvent> = { 'try-on': 'tryon', 'shop-check': 'shop_tryon', 'style-chat': 'chat' };
export function trackAiKind(kind: string): void {
  const name = AI_KIND_EVENT[kind];
  if (name) track(name);
}

export function setMetricSink(fn: Sink): void {
  sink = fn;
  const queued = pending;
  pending = [];
  for (const [name, kind] of queued) fn(name, kind);
}

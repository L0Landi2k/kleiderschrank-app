import { useEffect } from 'react';
import { AppState } from 'react-native';

import { itemMilestones, toMetricKind, METRIC_BATCH_MAX, METRIC_MAX_AGE_MS, type AppEvent, type MetricEvent } from '@/domain/metrics';
import { apiFetch, isBackendMode, isSignedOut } from '@/services/backend/api';
import { kvStorage } from '@/services/storage/kv';
import { useConsent } from '@/store/consent';
import { useTrips } from '@/store/trips';
import { useWardrobe } from '@/store/wardrobe';

import { setMetricSink } from './bus';

/**
 * Nutzungsmessung der App: Schritte auf dem Weg zum Abo anonym an den eigenen Server (`POST /v1/metrics`).
 * Keine Inhalte, keine Werbe-Tracker; nur im Backend-Modus und solange „Nutzung anonym auswerten“ im Profil an ist.
 * Ereignisse werden gesammelt (auch offline) und gebündelt gesendet. Meilensteine (Teile, erstes Outfit, …) leitet
 * `startMetricsWatch` aus den Speichern ab und meldet jeden nur einmal je Installation.
 */

const KEY = 'metrics-v1';
const FLUSH_DELAY_MS = 8000;
/** Höchstens so viele Ereignisse in der Warteschlange (z. B. lange offline). */
const QUEUE_MAX = 200;

interface Saved {
  queue: MetricEvent[];
  /** Schon gemeldete Einmal-Schritte dieser Installation. */
  once: string[];
}

let state: Saved | null = null;
let loading: Promise<Saved> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let sending = false;

function enabled(): boolean {
  return isBackendMode() && !isSignedOut() && useConsent.getState().usageStats !== false;
}

async function load(): Promise<Saved> {
  if (state) return state;
  loading ??= (async () => {
    try {
      const raw = await kvStorage.getItem(KEY);
      const parsed = raw ? (JSON.parse(raw) as Partial<Saved>) : {};
      state = { queue: Array.isArray(parsed.queue) ? parsed.queue : [], once: Array.isArray(parsed.once) ? parsed.once : [] };
    } catch {
      state = { queue: [], once: [] };
    }
    return state;
  })();
  return loading;
}

function save(): void {
  if (state) void Promise.resolve(kvStorage.setItem(KEY, JSON.stringify(state))).catch(() => undefined);
}

const ev = (name: AppEvent, kind?: string): MetricEvent => {
  const k = kind ? toMetricKind(kind) : '';
  return { name, ...(k ? { kind: k } : {}), at: Date.now() };
};

function schedule(): void {
  clearTimeout(timer);
  timer = setTimeout(() => void flushMetrics(), FLUSH_DELAY_MS);
}

/** Schritt melden (gesammelt, gebündelt gesendet). `kind` nur kurze feste Kennungen, nie Text der Nutzerin. */
export function track(name: AppEvent, kind?: string): void {
  record(name, kind);
}

function record(name: AppEvent, kind?: string): void {
  if (!enabled()) return;
  void load().then((s) => {
    s.queue = [...s.queue, ev(name, kind)].slice(-QUEUE_MAX);
    save();
    schedule();
  });
}

/** Einmal je Installation melden (Meilensteine). */
export function trackOnce(name: AppEvent, kind?: string): void {
  if (!enabled()) return;
  void load().then((s) => {
    if (s.once.includes(name)) return;
    s.once = [...s.once, name];
    s.queue = [...s.queue, ev(name, kind)].slice(-QUEUE_MAX);
    save();
    schedule();
  });
}

/** Warteschlange senden; bei Fehlern bleibt sie liegen und geht beim nächsten Mal mit. */
export async function flushMetrics(): Promise<void> {
  if (sending) return;
  const s = await load();
  if (!enabled()) {
    // Abgeschaltet: nichts aufheben.
    if (s.queue.length) {
      s.queue = [];
      save();
    }
    return;
  }
  const cutoff = Date.now() - METRIC_MAX_AGE_MS;
  s.queue = s.queue.filter((e) => (e.at ?? 0) >= cutoff);
  if (!s.queue.length) return;
  sending = true;
  try {
    while (s.queue.length) {
      const batch = s.queue.slice(0, METRIC_BATCH_MAX);
      const res = await apiFetch('/v1/metrics', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events: batch }) });
      if (!res.ok) break;
      s.queue = s.queue.slice(batch.length);
      save();
    }
  } catch {
    // offline: später erneut
  } finally {
    sending = false;
  }
}

/** Meilensteine aus den Speichern ableiten (einmal beim Start, dann bei jeder Änderung). */
function checkMilestones(): void {
  const w = useWardrobe.getState();
  if (!w.hydrated) return;
  const own = w.garments.filter((g) => !g.demo).length;
  for (const m of itemMilestones(own)) trackOnce(m);
  if (w.profile.wardrobeType) trackOnce('wardrobe_type', w.profile.wardrobeType);
  if (w.profile.tourSeen) trackOnce('tour_done');
  if (w.profile.styleQuiz) trackOnce('quiz_done');
  if (w.outfits.length || w.wearLog.length) trackOnce('first_outfit');
  if (w.wearLog.length) trackOnce('first_wear');
  if (useTrips.getState().trips.length) trackOnce('trip');
  if (useConsent.getState().acceptedAt) trackOnce('consent');
}

// Meldungen aus `bus.ts` (Käufe, Kosten-Protokoll) hier verarbeiten.
setMetricSink(record);

let watching = false;

/** Einmal im Root-Layout, sobald der Schrank geladen ist. */
export function startMetricsWatch(): void {
  if (watching || !isBackendMode()) return;
  watching = true;
  checkMilestones();
  let t: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    clearTimeout(t);
    t = setTimeout(checkMilestones, 2000);
  };
  useWardrobe.subscribe((s, p) => {
    if (s.garments !== p.garments || s.outfits !== p.outfits || s.wearLog !== p.wearLog || s.profile !== p.profile) later();
  });
  useTrips.subscribe((s, p) => s.trips !== p.trips && later());
  useConsent.subscribe((s, p) => s.acceptedAt !== p.acceptedAt && later());
  // Reste vom letzten Mal senden; beim Wechsel in den Hintergrund sofort senden.
  setTimeout(() => void flushMetrics(), 3000);
  AppState.addEventListener('change', (next) => next === 'background' && void flushMetrics());
}

/** Einmal je Anzeige melden (z. B. „Abo-Angebot gesehen“ mit Ort). */
export function useTrackSeen(name: AppEvent, kind?: string, when = true): void {
  useEffect(() => {
    if (when) track(name, kind);
  }, [name, kind, when]);
}

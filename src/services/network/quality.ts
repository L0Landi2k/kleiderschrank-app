import { create } from 'zustand';

import {
  callCause,
  callUpKbps,
  classifyProbe,
  combineLevel,
  extraSeconds,
  type CallTiming,
  type NetLevel,
  type NetProbe,
} from '@/domain/netQuality';
import { apiFetch, BACKEND_URL, isBackendMode, isSignedOut } from '@/services/backend/api';

/**
 * Verbindungsanzeige (wie bei Videokonferenzen): misst Antwortzeit und Upload und merkt sich, wie lange
 * die letzten Bildaufrufe unterwegs waren. So kann die App sagen, ob eine lange Generierung an der
 * Verbindung liegt oder am Bilddienst, statt dass es nach einem Fehler der App aussieht.
 */
interface NetState {
  level: NetLevel;
  probe: NetProbe | null;
  checkedAt: number;
  /** Letzter Bildaufruf (Gesamtdauer, Rechenzeit beim Dienst). */
  lastCall?: CallTiming & { at: number };
}

export const useNetQuality = create<NetState>(() => ({ level: 'unknown', probe: null, checkedAt: 0 }));

/** Probe höchstens so oft (Daten sparen: je Probe ca. 160 KB). */
const PROBE_EVERY_MS = 3 * 60_000;
const PROBE_BYTES = 160_000;
const TIMEOUT_MS = 8000;

let running: Promise<void> | null = null;

async function timed(url: string, init: RequestInit = {}, viaApi = false): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = viaApi ? await apiFetch(url, { ...init, signal: controller.signal }) : await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
    await res.text().catch(() => '');
    if (!res.ok && viaApi) throw new Error(String(res.status));
    return Date.now() - started;
  } finally {
    clearTimeout(timer);
  }
}

/** Ziel der Antwortzeit-Messung: eigener Server, sonst der Bilddienst. */
function pingUrl(): string {
  return isBackendMode() ? `${BACKEND_URL}/v1/health?t=${Date.now()}` : `https://generativelanguage.googleapis.com/?t=${Date.now()}`;
}

async function measure(): Promise<NetProbe | null> {
  let rtt: number;
  try {
    // Zweimal: Die erste Anfrage enthält oft den Verbindungsaufbau.
    const a = await timed(pingUrl());
    const b = await timed(pingUrl()).catch(() => a);
    rtt = Math.min(a, b);
  } catch {
    // Zweiter Versuch, bevor wir „offline“ melden (z. B. Netzwechsel).
    try {
      rtt = await timed(pingUrl());
    } catch {
      return null;
    }
  }
  if (!isBackendMode() || isSignedOut()) return { rttMs: rtt };
  try {
    const body = 'x'.repeat(PROBE_BYTES);
    const ms = await timed('/v1/net/probe', { method: 'POST', headers: { 'content-type': 'text/plain' }, body }, true);
    const transfer = Math.max(50, ms - rtt);
    return { rttMs: rtt, upKbps: Math.round((PROBE_BYTES * 8) / transfer) };
  } catch {
    return { rttMs: rtt };
  }
}

/** Verbindung prüfen, wenn die letzte Messung älter als ein paar Minuten ist (oder `force`). */
export function checkConnection(force = false): Promise<void> {
  const s = useNetQuality.getState();
  if (!force && Date.now() - s.checkedAt < PROBE_EVERY_MS) return Promise.resolve();
  running ??= (async () => {
    const probe = await measure();
    const now = Date.now();
    useNetQuality.setState((st) => ({ probe, checkedAt: now, level: combineLevel(classifyProbe(probe), st.lastCall, now) }));
  })().finally(() => {
    running = null;
  });
  return running;
}

/** Nach jedem Bildaufruf: Dauer merken (Upload-Rate daraus übernimmt die Probe, wenn messbar). */
export function recordCallTiming(call: CallTiming): void {
  const now = Date.now();
  useNetQuality.setState((s) => {
    const up = callUpKbps(call);
    const probe = s.probe && up ? { ...s.probe, upKbps: up } : s.probe;
    const lastCall = { ...call, at: now };
    const base = probe ? classifyProbe(probe) : s.level === 'offline' ? 'good' : s.level;
    return { probe, lastCall, level: combineLevel(base === 'unknown' ? 'good' : base, lastCall, now) };
  });
}

/** Ein Bildaufruf scheiterte an der Verbindung (kein Server erreichbar). */
export function recordOffline(): void {
  useNetQuality.setState({ level: 'offline', probe: null, checkedAt: Date.now() });
}

/** Zusätzliche Sekunden für eine Anprobe bei der aktuellen Verbindung (für die Fortschrittsanzeige). */
export function connectionExtraSeconds(): number {
  const { level, probe } = useNetQuality.getState();
  return level === 'slow' ? Math.max(3, extraSeconds(probe)) : 0;
}

/** Lag der letzte Bildaufruf am Bilddienst (Auslastung) statt an der Verbindung? */
export function lastCallWasService(): boolean {
  const { lastCall } = useNetQuality.getState();
  return !!lastCall && Date.now() - lastCall.at < 5 * 60_000 && callCause(lastCall) === 'service';
}

/**
 * Verbindungsqualität (ohne React/Expo): Messwerte einordnen und erklären, woran eine lange
 * Generierung liegt. Die App misst selbst (kleine Probe an den eigenen Server) und bei jedem
 * Bildaufruf (Gesamtdauer minus Rechenzeit beim Bilddienst, die der Server mitschickt).
 */

export type NetLevel = 'unknown' | 'good' | 'slow' | 'offline';

export interface NetProbe {
  /** Antwortzeit einer leeren Anfrage (Mittel aus zwei Versuchen), ms. */
  rttMs: number;
  /** Gemessene Upload-Rate in kbit/s (undefined = nicht gemessen). */
  upKbps?: number;
}

/** Ein Bildaufruf: gesamte Dauer und Rechenzeit beim Bilddienst (vom Server gemeldet). */
export interface CallTiming {
  totalMs: number;
  upstreamMs?: number;
  /** Gesendete Bytes (Bilder als base64). */
  sentBytes: number;
}

/** Ab hier gilt die Verbindung als langsam. */
export const SLOW_RTT_MS = 700;
export const SLOW_UP_KBPS = 1500;
/** So lange darf die Übertragung eines Bildaufrufs dauern, bevor wir sie als Ursache nennen. */
export const SLOW_TRANSFER_MS = 4000;
/** Rechenzeit, ab der der Bilddienst selbst als ausgelastet gilt. */
export const BUSY_UPSTREAM_MS = 25000;
/** Typische Größe einer Anprobe-Anfrage (Person + 3–4 Teile, base64). */
export const TYPICAL_TRY_ON_BYTES = 650_000;

/** Einordnung einer Probe. */
export function classifyProbe(probe: NetProbe | null): NetLevel {
  if (!probe) return 'offline';
  if (probe.rttMs >= SLOW_RTT_MS) return 'slow';
  if (probe.upKbps != null && probe.upKbps < SLOW_UP_KBPS) return 'slow';
  return 'good';
}

/** Übertragungszeit eines Bildaufrufs (ohne Rechenzeit beim Bilddienst); undefined ohne Serverangabe. */
export function transferMs(call: CallTiming): number | undefined {
  if (call.upstreamMs == null) return undefined;
  return Math.max(0, call.totalMs - call.upstreamMs);
}

export type CallCause = 'network' | 'service' | 'normal';

/** Woran lag die Dauer eines Bildaufrufs? */
export function callCause(call: CallTiming): CallCause {
  const transfer = transferMs(call);
  if (transfer != null && transfer >= SLOW_TRANSFER_MS) return 'network';
  if (call.upstreamMs != null && call.upstreamMs >= BUSY_UPSTREAM_MS) return 'service';
  return 'normal';
}

/** Upload-Rate aus einem echten Aufruf (kbit/s), wenn die Übertragung messbar lang war. */
export function callUpKbps(call: CallTiming): number | undefined {
  const transfer = transferMs(call);
  if (transfer == null || transfer < 300 || call.sentBytes < 50_000) return undefined;
  return Math.round((call.sentBytes * 8) / transfer);
}

/**
 * Zusätzliche Sekunden, die die Verbindung einer Anprobe kostet (Hochladen + zwei Antwortzeiten).
 * Ergebnis gerundet, 0 bei guter Verbindung.
 */
export function extraSeconds(probe: NetProbe | null, bytes = TYPICAL_TRY_ON_BYTES): number {
  if (!probe) return 0;
  const upload = probe.upKbps ? (bytes * 8) / probe.upKbps / 1000 : 0;
  // Antwort (Bild ca. 1,5 MB base64) kommt meist deutlich schneller als der Upload; grob ein Drittel davon.
  const seconds = upload * 1.33 + (2 * probe.rttMs) / 1000;
  return seconds < 1.5 ? 0 : Math.round(seconds);
}

/**
 * Ergebnis zusammenführen: Letzter echter Aufruf zählt mehr als die Probe, solange er frisch ist
 * (Netz wechselt z. B. vom WLAN ins Mobilnetz).
 */
export function combineLevel(probeLevel: NetLevel, lastCall: (CallTiming & { at: number }) | undefined, now: number): NetLevel {
  if (probeLevel === 'offline') return 'offline';
  if (lastCall && now - lastCall.at < 5 * 60_000 && callCause(lastCall) === 'network') return 'slow';
  return probeLevel;
}

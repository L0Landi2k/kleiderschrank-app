import { useEffect } from 'react';
import { create } from 'zustand';

import { layoutCollage } from '@/domain/collage';
import { POLL, POLL_INPUT_MESSAGE, validatePollInput, type PollOptionInput } from '@/domain/polls';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { apiFetch, BackendError, errorFrom, isBackendMode, isSignedOut } from '@/services/backend/api';
import { shrinkForUpload } from '@/services/studio/shrink';

/**
 * Freundinnen-Abstimmung und Einladungsbonus (Server: server/src/polls.ts). Der Server entscheidet, ob die
 * Funktion für dieses Konto an ist (POLLS_ENABLED oder Testerliste). Ohne Backend, abgemeldet oder aus:
 * kein Einstieg in der App.
 */

/** Seitenverhältnis der Collage auf der öffentlichen Seite (Breite/Höhe), wie die Kacheln der App. */
export const POLL_TILE_ASPECT = 3 / 4;

export interface PollsStatus {
  enabled: boolean;
  referral?: boolean;
  appUrl?: string | null;
  /** Warum aus, obwohl eingeschaltet (z. B. Impressum/Datenschutz fehlen auf dem Server). */
  reason?: 'legal_missing';
}

export interface PollOption {
  title: string;
  garmentIds: string[];
  votes: number;
}

export interface Poll {
  id: string;
  url: string;
  question: string;
  createdAt: number;
  expiresAt: number;
  closed: boolean;
  total: number;
  options: PollOption[];
}

export interface ReferralInfo {
  code: string;
  bonusTryOns: number;
  minGarments: number;
  invited: number;
  pendingInvites: number;
  /** Höchstzahl eigener Gutschriften und ob sie erreicht ist (Freundinnen bekommen ihren Bonus trotzdem). */
  maxCredits?: number;
  capReached?: boolean;
  /** Eingelöster Code; `readyAt` = frühestens gutgeschrieben (Kontoalter), solange noch offen. */
  redeemed: { status: 'pending' | 'credited'; garments: number; readyAt?: number } | null;
  canRedeem: boolean;
  appUrl: string | null;
  /** Einladungen versprechen „1 Monat Plus gratis“ (Store-Angebote eingerichtet). Fehlt bei älteren Servern. */
  giftMonth?: boolean;
  /** Eingelöst: Angebotscode für den App Store (Android nimmt das Angebot „einladung“ aus Google Play). */
  inviteOffer?: { iosCode: string | null; appleAppId: string | null } | null;
}

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!isBackendMode()) throw new BackendError(t('Abstimmungen brauchen die Verbindung zum Server.'));
  const res = await apiFetch(path, init);
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

const post = <T>(path: string, body: unknown) => json<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// ── Status (Schalter) ───────────────────────────────────────────────────────────

interface PollsState {
  status: PollsStatus | null;
  loading: boolean;
  /** Eigene Abstimmungen (zuletzt geladen) – für die Zeile im Tagebuch. */
  polls: Poll[] | null;
  /** Eigener Einladungscode (für die Fußzeile beim Teilen). */
  code: string | null;
}

export const usePolls = create<PollsState>(() => ({ status: null, loading: false, polls: null, code: null }));

const OFF: PollsStatus = { enabled: false };

/** Status holen; ohne Backend, abgemeldet oder bei Fehler gilt die Funktion als aus. */
export async function refreshPollsStatus(): Promise<PollsStatus> {
  if (!isBackendMode() || isSignedOut()) {
    usePolls.setState({ status: OFF });
    return OFF;
  }
  usePolls.setState({ loading: true });
  try {
    const status = await json<PollsStatus>('/v1/polls/status');
    usePolls.setState({ status });
    return status;
  } catch {
    usePolls.setState((s) => ({ status: s.status ?? OFF }));
    return usePolls.getState().status ?? OFF;
  } finally {
    usePolls.setState({ loading: false });
  }
}

/** Ist die Abstimmung für dieses Konto an? Holt den Status beim ersten Aufruf. */
export function usePollsEnabled(): boolean {
  const status = usePolls((s) => s.status);
  useEffect(() => {
    if (status === null && !usePolls.getState().loading) void refreshPollsStatus();
  }, [status]);
  return !!status?.enabled;
}

// ── Abstimmungen ────────────────────────────────────────────────────────────────

export async function fetchPolls(): Promise<Poll[]> {
  const { polls } = await json<{ polls: Poll[] }>('/v1/polls');
  usePolls.setState({ polls });
  return polls;
}

export const fetchPoll = (id: string) => json<{ poll: Poll }>(`/v1/polls/${encodeURIComponent(id)}`).then((r) => r.poll);

export async function deletePoll(id: string): Promise<void> {
  await json<{ deleted: boolean }>(`/v1/polls/${encodeURIComponent(id)}`, { method: 'DELETE' });
  usePolls.setState((s) => ({ polls: s.polls?.filter((p) => p.id !== id) ?? null }));
}

export interface PollDraftOption {
  title: string;
  garments: Garment[];
}

/**
 * Abstimmung anlegen: Teil-Bilder (jedes nur einmal, auch wenn es in mehreren Outfits steckt) verkleinert
 * hochladen, dazu die Positionen der Collage. Keine Fotos der Nutzerin, keine Preise, keine Namen.
 */
export async function createPoll(input: { question: string; options: PollDraftOption[] }): Promise<{ id: string; url: string }> {
  const index = new Map<string, number>();
  const uris: string[] = [];
  const options: PollOptionInput[] = input.options.map((o) => {
    const garments = o.garments.slice(0, POLL.maxSlotsPerOption);
    const slots = layoutCollage(garments, POLL_TILE_ASPECT).map((s) => {
      let img = index.get(s.garment.id);
      if (img === undefined) {
        img = uris.length;
        index.set(s.garment.id, img);
        uris.push(s.garment.imageUri);
      }
      return { img, left: s.left, top: s.top, width: s.width, height: s.height };
    });
    return { title: o.title, garmentIds: garments.map((g) => g.id), slots };
  });
  const check = validatePollInput({ question: input.question, options, imageCount: uris.length });
  if (!check.ok) throw new BackendError(POLL_INPUT_MESSAGE[check.error]);
  const images = await Promise.all(uris.map((uri) => shrinkForUpload(uri, POLL.imageMaxSide).then(({ base64, mime }) => ({ mime, data: base64 }))));
  const created = await post<{ id: string; url: string }>('/v1/polls', { question: check.value.question, options: check.value.options, images });
  void fetchPolls().catch(() => undefined);
  return created;
}

// ── Einladungsbonus ─────────────────────────────────────────────────────────────

export async function fetchReferral(): Promise<ReferralInfo> {
  const info = await json<ReferralInfo>('/v1/referral');
  usePolls.setState({ code: info.code });
  return info;
}

export const redeemReferral = (code: string) => post<ReferralInfo>('/v1/referral/redeem', { code });

/** Fehlertext für die Anzeige. */
export function errorText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : t('Das hat nicht geklappt. Bitte später erneut versuchen.');
}

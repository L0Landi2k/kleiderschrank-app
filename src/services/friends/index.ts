import { useEffect } from 'react';
import { AppState } from 'react-native';

import { EMPTY_OVERVIEW, FRIENDS, openForMe, type Answer, type Ask, type AskView, type FriendsOverview, type WornState } from '@/domain/friends';
import { newId } from '@/domain/id';
import { t } from '@/i18n';
import { apiFetch, BackendError, errorFrom, isBackendMode, isSignedOut } from '@/services/backend/api';
import { track } from '@/services/metrics/bus';
import { useFriendsStore, type OutboxAsk } from '@/store/friends';
import { useWardrobe } from '@/store/wardrobe';

import { buildAsk, type Look } from './build';
import { pushLang, pushToken } from './push';

/**
 * Freunde, Gruppen und Outfit-Fragen (Server: server/src/friends.ts, Regeln: src/domain/friends.ts). Der Server
 * entscheidet, ob es die Funktion für dieses Konto gibt; ohne Backend, abgemeldet oder aus: kein Einstieg in der App.
 * Jede Änderung liefert die neue Übersicht zurück.
 */

const set = useFriendsStore.setState;
const get = useFriendsStore.getState;

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!isBackendMode()) throw new BackendError(t('Dafür braucht es die Verbindung zum Server.'), 400);
  const res = await apiFetch(path, init);
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

const send = <T>(method: string, path: string, body?: unknown) =>
  json<T>(`/v1/friends${path}`, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });

/** Ohne Netz hat ein Fehler keinen Status. */
export const isOffline = (e: unknown): boolean => e instanceof BackendError && e.status === undefined;
export const reasonOf = (e: unknown): string | undefined => (e instanceof BackendError ? e.reason : undefined);
export const errorText = (e: unknown): string => (e instanceof Error && e.message ? e.message : t('Das hat nicht geklappt. Bitte später erneut versuchen.'));

let changes = 0;

function apply(raw: FriendsOverview): FriendsOverview {
  // Ausgeschaltet meldet der Server nur `enabled: false`.
  const overview = raw.enabled ? raw : EMPTY_OVERVIEW;
  const now = Date.now();
  changes++;
  set((s) => ({
    overview,
    // Eingelöste Einladungen kennt nur der Server als Zahl: die ältesten Codes fallen weg.
    invites: s.invites.filter((i) => i.expiresAt > now).slice(0, overview.openInvites),
  }));
  return overview;
}

const change = async (method: string, path: string, body?: unknown): Promise<FriendsOverview> => apply(await send<FriendsOverview>(method, path, body));

let refreshing: Promise<void> | null = null;

/** Stand vom Server holen; ohne Netz bleibt der letzte Stand. Danach Liegengebliebenes verschicken. */
export function refreshFriends(): Promise<void> {
  if (!isBackendMode() || isSignedOut()) {
    set({ overview: EMPTY_OVERVIEW });
    return Promise.resolve();
  }
  refreshing ??= (async () => {
    set({ loading: true });
    const before = changes;
    try {
      const fresh = await json<FriendsOverview>('/v1/friends');
      // Zwischendurch hat eine eigene Änderung schon einen neueren Stand geliefert.
      if (changes === before) apply(fresh);
      if (get().overview.enabled) await flushOutbox();
    } catch {
      // Beim nächsten Anlass wieder.
    } finally {
      set({ loading: false });
      refreshing = null;
    }
  })();
  return refreshing;
}

// ── Menschen ────────────────────────────────────────────────────────────────────

export const saveProfile = (name: string) => change('PUT', '/profile', { name, rules: true });

/** Neue Einladung (Link und QR-Code). Eine noch offene wird weiterverwendet, bis sie jemand annimmt. */
export async function createInvite(fresh = false): Promise<{ code: string; url: string; expiresAt: number }> {
  const known = get().invites[0];
  if (known && !fresh && known.expiresAt > Date.now() + 86_400_000) return known;
  const invite = await send<{ code: string; url: string; expiresAt: number }>('POST', '/invites');
  set((s) => ({ invites: [invite, ...s.invites], overview: { ...s.overview, openInvites: s.overview.openInvites + 1 } }));
  return invite;
}

export const peekInvite = (code: string) => send<{ userId: string; name: string; already: boolean }>('GET', `/invites/${encodeURIComponent(code)}`);

export async function acceptInvite(code: string): Promise<void> {
  await change('POST', `/invites/${encodeURIComponent(code)}/accept`);
  track('friend_added');
}

export const askToConnect = (userId: string) => change('POST', '/requests', { userId });
export async function answerRequest(userId: string, accept: boolean): Promise<void> {
  await change(accept ? 'POST' : 'DELETE', `/requests/${userId}`);
  if (accept) track('friend_added');
}
export const removeFriend = (userId: string) => change('DELETE', `/people/${userId}`);
export const blockPerson = (userId: string) => change('POST', '/blocks', { userId });
export const unblockPerson = (userId: string) => change('DELETE', `/blocks/${userId}`);

// ── Gruppen ─────────────────────────────────────────────────────────────────────

export const createGroup = (name: string, members: string[]) => change('POST', '/groups', { name, members });
export const updateGroup = (id: string, patch: { name?: string; add?: string[]; remove?: string[] }) => change('PATCH', `/groups/${id}`, patch);
export const joinGroup = (id: string) => change('POST', `/groups/${id}/join`);
export const leaveGroup = (id: string) => change('DELETE', `/groups/${id}`);

// ── Fragen ──────────────────────────────────────────────────────────────────────

export interface AskDraft {
  question: string;
  view: AskView;
  looks: Look[];
  to: string[];
  groups: string[];
  link?: boolean;
}

async function post(draft: AskDraft): Promise<{ id: string; url: string | null }> {
  const { looks, ...rest } = draft;
  const body = await buildAsk(rest.question, rest.view, looks);
  const res = await send<{ id: string; url: string | null }>('POST', '/asks', { ...body, to: rest.to, groups: rest.groups, link: !!rest.link });
  track('ask_sent', rest.link ? 'link' : rest.groups.length ? 'group' : 'friends');
  void refreshFriends();
  return res;
}

/**
 * Frage verschicken. Ohne Internet landet sie im Ausgang und geht raus, sobald wieder Netz da ist
 * (nur für Freunde und Gruppen: Ein Link lässt sich ohne Server nicht erstellen).
 */
export async function sendAsk(draft: AskDraft): Promise<{ id: string; url: string | null; queued?: boolean }> {
  try {
    return await post(draft);
  } catch (e) {
    if (!isOffline(e) || draft.link) throw e;
    const id = newId('o_');
    const looks = draft.looks.map((l) => ({ title: l.title, garmentIds: l.garments.map((g) => g.id) }));
    set((s) => ({ outbox: [{ id, createdAt: Date.now(), question: draft.question, view: draft.view, looks, to: draft.to, groups: draft.groups }, ...s.outbox] }));
    return { id, url: null, queued: true };
  }
}

export const dropOutbox = (id: string) => set((s) => ({ outbox: s.outbox.filter((o) => o.id !== id) }));

let flushing = false;

async function flushOutbox(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    for (const item of [...get().outbox].reverse()) {
      if (item.error) continue;
      if (Date.now() - item.createdAt > FRIENDS.ttlDays * 86_400_000) {
        dropOutbox(item.id);
        continue;
      }
      const looks = resolveLooks(item);
      if (!looks) {
        fail(item, t('Ein Teil davon ist nicht mehr in deinem Schrank.'));
        continue;
      }
      try {
        await post({ question: item.question, view: item.view, looks, to: item.to, groups: item.groups });
        dropOutbox(item.id);
      } catch (e) {
        if (isOffline(e)) return;
        fail(item, errorText(e));
      }
    }
  } finally {
    flushing = false;
  }
}

const fail = (item: OutboxAsk, error: string) => set((s) => ({ outbox: s.outbox.map((o) => (o.id === item.id ? { ...o, error } : o)) }));

function resolveLooks(item: Pick<OutboxAsk, 'looks'>): Look[] | null {
  const byId = new Map(useWardrobe.getState().garments.map((g) => [g.id, g]));
  const looks = item.looks.map((l) => ({ title: l.title, garments: l.garmentIds.flatMap((id) => byId.get(id) ?? []) }));
  return looks.every((l, i) => l.garments.length === item.looks[i].garmentIds.length) ? looks : null;
}

export async function answerAsk(id: string, answer: Answer): Promise<void> {
  const first = !get().overview.asks.find((a) => a.id === id)?.myAnswer;
  await change('PUT', `/asks/${id}/answer`, answer);
  if (first) track('ask_answered', answer.kind);
}
export const undoAnswer = (id: string) => change('DELETE', `/asks/${id}/answer`);
export const withdrawAsk = (id: string) => change('DELETE', `/asks/${id}`);
export const tellWorn = (id: string, state: WornState) => change('POST', `/asks/${id}/worn`, { state });
export const hideAsk = (id: string) => change('POST', `/asks/${id}/hide`);
export const reportAsk = (id: string, reason: string, answerId?: string) => change('POST', `/asks/${id}/report`, { reason, ...(answerId ? { answerId } : {}) });

export async function askLink(id: string): Promise<string> {
  const { url } = await send<{ url: string }>('POST', `/asks/${id}/link`);
  set((s) => ({ overview: { ...s.overview, asks: s.overview.asks.map((a) => (a.id === id ? { ...a, link: url } : a)) } }));
  return url;
}

/** Geöffnet: Punkt weg, sofort auf dem Handy und still auf dem Server. */
export function markSeen(ask: Ask): void {
  if (ask.mine ? !ask.unread : ask.seen) return;
  set((s) => ({ overview: { ...s.overview, asks: s.overview.asks.map((a) => (a.id === ask.id ? { ...a, seen: true, unread: 0 } : a)) } }));
  void send('POST', `/asks/${ask.id}/seen`).catch(() => undefined);
}

// ── Mitteilungen ────────────────────────────────────────────────────────────────

/** Erlaubnis erfragen (nur auf Tippen) und die Adresse dieses Handys hinterlegen. */
export async function enablePush(): Promise<boolean> {
  set({ pushAsked: true });
  return registerPush(true);
}

async function registerPush(ask: boolean): Promise<boolean> {
  if (!get().overview.push) return false;
  const token = await pushToken(ask);
  if (!token) return false;
  return send('POST', '/push', { token, lang: pushLang() }).then(
    () => true,
    () => false,
  );
}

// ── Start und Hooks ─────────────────────────────────────────────────────────────

let started = false;
let last = 0;
let pushDone = false;

/** Beim App-Start und beim Zurückkehren in die App abgleichen (höchstens einmal je Minute). */
export function startFriendsSync(): void {
  if (started || !isBackendMode()) return;
  started = true;
  const refresh = () => {
    if (Date.now() - last < 60_000) return;
    last = Date.now();
    void refreshFriends().then(() => {
      if (pushDone || !get().overview.enabled || !get().overview.profile) return;
      pushDone = true;
      void registerPush(false);
    });
  };
  AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });
  setTimeout(refresh, 2000);
}

export function useFriends(): FriendsOverview {
  return useFriendsStore((s) => s.overview);
}

export const useFriendsEnabled = (): boolean => useFriendsStore((s) => s.overview.enabled);

/** Beim Öffnen einer Freunde-Seite frisch holen. */
export function useFreshFriends(): FriendsOverview {
  useEffect(() => {
    void refreshFriends();
  }, []);
  return useFriends();
}

export const waitingAsks = (o: FriendsOverview) => openForMe(o.asks);

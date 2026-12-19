import { useEffect } from 'react';
import { AppState } from 'react-native';

import { digestOf, isUploadable, uploadPlan } from '@/domain/backup';
import {
  fromSharedGarment,
  isShareable,
  sanitizeSharedWardrobe,
  SHARE_FILE_NAME,
  sharedFiles,
  toSharedGarment,
  type HouseholdStatus,
  type PartnerSuggestion,
  type SharedModel,
  type SharedWardrobe,
  type SuggestionStatus,
} from '@/domain/household';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import type { StackBase } from '@/components/studio/LayerStack';
import { apiFetch, BackendError, errorFrom, isBackendMode, isSignedOut } from '@/services/backend/api';
import { identify, upload } from '@/services/backup/transfer';
import { refreshFamily } from '@/services/family';
import { bundledStudioBase, hasFit, studioBase } from '@/services/studio/fit';
import { useAccount } from '@/store/account';
import { useHouseholdStore } from '@/store/household';
import { useWardrobe } from '@/store/wardrobe';

import { clearPartnerFiles, fetchPartnerFile, partnerFileUri } from './files';

/**
 * Haushalt (Partner verknüpfen), Server: server/src/household.ts, Regeln: src/domain/household.ts.
 * Ohne Backend, abgemeldet oder auf dem Server ausgeschaltet gibt es in der App keinen Einstieg.
 */

const set = useHouseholdStore.setState;
const get = useHouseholdStore.getState;

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!isBackendMode()) throw new BackendError(t('Dafür braucht es die Verbindung zum Server.'));
  const res = await apiFetch(path, init);
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

const send = <T>(method: string, path: string, body?: unknown) =>
  json<T>(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });

const OFF: HouseholdStatus = { enabled: false, household: null };

function applyStatus(status: HouseholdStatus): HouseholdStatus {
  const before = get().status?.household;
  const now = status.household;
  set({ status });
  // Einladung eingelöst oder abgelaufen: Code nicht länger zeigen.
  const invite = get().invite;
  if (invite && (!now || now.partner || invite.expiresAt < Date.now())) set({ invite: null });
  // Partner weg oder teilt nicht mehr: alles von ihm Geladene entfernen.
  const partnerGone = !now?.partner || !now.partner.shareWardrobe || (before?.partner && before.partner.userId !== now.partner.userId);
  if (partnerGone && (get().partnerWardrobe || Object.keys(get().partnerUris).length)) {
    set({ partnerWardrobe: null, partnerEtag: null, partnerUris: {} });
    void clearPartnerFiles();
  }
  if (!now) set({ shareSig: null, incoming: [], outgoing: [] });
  return status;
}

let refreshing: Promise<HouseholdStatus> | null = null;

/** Stand vom Server holen (samt Vorschlägen, sobald es einen Partner gibt). Bei Fehler bleibt der letzte Stand. */
export function refreshHousehold(): Promise<HouseholdStatus> {
  if (!isBackendMode() || isSignedOut()) {
    set({ status: OFF });
    return Promise.resolve(OFF);
  }
  refreshing ??= (async () => {
    set({ loading: true });
    try {
      const status = applyStatus(await json<HouseholdStatus>('/v1/household'));
      if (status.household?.partner) await refreshSuggestions().catch(() => undefined);
      return status;
    } catch {
      return get().status ?? OFF;
    } finally {
      set({ loading: false });
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function createHousehold(name: string): Promise<void> {
  const res = await send<HouseholdStatus & { invite: { code: string; expiresAt: number } }>('POST', '/v1/household', { name });
  applyStatus({ enabled: res.enabled, household: res.household });
  set({ invite: res.invite });
  scheduleShare(500);
  void refreshFamily();
}

export async function newInviteCode(): Promise<void> {
  const res = await send<{ invite: { code: string; expiresAt: number } }>('POST', '/v1/household/invite');
  set({ invite: res.invite });
  await refreshHousehold();
}

export async function joinHousehold(code: string, name: string): Promise<void> {
  applyStatus(await send<HouseholdStatus>('POST', '/v1/household/join', { code, name }));
  scheduleShare(500);
  void refreshSuggestions().catch(() => undefined);
  afterMembershipChange();
}

export async function updateMember(patch: { name?: string; shareWardrobe?: boolean; allowSuggest?: boolean; shareModel?: boolean }): Promise<void> {
  applyStatus(await send<HouseholdStatus>('PATCH', '/v1/household/me', patch));
  // Nach „nicht mehr teilen“ liegt nichts mehr auf dem Server; beim Wiedereinschalten und bei „Modell teilen“ neu hochladen.
  if (patch.shareWardrobe !== undefined || patch.shareModel !== undefined) {
    set({ shareSig: null });
    scheduleShare(300);
  }
}

export async function leaveHousehold(): Promise<void> {
  applyStatus(await send<HouseholdStatus>('DELETE', '/v1/household/me'));
  set({ invite: null });
  afterMembershipChange();
}

/** Beitreten oder Verlassen ändert, was gilt: Stufe (Familie gilt für beide) und die Kinderprofile des Haushalts. */
function afterMembershipChange(): void {
  void useAccount.getState().refresh();
  void refreshFamily();
}

// ---------------------------------------------------------------------------
// Eigenen Schrank teilen

interface ShareBuild {
  state: Omit<SharedWardrobe, 'savedAt'>;
  files: { uri: string; name: string }[];
  /** Dateiname des Teil-Bilds je Teil (für „passend zu mir“ in Vorschlägen). */
  imageOf: Map<string, string>;
}

async function buildShare(): Promise<ShareBuild> {
  const { garments, profile } = useWardrobe.getState();
  const me = get().status?.household?.me;
  const base = studioBase(profile);
  const files = new Map<string, string>();
  const imageOf = new Map<string, string>();
  const nameOf = async (uri: string | undefined): Promise<string | null> => {
    if (!isUploadable(uri)) return null;
    const id = await identify(uri);
    if (!id || !SHARE_FILE_NAME.test(id.name)) return null;
    files.set(id.name, uri);
    return id.name;
  };
  // Modell: das eingebaute nur als Schlüssel; das persönliche (ein Bild der Person) nur mit eigenem Schalter.
  let model: SharedModel | null = null;
  if (!profile.avatarUri) model = { kind: 'bundled', key: base.key };
  else if (me?.shareModel) {
    const file = await nameOf(profile.avatarUri);
    if (file) model = { kind: 'personal', file, aspect: base.aspect };
  }
  const shared = [];
  for (const g of garments) {
    if (!isShareable(g)) continue;
    const image = await nameOf(g.imageUri);
    if (!image) continue;
    imageOf.set(g.id, image);
    // Ebenen am Modell nur, wenn auch das Modell geteilt wird (sonst kann der Partner sie nicht zeigen).
    const layer = model && hasFit(g, base.key) ? await nameOf(g.fitted?.uri) : null;
    shared.push(toSharedGarment(g, { image, ...(layer ? { layer } : {}) }, layer ? g.fitted : undefined));
  }
  return {
    state: { v: 1, wardrobeType: profile.wardrobeType ?? 'women', model, garments: shared },
    files: [...files].map(([name, uri]) => ({ name, uri })),
    imageOf,
  };
}

/** Dateinamen der Teil-Bilder im eigenen geteilten Schrank (leer, wenn nicht geteilt wird). */
export async function ownShareFiles(garmentIds: string[]): Promise<string[]> {
  if (!get().status?.household?.me.shareWardrobe) return [];
  const { imageOf } = await buildShare();
  return garmentIds.map((id) => imageOf.get(id)).filter((x): x is string => !!x);
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

let shareJob: Promise<void> | null = null;
let shareAgain = false;

/** Eigenen Schrank für den Partner hochladen: nur Geändertes, Überzähliges danach entfernen. */
export function syncShare(): Promise<void> {
  if (shareJob) {
    shareAgain = true;
    return shareJob;
  }
  shareJob = (async () => {
    try {
      const me = get().status?.household?.me;
      if (!isBackendMode() || isSignedOut() || !me?.shareWardrobe || !useWardrobe.getState().hydrated) return;
      const build = await buildShare();
      const body = JSON.stringify(build.state);
      const sig = digestOf(body);
      if (sig === get().shareSig && me.wardrobe) return;
      set({ sharing: true });
      const { files: remote } = await json<{ files: string[] }>('/v1/household/wardrobe/files');
      const plan = uploadPlan(
        build.files.map((f) => f.name),
        remote,
      );
      const byName = new Map(build.files.map((f) => [f.name, f.uri]));
      const failed = new Set<string>();
      await pool(plan.upload, 3, async (name) => {
        try {
          await upload(byName.get(name)!, name, '/v1/household/wardrobe/files');
        } catch (e) {
          // Zu große Datei o. Ä.: dieses Bild fehlt dem Partner, der Rest geht trotzdem. Ohne Netz ganz abbrechen.
          if (e instanceof Error && 'status' in e && (e as { status: number }).status === 0) throw e;
          failed.add(name);
        }
      });
      const garments = build.state.garments.filter((g) => !failed.has(g.file)).map((g) => (g.layer && failed.has(g.layer.file) ? { ...g, layer: undefined } : g));
      const saved = await send<{ etag: string; updatedAt: number; count: number }>('PUT', '/v1/household/wardrobe', { ...build.state, garments, savedAt: Date.now() });
      await pool(plan.orphans, 3, async (name) => {
        await send('DELETE', `/v1/household/wardrobe/files/${encodeURIComponent(name)}`).catch(() => undefined);
      });
      const status = get().status;
      if (status?.household) {
        set({ shareSig: failed.size ? null : sig, status: { ...status, household: { ...status.household, me: { ...status.household.me, wardrobe: saved } } } });
      }
    } catch {
      // Beim nächsten Anlass wieder versuchen.
    } finally {
      set({ sharing: false });
      shareJob = null;
      if (shareAgain) {
        shareAgain = false;
        scheduleShare(2000);
      }
    }
  })();
  return shareJob;
}

let shareTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleShare(ms: number): void {
  if (shareTimer) clearTimeout(shareTimer);
  shareTimer = setTimeout(() => {
    shareTimer = null;
    void syncShare();
  }, ms);
}

// ---------------------------------------------------------------------------
// Schrank des Partners

let partnerJob: Promise<void> | null = null;

/** Geteilten Schrank des Partners laden (nur mit Abo; Bilder einmalig in den Cache). */
export function loadPartnerWardrobe(): Promise<void> {
  partnerJob ??= (async () => {
    try {
      const h = get().status?.household;
      if (!h?.partner?.wardrobe || !h.canAct) return;
      let wardrobe = get().partnerWardrobe;
      if (!wardrobe || get().partnerEtag !== h.partner.wardrobe.etag) {
        wardrobe = sanitizeSharedWardrobe(await json<unknown>('/v1/household/partner/wardrobe'));
        if (!wardrobe) return;
        set({ partnerWardrobe: wardrobe, partnerEtag: h.partner.wardrobe.etag });
      }
      const names = sharedFiles(wardrobe);
      const uris: Record<string, string> = { ...get().partnerUris };
      const missing: string[] = [];
      for (const name of names) {
        if (uris[name]) continue;
        const ready = await partnerFileUri(name);
        if (ready) uris[name] = ready;
        else missing.push(name);
      }
      set({ partnerUris: uris, partnerProgress: missing.length ? { done: 0, total: missing.length } : null });
      let done = 0;
      await pool(missing, 4, async (name) => {
        const uri = await fetchPartnerFile(name);
        done++;
        set((s) => ({ partnerUris: uri ? { ...s.partnerUris, [name]: uri } : s.partnerUris, partnerProgress: { done, total: missing.length } }));
      });
    } finally {
      set({ partnerProgress: null });
      partnerJob = null;
    }
  })();
  return partnerJob;
}

/** Modell des Partners für die Anzeige (null = nicht geteilt oder noch nicht geladen). */
export function partnerBase(wardrobe: SharedWardrobe | null, uris: Record<string, string>): StackBase | null {
  const m = wardrobe?.model;
  if (!m) return null;
  if (m.kind === 'bundled') return bundledStudioBase(m.key) ?? null;
  const uri = uris[m.file];
  return uri ? { key: m.file, source: { uri }, aspect: m.aspect } : null;
}

/** Teile des Partners als `Garment` (nur die, deren Bild schon geladen ist). */
export function partnerGarments(wardrobe: SharedWardrobe | null, uris: Record<string, string>): Garment[] {
  if (!wardrobe) return [];
  const key = wardrobe.model ? (wardrobe.model.kind === 'bundled' ? wardrobe.model.key : wardrobe.model.file) : null;
  return wardrobe.garments.map((g) => fromSharedGarment(g, (file) => uris[file] ?? '', key)).filter((g) => !!g.imageUri);
}

/** Schrank des Partners in einer Komponente nutzen: lädt beim ersten Gebrauch. */
export function usePartnerWardrobe(): { garments: Garment[]; base: StackBase | null; wardrobe: SharedWardrobe | null; progress: { done: number; total: number } | null } {
  const wardrobe = useHouseholdStore((s) => s.partnerWardrobe);
  const uris = useHouseholdStore((s) => s.partnerUris);
  const progress = useHouseholdStore((s) => s.partnerProgress);
  const etag = useHouseholdStore((s) => s.status?.household?.partner?.wardrobe?.etag);
  const canAct = useHouseholdStore((s) => !!s.status?.household?.canAct);
  useEffect(() => {
    if (etag && canAct) void loadPartnerWardrobe();
  }, [etag, canAct]);
  return { garments: partnerGarments(wardrobe, uris), base: partnerBase(wardrobe, uris), wardrobe, progress };
}

// ---------------------------------------------------------------------------
// Vorschläge

export async function refreshSuggestions(): Promise<void> {
  const res = await json<{ incoming: PartnerSuggestion[]; outgoing: PartnerSuggestion[] }>('/v1/household/suggestions');
  set({ incoming: res.incoming, outgoing: res.outgoing });
}

export async function sendSuggestion(input: { garmentIds: string[]; withFiles?: string[]; note?: string }): Promise<void> {
  const { suggestion } = await send<{ suggestion: PartnerSuggestion }>('POST', '/v1/household/suggestions', input);
  set((s) => ({ outgoing: [suggestion, ...s.outgoing] }));
}

export async function answerSuggestion(id: string, status: Exclude<SuggestionStatus, 'new'>): Promise<void> {
  set((s) => ({ incoming: s.incoming.map((x) => (x.id === id ? { ...x, status } : x)) }));
  await send('POST', `/v1/household/suggestions/${encodeURIComponent(id)}`, { status });
}

export async function withdrawSuggestion(id: string): Promise<void> {
  await send('DELETE', `/v1/household/suggestions/${encodeURIComponent(id)}`);
  set((s) => ({ outgoing: s.outgoing.filter((x) => x.id !== id) }));
}

/** Bilder, die einem Vorschlag beiliegen (Outfit des Absenders), laden. */
export async function loadSuggestionFiles(names: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const name of names) {
    const uri = await fetchPartnerFile(name);
    if (uri) out.push(uri);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Start

let started = false;
let lastRefresh = 0;

/** Beim App-Start: Stand holen, eigenen Schrank bei Änderungen nachziehen. Ohne Backend passiert nichts. */
export function startHouseholdSync(): void {
  if (started || !isBackendMode()) return;
  started = true;
  const refresh = () => {
    if (Date.now() - lastRefresh < 5 * 60_000) return;
    lastRefresh = Date.now();
    void refreshHousehold().then((s) => {
      if (s.household?.me.shareWardrobe) scheduleShare(4000);
    });
  };
  useWardrobe.subscribe((s, prev) => {
    if ((s.garments !== prev.garments || s.profile !== prev.profile) && get().status?.household?.me.shareWardrobe) scheduleShare(20_000);
  });
  AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });
  setTimeout(refresh, 2500);
}

/** Haushalt des Kontos (null = keiner, Funktion aus oder noch nicht geladen). */
export function useHousehold() {
  return useHouseholdStore((s) => (s.status?.enabled ? s.status.household : null));
}

/** Ist die Funktion für dieses Konto verfügbar (Server an, Backend-Modus)? */
export function useHouseholdAvailable(): boolean {
  const enabled = useHouseholdStore((s) => !!s.status?.enabled);
  return isBackendMode() && enabled;
}

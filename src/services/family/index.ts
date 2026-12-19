import { AppState } from 'react-native';

import {
  activeChildren,
  CHILD_KIND_INFO,
  childStock,
  EMPTY_FAMILY,
  mergeFamilyDocs,
  pieceCount,
  sanitizeFamilyDoc,
  type ChildItem,
  type ChildItemKind,
  type ChildProfile,
  type FamilyDoc,
  type Warmth,
} from '@/domain/children';
import { demoBabyItems } from '@/domain/babyDress';
import { FAMILY } from '@/domain/plans';
import { t } from '@/i18n';
import { apiFetch, BackendError, errorFrom, isBackendMode, isSignedOut } from '@/services/backend/api';
import { useFamilyStore } from '@/store/family';

/**
 * Kinderprofile, Server: server/src/family.ts, Regeln: src/domain/children.ts.
 * Änderungen gelten sofort auf dem Handy und werden danach übertragen; hat das andere Elternteil inzwischen
 * etwas geändert, wird zusammengeführt (je Eintrag gewinnt der neuere). Ohne Netz bleibt die Änderung vorgemerkt.
 */

const set = useFamilyStore.setState;
const get = useFamilyStore.getState;

interface ServerStatus {
  enabled: boolean;
  maxChildren?: number;
  itemsPerChild?: number;
  shared?: boolean;
  baby?: boolean;
  babyDemo?: boolean;
  rev?: number;
  doc?: unknown;
}

const usable = () => isBackendMode() && !isSignedOut();

let syncing: Promise<void> | null = null;

async function pushOnce(): Promise<'ok' | 'again'> {
  const { doc, rev } = get();
  const res = await apiFetch('/v1/family', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rev, doc }) });
  if (res.status === 409) {
    const body = (await res.json().catch(() => null)) as { rev?: number; doc?: unknown; error?: { reason?: string; message?: string } } | null;
    const theirs = sanitizeFamilyDoc(body?.doc);
    if (theirs && typeof body?.rev === 'number') {
      set({ doc: mergeFamilyDocs(get().doc, theirs), rev: body.rev });
      return 'again';
    }
    throw new BackendError(body?.error?.message ?? t('Das hat nicht geklappt. Bitte später erneut versuchen.'), 409, undefined, undefined, body?.error?.reason);
  }
  if (!res.ok) throw await errorFrom(res);
  const body = (await res.json()) as { rev: number; maxChildren?: number };
  // Inzwischen weiter geändert? Dann bleibt es vorgemerkt.
  const still = get().doc !== doc;
  set((s) => ({ rev: body.rev, dirty: still, info: s.info && body.maxChildren != null ? { ...s.info, maxChildren: body.maxChildren } : s.info }));
  return still ? 'again' : 'ok';
}

async function pull(): Promise<void> {
  const res = await apiFetch('/v1/family');
  if (!res.ok) throw await errorFrom(res);
  const body = (await res.json()) as ServerStatus;
  if (!body.enabled) {
    set({ info: { enabled: false, maxChildren: 0, itemsPerChild: FAMILY.itemsPerChild, shared: false } });
    return;
  }
  const theirs = sanitizeFamilyDoc(body.doc) ?? EMPTY_FAMILY;
  const info = { enabled: true, maxChildren: body.maxChildren ?? 0, itemsPerChild: body.itemsPerChild ?? FAMILY.itemsPerChild, shared: !!body.shared, baby: !!body.baby, babyDemo: !!body.babyDemo };
  set((s) => ({ info, rev: body.rev ?? 0, doc: s.dirty ? mergeFamilyDocs(s.doc, theirs) : theirs }));
}

/** Stand holen und Vorgemerktes übertragen. Fehler (kein Netz) bleiben still; der letzte Stand bleibt sichtbar. */
export function refreshFamily(): Promise<void> {
  if (!usable()) return Promise.resolve();
  syncing ??= (async () => {
    try {
      await pull();
      if (get().dirty && (get().info?.maxChildren ?? 0) > 0) for (let i = 0; i < 4 && (await pushOnce()) === 'again'; i++);
    } catch {
      // später erneut
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

/**
 * Liste ändern: sofort lokal, dann übertragen. Lehnt der Server ab (Grenze der Stufe, zu viele Teile), wird die
 * Änderung zurückgenommen und der Fehler gemeldet; ohne Netz bleibt sie vorgemerkt.
 */
export async function changeFamily(change: (doc: FamilyDoc, now: number) => FamilyDoc): Promise<void> {
  if (!usable()) throw new BackendError(t('Dafür braucht es die Verbindung zum Server.'));
  await syncing?.catch(() => undefined);
  const before = get().doc;
  const wasDirty = get().dirty;
  set({ doc: change(before, Date.now()), dirty: true });
  try {
    for (let i = 0; i < 4 && (await pushOnce()) === 'again'; i++);
  } catch (e) {
    if (e instanceof BackendError && e.status && e.status >= 400 && e.status < 500) {
      set({ doc: before, dirty: wasDirty });
      void refreshFamily();
      throw e;
    }
    // Kein Netz: vorgemerkt lassen.
  }
}

const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export async function addChild(input: { name: string; birth: string; size: number }): Promise<string> {
  const id = newId('c');
  await changeFamily((doc, now) => ({ ...doc, children: [...doc.children, { id, ...input, updatedAt: now }] }));
  return id;
}

/** Prüf-Konten: ein Beispiel-Baby (5 Monate) mit üblichem Schrank, um den Baby-Modus anzusehen. */
export async function addDemoBaby(name: string): Promise<string> {
  const id = newId('c');
  const born = new Date();
  born.setMonth(born.getMonth() - 5);
  const birth = `${born.getFullYear()}-${String(born.getMonth() + 1).padStart(2, '0')}-${String(Math.min(28, born.getDate())).padStart(2, '0')}`;
  const size = 68;
  await changeFamily((doc, now) => ({
    ...doc,
    children: [...doc.children, { id, name, birth, size, updatedAt: now }],
    items: [...doc.items, ...demoBabyItems(size).map((d, i): ChildItem => ({ id: `${id}i${i}`, childId: id, kind: d.kind, size, warmth: CHILD_KIND_INFO[d.kind].warmth, count: d.count, updatedAt: now, ...(d.tog != null ? { tog: d.tog } : {}) }))],
  }));
  return id;
}

export const updateChild = (id: string, patch: Partial<Pick<ChildProfile, 'name' | 'birth' | 'size'>>) =>
  changeFamily((doc, now) => ({ ...doc, children: doc.children.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: now } : c)) }));

/** Kind entfernen: Profil und Teile verschwinden (auf beiden Handys). */
export const removeChild = (id: string) =>
  changeFamily((doc, now) => ({
    ...doc,
    children: doc.children.map((c) => (c.id === id ? { ...c, name: '', deletedAt: now, updatedAt: now } : c)),
    items: doc.items.filter((i) => i.childId !== id),
  }));

export interface ItemInput {
  kind: ChildItemKind;
  size: number;
  warmth?: Warmth;
  tog?: number;
  count: number;
  label?: string;
}

/** Teil(e) eintragen; gleiche Art, Größe, Wärme und Notiz werden zu einer Zeile zusammengezählt. */
export const addItem = (childId: string, input: ItemInput) =>
  changeFamily((doc, now) => {
    const warmth = input.warmth ?? CHILD_KIND_INFO[input.kind].warmth;
    const same = doc.items.find(
      (i) => i.childId === childId && !i.deletedAt && !i.archivedAt && i.kind === input.kind && i.size === input.size && i.warmth === warmth && (i.label ?? '') === (input.label ?? '') && (i.tog ?? 0) === (input.tog ?? 0),
    );
    if (same) return { ...doc, items: doc.items.map((i) => (i === same ? { ...i, count: Math.min(30, i.count + input.count), updatedAt: now } : i)) };
    const item: ChildItem = { id: newId('i'), childId, kind: input.kind, size: input.size, warmth, count: input.count, updatedAt: now, ...(input.tog != null ? { tog: input.tog } : {}), ...(input.label ? { label: input.label } : {}) };
    return { ...doc, items: [...doc.items, item] };
  });

export const updateItem = (id: string, patch: Partial<Pick<ChildItem, 'count' | 'size' | 'warmth' | 'tog' | 'label'>>) =>
  changeFamily((doc, now) => ({ ...doc, items: doc.items.map((i) => (i.id === id ? { ...i, ...patch, updatedAt: now } : i)) }));

export const removeItem = (id: string) => changeFamily((doc, now) => ({ ...doc, items: doc.items.map((i) => (i.id === id ? { ...i, deletedAt: now, updatedAt: now } : i)) }));

/** Aussortieren (zu klein, weitergegeben) bzw. zurückholen. */
export const archiveItems = (ids: string[], archived = true) =>
  changeFamily((doc, now) => ({
    ...doc,
    items: doc.items.map((i) => {
      if (!ids.includes(i.id)) return i;
      const { archivedAt: _old, ...rest } = i;
      return archived ? { ...rest, archivedAt: now, updatedAt: now } : { ...rest, updatedAt: now };
    }),
  }));

let started = false;
let last = 0;

/** Beim App-Start und beim Zurückkehren in die App abgleichen (höchstens alle 5 Minuten). */
export function startFamilySync(): void {
  if (started || !isBackendMode()) return;
  started = true;
  const refresh = () => {
    if (Date.now() - last < 5 * 60_000) return;
    last = Date.now();
    void refreshFamily();
  };
  AppState.addEventListener('change', (state) => {
    if (state === 'active') refresh();
  });
  setTimeout(refresh, 3000);
}

/** Kinder des Kontos bzw. Haushalts (leer ohne Backend oder solange die Funktion aus ist). */
export function useChildren(): ChildProfile[] {
  const doc = useFamilyStore((s) => s.doc);
  const enabled = useFamilyStore((s) => !!s.info?.enabled);
  return enabled && isBackendMode() ? activeChildren(doc) : [];
}

/** Wie viele Kinderprofile erlaubt die Stufe (0 = keine oder noch nicht geladen)? */
export function useFamilyInfo() {
  const info = useFamilyStore((s) => s.info);
  return isBackendMode() && info?.enabled ? info : null;
}

/** Bestand eines Kindes (ohne Aussortiertes) und Stückzahl. */
export function useChildStock(childId: string): { stock: ChildItem[]; pieces: number } {
  const doc = useFamilyStore((s) => s.doc);
  const stock = childStock(doc, childId);
  return { stock, pieces: pieceCount(stock) };
}

import { useEffect } from 'react';
import { create } from 'zustand';

import { mailItemPreset, sanitizeMailItem, type MailItem } from '@/domain/mailImport';
import {
  createMailAddress,
  deleteInboxItem,
  deleteMailAddress,
  fetchInboxImage,
  fetchMailStatus,
  isBackendMode,
  isSignedOut,
  type InboxItem,
  type MailStatusInfo,
} from '@/services/backend/api';
import { enqueueQuickImport, isQuickImportAvailable } from '@/services/quickImport';
import { deleteImage, saveImage } from '@/services/storage/images';

/**
 * Bestellbestätigung weiterleiten → Teile (Server: server/src/mail.ts).
 *
 * Teile aus Mails bleiben im Server-Eingang, bis die Nutzerin sie übernimmt oder verwirft.
 * Die App hält nur eine Kopie im Speicher (kein eigener persistierter Store, nichts in der Sicherung).
 * Ohne Backend, abgemeldet oder solange der Server die Funktion nicht einschaltet, gibt es keinen Einstieg.
 */

export interface PendingMailItem {
  id: string;
  createdAt: number;
  batch?: string;
  item: MailItem;
  /** Lokale Kopie des Produktbilds (Datei bzw. Data-URI im Web). */
  imageUri: string;
}

interface MailState {
  /** null = noch nicht geladen. */
  status: MailStatusInfo | null;
  loading: boolean;
  /** Wartende Teile aus Bestellmails. */
  items: PendingMailItem[];
  /** IDs, die gerade in den Schrank übernommen werden. */
  importing: string[];
}

export const useMail = create<MailState>(() => ({ status: null, loading: false, items: [], importing: [] }));

const OFF: MailStatusInfo = { enabled: false, address: null, recent: [] };

/** Status holen; ohne Backend, abgemeldet oder bei Fehler gilt die Funktion als aus (bzw. bleibt wie sie war). */
export async function refreshMailStatus(): Promise<MailStatusInfo> {
  if (!isBackendMode() || isSignedOut()) {
    useMail.setState({ status: OFF });
    return OFF;
  }
  useMail.setState({ loading: true });
  try {
    const status = await fetchMailStatus();
    useMail.setState({ status: { enabled: !!status.enabled, address: status.address ?? null, recent: status.recent ?? [] } });
  } catch {
    useMail.setState((s) => ({ status: s.status ?? OFF }));
  } finally {
    useMail.setState({ loading: false });
  }
  return useMail.getState().status ?? OFF;
}

/** Ist die Funktion an? Holt den Status beim ersten Aufruf. */
export function useMailEnabled(): boolean {
  const status = useMail((s) => s.status);
  useEffect(() => {
    if (status === null && !useMail.getState().loading) void refreshMailStatus();
  }, [status]);
  return !!status?.enabled && !isSignedOut();
}

export async function createAddress(): Promise<void> {
  const { address } = await createMailAddress();
  useMail.setState((s) => ({ status: { ...(s.status ?? OFF), enabled: true, address } }));
}

export async function deleteAddress(): Promise<void> {
  await deleteMailAddress();
  useMail.setState((s) => ({ status: { ...(s.status ?? OFF), address: null } }));
}

const extOf = (mime: string) => (mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg');

/**
 * Vom Eingang (src/services/shop/inbox.ts) aufgerufen: aktueller Stand der Mail-Teile auf dem Server.
 * Bekannte Teile behalten ihr Bild, neue werden geladen, verschwundene fallen weg.
 */
export async function receiveMailItems(inbox: InboxItem[]): Promise<number> {
  const { items: known, importing } = useMail.getState();
  const byId = new Map(known.map((k) => [k.id, k]));
  const next: PendingMailItem[] = [];
  let added = 0;
  for (const entry of inbox) {
    if (importing.includes(entry.id)) continue;
    const have = byId.get(entry.id);
    if (have) {
      next.push(have);
      continue;
    }
    const item = sanitizeMailItem(entry.product);
    if (!item) continue;
    try {
      const dataUri = await fetchInboxImage(entry);
      const imageUri = await saveImage(`mailin_${entry.id}.${extOf(entry.mimeType)}`, dataUri);
      next.push({ id: entry.id, createdAt: entry.createdAt, batch: entry.batch, item, imageUri });
      added++;
    } catch {
      // Bild später erneut versuchen
    }
  }
  const keep = new Set(next.map((n) => n.id));
  for (const k of known) if (!keep.has(k.id)) void deleteImage(k.imageUri);
  useMail.setState({ items: next });
  // Neue Mail-Teile: auch die Liste „zuletzt empfangen“ auffrischen.
  if (added) void refreshMailStatus();
  return added;
}

/** Angehakte Teile in den Schrank übernehmen (Schnell-Import mit Vorbelegung, „Neu“ zum Prüfen). */
export function acceptMailItems(ids: string[]): number {
  if (!isQuickImportAvailable()) return 0;
  const picked = useMail.getState().items.filter((i) => ids.includes(i.id));
  if (!picked.length) return 0;
  useMail.setState((s) => ({
    items: s.items.filter((i) => !ids.includes(i.id)),
    importing: [...s.importing, ...picked.map((p) => p.id)],
  }));
  const done = (p: PendingMailItem) => useMail.setState((s) => ({ importing: s.importing.filter((id) => id !== p.id) }));
  enqueueQuickImport(
    picked.map((p) => ({
      uri: p.imageUri,
      preset: mailItemPreset(p.item),
      onImported: () => {
        done(p);
        void deleteImage(p.imageUri);
        // Bleibt der Eintrag auf dem Server, entfernt ihn der nächste Abgleich nicht – also hier löschen.
        deleteInboxItem(p.id).catch(() => undefined);
      },
      onFailed: () => {
        done(p);
        // Zurück in die Liste, damit nichts verloren geht.
        useMail.setState((s) => ({ items: s.items.some((i) => i.id === p.id) ? s.items : [...s.items, p] }));
      },
    })),
  );
  return picked.length;
}

/** Teile verwerfen (auch auf dem Server). */
export async function dismissMailItems(ids: string[]): Promise<void> {
  const picked = useMail.getState().items.filter((i) => ids.includes(i.id));
  useMail.setState((s) => ({ items: s.items.filter((i) => !ids.includes(i.id)) }));
  for (const p of picked) {
    void deleteImage(p.imageUri);
    await deleteInboxItem(p.id).catch(() => undefined);
  }
}

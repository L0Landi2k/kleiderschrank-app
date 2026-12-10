import { APP_WARDROBE_VERSION, applySnapshot, checkSnapshot, digestOf, referencedFiles, type BackupPreview, type BackupSnapshot } from '@/domain/backup';
import { t } from '@/i18n';
import { BackendError, fetchBackupInfo, fetchBackupState, peekBackup, recoverAccount } from '@/services/backend/api';
import { syncReminders } from '@/services/reminders';
import { deleteImage } from '@/services/storage/images';
import { isStudioAvailable } from '@/services/studio';
import { resumeFits } from '@/services/studio/fit';
import { initAccount, useAccount } from '@/store/account';
import { useBackup } from '@/store/backup';
import { useReminders } from '@/store/reminders';
import { useTrips } from '@/store/trips';
import { migrateWardrobe, useWardrobe, wardrobeData, wardrobeImageFiles } from '@/store/wardrobe';
import { useWeather } from '@/store/weather';

import { TransferError } from './errors';
import { download, finishDownloads, hasLocal, localUris } from './transfer';

/**
 * Wiederherstellen auf einem neuen Handy.
 *
 * 1. Vorschau mit dem Code (`peekBackup`) – das alte Handy bleibt dabei angemeldet.
 * 2. Erst auf „Wiederherstellen“ wird das Konto übernommen, dann alle Bilder geladen (3 gleichzeitig,
 *    fortsetzbar: die offene Liste liegt im Backup-Speicher).
 * 3. Erst wenn alle Bilder da sind, wird der Schrank in einem Schritt ersetzt; alte Bilder werden danach gelöscht.
 */

const DOWNLOAD_CONCURRENCY = 3;

export class RestoreError extends Error {
  constructor(
    message: string,
    public kind: 'no-backup' | 'newer-app' | 'invalid' | 'offline' | 'code',
  ) {
    super(message);
    this.name = 'RestoreError';
  }
}

/** Fehler bei einer Code-Eingabe: unbekannter Code, zu viele Versuche, Server gestört oder kein Netz. */
function codeError(e: unknown): RestoreError {
  if (!(e instanceof BackendError) || !e.status) return new RestoreError(t('Keine Verbindung. Bitte prüfe dein Internet und versuche es erneut.'), 'offline');
  if (e.status === 404 || e.status === 400) return new RestoreError(t('Diesen Code kennen wir nicht. Bitte prüfe ihn noch einmal.'), 'code');
  if (e.status === 429) return new RestoreError(e.message || t('Zu viele Versuche. Bitte versuche es später noch einmal.'), 'code');
  return new RestoreError(t('Der Server ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.'), 'offline');
}

/** Was liegt hinter dem Code? */
export async function previewRestore(code: string): Promise<{ exists: boolean; meta: BackupPreview | null }> {
  try {
    return await peekBackup(code);
  } catch (e) {
    throw codeError(e);
  }
}

async function loadSnapshot(): Promise<{ snapshot: BackupSnapshot; etag: string | null }> {
  const info = await fetchBackupInfo();
  if (!info.exists) throw new RestoreError(t('Konto übernommen, aber keine Sicherung gefunden.'), 'no-backup');
  const checked = checkSnapshot(await fetchBackupState());
  if (!checked.ok) {
    throw checked.reason === 'newer-app'
      ? new RestoreError(t('Diese Sicherung stammt aus einer neueren App-Version. Bitte aktualisiere die App.'), 'newer-app')
      : new RestoreError(t('Die Sicherung ist beschädigt und kann nicht gelesen werden.'), 'invalid');
  }
  return { snapshot: checked.snapshot, etag: info.etag };
}

/** Konto mit dem Code holen und die Wiederherstellung beginnen. */
export async function startRestore(code: string, replace: boolean, onProgress: (done: number, total: number) => void): Promise<void> {
  try {
    await recoverAccount(code);
  } catch (e) {
    throw codeError(e);
  }
  useBackup.getState().set({ signedOut: false, pause: null, phase: 'idle' });
  let loaded: { snapshot: BackupSnapshot; etag: string | null };
  try {
    loaded = await loadSnapshot();
  } catch (e) {
    // Konto ist trotzdem übernommen: Schrank auf diesem Gerät mit dem Konto abgleichen.
    await initAccount(useWardrobe.getState().garments.map((g) => g.id));
    throw e;
  }
  const names = referencedFiles(loaded.snapshot);
  useBackup.getState().set({ restore: { etag: loaded.etag, pending: names, total: names.length, replace } });
  await downloadAndApply(loaded, onProgress);
}

/** Sicherung des eigenen Kontos (ohne Code), z. B. wenn die Sicherung wegen eines leeren Schranks angehalten hat. */
export async function previewAccountBackup(): Promise<{ exists: boolean; meta: BackupPreview | null }> {
  try {
    const info = await fetchBackupInfo();
    return { exists: info.exists, meta: info.meta };
  } catch {
    throw new RestoreError(t('Keine Verbindung. Bitte prüfe dein Internet und versuche es erneut.'), 'offline');
  }
}

export async function startAccountRestore(replace: boolean, onProgress: (done: number, total: number) => void): Promise<void> {
  const loaded = await loadSnapshot();
  const names = referencedFiles(loaded.snapshot);
  useBackup.getState().set({ restore: { etag: loaded.etag, pending: names, total: names.length, replace } });
  await downloadAndApply(loaded, onProgress);
}

/** Unterbrochene Wiederherstellung fortsetzen. */
export async function resumeRestore(onProgress: (done: number, total: number) => void): Promise<void> {
  let loaded: { snapshot: BackupSnapshot; etag: string | null };
  try {
    loaded = await loadSnapshot();
  } catch (e) {
    if (e instanceof RestoreError) throw e;
    throw new RestoreError(t('Keine Verbindung. Die Wiederherstellung geht weiter, sobald du wieder online bist.'), 'offline');
  }
  await downloadAndApply(loaded, onProgress);
}

/** Wiederherstellung abbrechen (nur vor dem Ersetzen möglich; das Konto bleibt übernommen). */
export async function cancelRestore(): Promise<void> {
  const job = useBackup.getState().restore;
  if (!job) return;
  useBackup.getState().set({ restore: null });
  await initAccount(useWardrobe.getState().garments.map((g) => g.id));
}

async function downloadAndApply(loaded: { snapshot: BackupSnapshot; etag: string | null }, onProgress: (done: number, total: number) => void): Promise<void> {
  const all = referencedFiles(loaded.snapshot);
  const queue: string[] = [];
  for (const name of all) if (!(await hasLocal(name))) queue.push(name);
  let done = all.length - queue.length;
  onProgress(done, all.length);
  const remaining = new Set(queue);
  const saveProgress = () => {
    const job = useBackup.getState().restore;
    if (job) useBackup.getState().set({ restore: { ...job, etag: loaded.etag, pending: [...remaining], total: all.length } });
  };
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      try {
        await download(name);
      } catch (e) {
        // Fehlt ein Bild in der Cloud (z. B. war es zu groß), geht es ohne weiter.
        if (!(e instanceof TransferError && e.status === 404)) {
          queue.length = 0;
          saveProgress();
          throw !(e instanceof TransferError) || e.status === 0
            ? new RestoreError(t('Verbindung unterbrochen. Tippe auf „Fortsetzen“, es geht dort weiter, wo es aufgehört hat.'), 'offline')
            : e;
        }
      }
      remaining.delete(name);
      done++;
      onProgress(done, all.length);
      if (done % 10 === 0) saveProgress();
    }
  };
  await Promise.all(Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, queue.length) }, worker));
  await apply(loaded, all);
}

async function apply({ snapshot, etag }: { snapshot: BackupSnapshot; etag: string | null }, names: string[]): Promise<void> {
  const uris = await localUris(names);
  // Fehlte eine Datei in der Cloud (404), fällt das Feld weg statt auf eine tote Adresse zu zeigen.
  const restored = applySnapshot(snapshot, (name) => uris.get(name));
  const wardrobe =
    (snapshot.appWardrobeVersion ?? 0) < APP_WARDROBE_VERSION
      ? (migrateWardrobe(restored.wardrobe, snapshot.appWardrobeVersion ?? 0) as typeof restored.wardrobe)
      : restored.wardrobe;

  // Alte Bilder dieses Geräts erst nach dem Ersetzen löschen (und nur, was der neue Schrank nicht nutzt).
  const before = wardrobeImageFiles(wardrobeData(useWardrobe.getState()));
  useWardrobe.getState().replaceAll(wardrobe);
  useTrips.getState().replaceAll(restored.trips);
  if (restored.weatherCity) useWeather.getState().setCity(restored.weatherCity);
  if (restored.reminders) useReminders.getState().set(restored.reminders);
  const keep = new Set(wardrobeImageFiles(wardrobeData(useWardrobe.getState())));
  for (const uri of before) if (!keep.has(uri)) void deleteImage(uri);
  await finishDownloads(names);

  await initAccount(useWardrobe.getState().garments.map((g) => g.id));
  useBackup.getState().set({
    restore: null,
    enabled: true,
    offerDismissed: true,
    signedOut: false,
    pause: null,
    phase: 'idle',
    lastEtag: etag,
    lastBackupAt: snapshot.savedAt,
    lastFiles: names,
    // Nächster Lauf prüft den Stand neu (Pfade sind jetzt die dieses Geräts).
    lastDigest: digestOf(''),
    lastAccountId: useAccount.getState().status?.user.id ?? null,
    counts: { garments: snapshot.counts.garments, own: snapshot.counts.own, outfits: snapshot.counts.outfits, files: snapshot.counts.files },
    skipped: 0,
  });
  if (isStudioAvailable()) resumeFits();
  void syncReminders();
}

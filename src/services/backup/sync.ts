import { AppState } from 'react-native';

import { buildSnapshot, checkSnapshot, collectUris, digestOf, metaOf, referencedFiles, uploadGuard, uploadPlan, type BackupSnapshot } from '@/domain/backup';
import { t } from '@/i18n';
import {
  BackendError,
  createRecoveryCode,
  deleteBackup,
  deleteBackupFile,
  fetchBackupInfo,
  fetchBackupState,
  isBackendMode,
  listBackupFiles,
  putBackupState,
  setSignedOutListener,
  startFreshAccount,
} from '@/services/backend/api';
import { track } from '@/services/metrics';
import { hasFeature, initAccount, useAccount } from '@/store/account';
import { useBackup } from '@/store/backup';
import { useReminders } from '@/store/reminders';
import { useTrips } from '@/store/trips';
import { useWardrobe, wardrobeData } from '@/store/wardrobe';
import { useWeather } from '@/store/weather';

import { TransferError } from './errors';
import { identify, upload } from './transfer';

/**
 * Automatische Cloud-Sicherung.
 *
 * Ablauf: Stand bauen → Meta der Cloud holen → Schutzregeln (`uploadGuard`) → fehlende Bilder hochladen
 * (2 gleichzeitig) → Stand zuletzt mit If-Match schreiben → nicht mehr gebrauchte Bilder löschen.
 * Läuft 20 s nach der letzten Änderung, beim Zurückkehren in die App und auf Knopfdruck.
 * Ohne Netz: „Wartet auf Internet“ und neuer Versuch nach 1, 5 und 30 Minuten.
 */

const DEBOUNCE_MS = 20_000;
const RETRY_MS = [60_000, 5 * 60_000, 30 * 60_000];
const UPLOAD_CONCURRENCY = 2;

let inflight: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
let started = false;

const patch = (p: Parameters<ReturnType<typeof useBackup.getState>['set']>[0]) => useBackup.getState().set(p);

function schedule(ms: number): void {
  clearTimeout(timer);
  timer = setTimeout(() => void runBackup(), ms);
}

/** Stand bauen (inkl. Dateinamen der Bilder). */
async function snapshotNow(): Promise<{ snapshot: BackupSnapshot; files: { uri: string; name: string }[]; digest: string }> {
  const wardrobe = wardrobeData(useWardrobe.getState());
  const names = new Map<string, string>();
  for (const uri of collectUris(wardrobe)) {
    const id = await identify(uri).catch(() => null);
    if (id) names.set(uri, id.name);
  }
  const r = useReminders.getState();
  const { snapshot, files } = buildSnapshot(
    {
      wardrobe,
      trips: useTrips.getState().trips,
      weatherCity: useWeather.getState().city,
      reminders: { staleDays: r.staleDays, staleNotify: r.staleNotify, dailyNotify: r.dailyNotify, dailyHour: r.dailyHour },
      installId: useBackup.getState().installId,
      savedAt: Date.now(),
    },
    (uri) => names.get(uri) ?? null,
  );
  return { snapshot, files, digest: digestOf(JSON.stringify({ ...snapshot, savedAt: 0 })) };
}

/**
 * Dateien des Stands, der gerade in der Cloud liegt. Ist es unser eigener letzter Stand, kennen wir sie;
 * sonst (anderes Gerät, bewusstes Überschreiben) wird er gelesen. Geht das nicht, bleibt alles liegen.
 */
async function filesOfCurrent(cloudEtag: string | null, remote: string[], needed: string[]): Promise<string[]> {
  const st = useBackup.getState();
  // Nichts übrig, das gelöscht würde: kein Lesen nötig.
  const wanted = new Set(needed);
  if (remote.every((n) => wanted.has(n))) return [];
  if (cloudEtag && cloudEtag === st.lastEtag && st.lastFiles) return st.lastFiles;
  try {
    const checked = checkSnapshot(await fetchBackupState());
    return checked.ok ? referencedFiles(checked.snapshot) : remote;
  } catch {
    return remote;
  }
}

async function uploadAll(files: { uri: string; name: string }[], names: string[]): Promise<{ skipped: string[] }> {
  const byName = new Map(files.map((f) => [f.name, f.uri]));
  const queue = [...names];
  const skipped: string[] = [];
  let done = 0;
  patch({ progress: { done, total: names.length } });
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      try {
        await upload(byName.get(name) ?? '', name);
      } catch (e) {
        // Einzelnes zu großes Bild überspringen, der Rest läuft weiter.
        if (e instanceof TransferError && e.status === 413 && e.type !== 'backup_full') skipped.push(name);
        else {
          queue.length = 0;
          throw e;
        }
      }
      done++;
      patch({ progress: { done, total: names.length } });
    }
  };
  await Promise.all(Array.from({ length: Math.min(UPLOAD_CONCURRENCY, names.length) }, worker));
  return { skipped };
}

async function runOnce(manual: boolean): Promise<void> {
  const st = useBackup.getState();
  if (!isBackendMode() || !st.enabled || st.signedOut || st.restore) return;
  // Abo ausgelaufen: Die Sicherung bleibt in der Cloud liegen (wiederherstellbar), neue Stände brauchen wieder ein Abo.
  if (!hasFeature('backup')) return;
  if (!useWardrobe.getState().hydrated || !useTrips.getState().hydrated) return;

  const { snapshot, files, digest } = await snapshotNow();
  // Nichts geändert seit der letzten Sicherung: kein Netz nötig.
  if (!manual && !st.allowOverwrite && st.lastEtag && digest === st.lastDigest && st.pause === null) {
    if (st.phase !== 'idle') patch({ phase: 'idle' });
    return;
  }

  patch({ phase: 'running', progress: null });
  const info = await fetchBackupInfo();
  const accountId = useAccount.getState().status?.user.id ?? null;
  const meta = metaOf(snapshot);
  const cloud = info.exists ? info.meta : null;
  const guard = st.allowOverwrite
    ? 'ok'
    : uploadGuard(meta, info.exists ? (cloud ?? { garments: 1, own: 1, installId: '' }) : null, {
        installId: st.installId,
        lastEtag: st.lastEtag ?? undefined,
        cloudEtag: info.etag ?? undefined,
        accountChanged: !!st.lastAccountId && !!accountId && accountId !== st.lastAccountId,
      });
  if (guard !== 'ok') {
    patch({
      phase: 'paused',
      progress: null,
      pause: guard === 'shrink' ? { reason: 'shrink', cloud, local: meta.garments } : { reason: guard, cloud },
    });
    return;
  }

  const needed = [...new Set(files.map((f) => f.name))];
  const remote = (await listBackupFiles()).files;
  // Bilder des Stands, der jetzt ersetzt wird, bleiben eine Generation liegen (state.prev.json).
  const replaced = info.exists ? await filesOfCurrent(info.etag, remote, needed) : [];
  const plan = uploadPlan(needed, remote, replaced);
  const { skipped } = await uploadAll(files, plan.upload);

  let written: { etag: string };
  try {
    written = await putBackupState(JSON.stringify(snapshot), meta, { ifMatch: info.etag, force: st.allowOverwrite });
  } catch (e) {
    if (e instanceof BackendError && e.type === 'backup_conflict') {
      patch({
        phase: 'paused',
        progress: null,
        pause: e.reason === 'empty' ? { reason: 'shrink', cloud, local: meta.garments } : { reason: 'foreign', cloud: (await fetchBackupInfo().catch(() => null))?.meta ?? cloud },
      });
      return;
    }
    throw e;
  }
  // Aufräumen: Bilder gelöschter Teile (Fehler egal, nächstes Mal erneut).
  for (const name of plan.orphans) await deleteBackupFile(name).catch(() => undefined);

  failures = 0;
  patch({
    phase: 'idle',
    progress: null,
    pause: null,
    allowOverwrite: false,
    lastBackupAt: snapshot.savedAt,
    lastEtag: written.etag,
    lastDigest: digest,
    lastAccountId: accountId ?? st.lastAccountId,
    lastFiles: needed,
    counts: { garments: meta.garments, own: meta.own, outfits: meta.outfits, files: needed.length - skipped.length },
    skipped: skipped.length,
  });
}

function handleError(e: unknown): void {
  if (useBackup.getState().signedOut) {
    patch({ phase: 'paused', progress: null, pause: { reason: 'signed-out' } });
    return;
  }
  if ((e instanceof TransferError || e instanceof BackendError) && e.type === 'backup_full') {
    patch({ phase: 'paused', progress: null, pause: { reason: 'full' } });
    return;
  }
  // Keine Verbindung oder Server gerade nicht erreichbar: später erneut.
  patch({ phase: 'offline', progress: null });
  schedule(RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]);
  failures++;
}

/** Sicherung jetzt ausführen (einmal gleichzeitig; ein Aufruf währenddessen läuft danach noch einmal). */
export function runBackup(options: { manual?: boolean } = {}): Promise<void> {
  if (inflight) {
    again = true;
    return inflight;
  }
  clearTimeout(timer);
  inflight = (async () => {
    try {
      await runOnce(!!options.manual);
    } catch (e) {
      handleError(e);
    } finally {
      inflight = null;
    }
    if (again) {
      again = false;
      await runBackup();
    }
  })();
  return inflight;
}

/** Beim App-Start: auf Änderungen hören, im Vordergrund prüfen. Ohne Backend passiert nichts. */
export function startBackupSync(): void {
  if (started || !isBackendMode()) return;
  started = true;
  setSignedOutListener(() => patch({ signedOut: true, phase: 'paused', progress: null, pause: { reason: 'signed-out' } }));
  const onChange = () => {
    if (useBackup.getState().enabled) schedule(DEBOUNCE_MS);
  };
  useWardrobe.subscribe((s, prev) => {
    if (wardrobeChanged(s, prev)) onChange();
  });
  useTrips.subscribe((s, prev) => {
    if (s.trips !== prev.trips) onChange();
  });
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void runBackup();
  });
  schedule(3000);
}

function wardrobeChanged(a: ReturnType<typeof useWardrobe.getState>, b: ReturnType<typeof useWardrobe.getState>): boolean {
  return (
    a.garments !== b.garments ||
    a.outfits !== b.outfits ||
    a.wearLog !== b.wearLog ||
    a.profile !== b.profile ||
    a.planned !== b.planned ||
    a.customOccasions !== b.customOccasions ||
    a.prefs !== b.prefs
  );
}

// ---------------------------------------------------------------------------
// Aktionen aus der Oberfläche

/** Einschalten: Wiederherstellungscode erstellen, erste Sicherung starten. */
export async function switchBackupOn(): Promise<{ code: string }> {
  const { code } = await createRecoveryCode();
  patch({ enabled: true, offerDismissed: true, pause: null });
  track('backup_on');
  // Erste Sicherung abwarten (Fortschritt steht im Store); ohne Netz geht es später von selbst weiter.
  await runBackup({ manual: true });
  return { code };
}

export function switchBackupOff(): void {
  clearTimeout(timer);
  patch({ enabled: false, phase: 'idle', progress: null, pause: null });
}

/** Sicherung in der Cloud löschen (das Konto bleibt). */
export async function deleteCloudBackup(): Promise<void> {
  await deleteBackup();
  clearTimeout(timer);
  patch({ enabled: false, phase: 'idle', progress: null, pause: null, lastBackupAt: null, lastEtag: null, lastDigest: null, lastFiles: null, counts: null, skipped: 0 });
}

/** Schutzregel bewusst übergehen: der Schrank auf diesem Handy ersetzt die Sicherung. */
export function overwriteCloud(): Promise<void> {
  patch({ allowOverwrite: true, pause: null });
  return runBackup({ manual: true });
}

/**
 * Umzug vorbereiten: alles sichern (bis 100 %) und einen neuen Code erstellen.
 * Wirft mit verständlicher Meldung, wenn die Sicherung nicht vollständig ist.
 */
export async function prepareMove(): Promise<{ code: string }> {
  if (!useBackup.getState().enabled) patch({ enabled: true, offerDismissed: true });
  await runBackup({ manual: true });
  const st = useBackup.getState();
  if (st.phase === 'offline') throw new Error(t('Keine Verbindung. Für den Umzug muss die Sicherung einmal komplett durchlaufen.'));
  if (st.pause) throw new Error(t('Die Sicherung ist angehalten. Bitte zuerst den Hinweis oben klären.'));
  return createRecoveryCode();
}

/** Nach dem Umzug: auf diesem Handy mit einem neuen, leeren Konto weitermachen (Teile bleiben hier). */
export async function startFreshHere(): Promise<void> {
  await startFreshAccount();
  useBackup.getState().reset();
  useAccount.getState().clear();
  await initAccount(useWardrobe.getState().garments.map((g) => g.id));
}

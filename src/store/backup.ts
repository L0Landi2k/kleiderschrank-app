import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { BackupMeta } from '@/domain/backup';
import { newId } from '@/domain/id';
import { kvStorage } from '@/services/storage/kv';

/**
 * Cloud-Sicherung: Einstellung und letzter Stand (auf dem Gerät gespeichert).
 * Die Abläufe stehen in `src/services/backup` – hier nur der Zustand.
 */

/** Warum die Sicherung gerade nicht automatisch weiterläuft. */
export type BackupPause =
  /** Konto wurde auf ein anderes Handy geholt. */
  | { reason: 'signed-out' }
  /** Hier ist (noch) nichts Eigenes, in der Cloud liegt ein Schrank. */
  | { reason: 'restore-pending'; cloud: BackupMeta | null }
  /** Der Schrank ist deutlich kleiner als die Sicherung. */
  | { reason: 'shrink'; cloud: BackupMeta | null; local: number }
  /** Ein anderes Handy hat inzwischen gesichert. */
  | { reason: 'foreign'; cloud: BackupMeta | null }
  /** Speicher der Abo-Stufe voll. */
  | { reason: 'full' }
  /** Diese App-Version ist zu alt für den Stand in der Cloud. */
  | { reason: 'error'; text: string };

export type BackupPhase = 'idle' | 'running' | 'offline' | 'paused';

export interface RestoreJob {
  /** ETag des Stands, der gerade wiederhergestellt wird. */
  etag: string | null;
  /** Noch fehlende Dateien. */
  pending: string[];
  total: number;
  /** Eigener Schrank auf diesem Gerät wird ersetzt (Nutzerin hat zugestimmt). */
  replace: boolean;
}

interface BackupState {
  /** Sicherung eingeschaltet (Standard: aus). */
  enabled: boolean;
  /** Angebot im Schrank weggeklickt. */
  offerDismissed: boolean;
  /** Kennung dieser Installation (erkennt Schreiben anderer Geräte). */
  installId: string;
  lastBackupAt: number | null;
  /** ETag des zuletzt gesicherten bzw. wiederhergestellten Stands. */
  lastEtag: string | null;
  /** Prüfsumme des zuletzt gesicherten Stands (ohne Zeitstempel). */
  lastDigest: string | null;
  /** Konto, in das zuletzt gesichert wurde. */
  lastAccountId: string | null;
  /** Stand der letzten Sicherung; `own` = eigene Teile ohne Demo (fehlt bei älteren Ständen). */
  counts: { garments: number; own?: number; outfits: number; files: number } | null;
  /** Dateien, auf die der zuletzt gesicherte bzw. wiederhergestellte Stand verweist (Aufräumen eine Generation später). */
  lastFiles: string[] | null;
  /** Zu große Bilder, die übersprungen wurden. */
  skipped: number;
  /** Dieses Gerät ist abgemeldet (Konto umgezogen). */
  signedOut: boolean;
  /** Laufende oder unterbrochene Wiederherstellung. */
  restore: RestoreJob | null;
  /** Einmal erlaubt: die Sicherung trotz Schutzregel überschreiben. */
  allowOverwrite: boolean;

  // Laufzeit (nicht gespeichert)
  phase: BackupPhase;
  progress: { done: number; total: number } | null;
  pause: BackupPause | null;
  hydrated: boolean;

  set: (patch: Partial<Omit<BackupState, 'set' | 'reset'>>) => void;
  /** Alles zurück auf Anfang (Konto gelöscht, neu begonnen). Die Installations-Kennung bleibt. */
  reset: () => void;
}

const INITIAL = {
  enabled: false,
  offerDismissed: false,
  lastBackupAt: null,
  lastEtag: null,
  lastDigest: null,
  lastAccountId: null,
  counts: null,
  lastFiles: null as string[] | null,
  skipped: 0,
  signedOut: false,
  restore: null,
  allowOverwrite: false,
  phase: 'idle' as BackupPhase,
  progress: null,
  pause: null,
};

export const useBackup = create<BackupState>()(
  persist(
    (set) => ({
      ...INITIAL,
      installId: newId('i_'),
      hydrated: false,
      set: (patch) => set(patch),
      reset: () => set({ ...INITIAL }),
    }),
    {
      name: 'backup-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({
        enabled: s.enabled,
        offerDismissed: s.offerDismissed,
        installId: s.installId,
        lastBackupAt: s.lastBackupAt,
        lastEtag: s.lastEtag,
        lastDigest: s.lastDigest,
        lastAccountId: s.lastAccountId,
        counts: s.counts,
        lastFiles: s.lastFiles,
        skipped: s.skipped,
        signedOut: s.signedOut,
        restore: s.restore,
      }),
      onRehydrateStorage: () => () => {
        useBackup.setState({ hydrated: true });
      },
    },
  ),
);

/** Läuft gerade eine (unterbrochene) Wiederherstellung? Dann darf der Schrank nicht mit dem Server abgeglichen werden. */
export function isRestoring(): boolean {
  return !!useBackup.getState().restore;
}

/** Wartet, bis der gespeicherte Stand geladen ist (Web lädt asynchron aus IndexedDB). */
export function backupHydrated(): Promise<void> {
  if (useBackup.getState().hydrated) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useBackup.subscribe((s) => {
      if (s.hydrated) {
        unsubscribe();
        resolve();
      }
    });
  });
}

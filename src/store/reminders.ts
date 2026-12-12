import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { DEFAULT_STALE_DAYS } from '@/domain/rotation';
import { kvStorage } from '@/services/storage/kv';

/** Einstellungen für Ladenhüter-Timer und Erinnerungen (auf dem Gerät gespeichert). */
interface RemindersState {
  /** Ab so vielen Tagen ohne Tragen gilt ein Teil als Ladenhüter. */
  staleDays: number;
  /** Benachrichtigung, wenn Teile lange ungetragen sind. */
  staleNotify: boolean;
  /** Tägliche Erinnerung an den Outfit-Vorschlag. */
  dailyNotify: boolean;
  /** Uhrzeit der täglichen Erinnerung (Stunde, 0–23). */
  dailyHour: number;
  /** Abends daran erinnern, das Outfit für morgen festzulegen (nur, wenn noch nichts geplant ist). */
  eveningNotify: boolean;
  /** Uhrzeit der Abend-Erinnerung (Stunde, 0–23). */
  eveningHour: number;
  /** Die Frage nach Benachrichtigungen wurde schon einmal gezeigt. */
  asked: boolean;
  /** Wann welches Teil zuletzt gemeldet wurde (YYYY-MM-DD), damit die Meldungen reihum gehen. */
  notified: Record<string, string>;
  /** Aktuell geplante Ladenhüter-Meldung. */
  pending: { garmentId: string; at: number } | null;
  set: (patch: Partial<Pick<RemindersState, 'staleDays' | 'staleNotify' | 'dailyNotify' | 'dailyHour' | 'eveningNotify' | 'eveningHour' | 'asked' | 'notified' | 'pending'>>) => void;
}

export const useReminders = create<RemindersState>()(
  persist(
    (set) => ({
      staleDays: DEFAULT_STALE_DAYS,
      staleNotify: false,
      dailyNotify: false,
      dailyHour: 7,
      eveningNotify: false,
      eveningHour: 20,
      asked: false,
      notified: {},
      pending: null,
      set: (patch) => set(patch),
    }),
    { name: 'reminders-v1', version: 1, storage: createJSONStorage(() => kvStorage) },
  ),
);

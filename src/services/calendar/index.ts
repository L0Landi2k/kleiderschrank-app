import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { CalendarEventLite } from '@/domain/calendarOccasion';

/**
 * Kalender lesen (nur lesen, nur auf dem Gerät) für Anlass-Vorschläge. expo-calendar steckt erst in
 * der APK ab Version 0.2.0; in Expo Go fehlt die neue Kalender-Schnittstelle. Dort und in älteren
 * Apps meldet `calendarAvailable()` false und nichts wird angezeigt. Paket nie oben importieren.
 */

type CalendarLib = typeof import('expo-calendar');

export type CalendarPermission = 'granted' | 'denied' | 'undetermined';

let cached: CalendarLib | null | undefined;
function lib(): CalendarLib | null {
  if (cached !== undefined) return cached;
  try {
    cached =
      !isRunningInExpoGo() && requireOptionalNativeModule('CalendarNext')
        ? // eslint-disable-next-line @typescript-eslint/no-require-imports
          (require('expo-calendar') as CalendarLib)
        : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function calendarAvailable(): boolean {
  return lib() != null;
}

export async function calendarPermission(): Promise<CalendarPermission> {
  const cal = lib();
  if (!cal) return 'denied';
  try {
    const res = await cal.getCalendarPermissions();
    return res.granted ? 'granted' : res.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'denied';
  }
}

/** Fragt nach dem Lesezugriff (Systemdialog). Liefert true bei Erlaubnis. */
export async function requestCalendar(): Promise<boolean> {
  const cal = lib();
  if (!cal) return false;
  try {
    return (await cal.requestCalendarPermissions()).granted;
  } catch {
    return false;
  }
}

const BIRTHDAY_CALENDAR = /geburtstag|birthday|contacts|kontakte|addressbook#contacts/i;

function toDate(v: string | Date, allDay: boolean): Date {
  const d = v instanceof Date ? v : new Date(v);
  // Android speichert ganztägige Termine in UTC (Mitternacht UTC): als Ortsdatum lesen.
  if (allDay && Platform.OS === 'android') return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return d;
}

/** Termine aller sichtbaren Kalender zwischen `start` und `end` (ohne Geburtstags-Kalender). */
export async function eventsBetween(start: Date, end: Date): Promise<CalendarEventLite[]> {
  const cal = lib();
  if (!cal) return [];
  const calendars = (await cal.getCalendars()).filter((c) => c.isVisible !== false);
  const birthdays = new Set(
    calendars.filter((c) => c.type === 'birthdays' || BIRTHDAY_CALENDAR.test(`${c.title ?? ''} ${c.name ?? ''} ${c.id}`)).map((c) => c.id),
  );
  const ids = calendars.filter((c) => !birthdays.has(c.id)).map((c) => c.id);
  if (!ids.length) return [];
  const events = await cal.listEvents(ids, start, end);
  return events.map((e) => ({
    title: e.title ?? '',
    start: toDate(e.startDate, e.allDay),
    end: toDate(e.endDate, e.allDay),
    allDay: !!e.allDay,
    calendarKind: 'other',
    declined: e.status === 'canceled',
  }));
}

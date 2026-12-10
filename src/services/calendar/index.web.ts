import type { CalendarEventLite } from '@/domain/calendarOccasion';

/** Web: kein Kalenderzugriff – Anlass-Vorschläge aus dem Kalender gibt es nur in der App. */

export type CalendarPermission = 'granted' | 'denied' | 'undetermined';

export function calendarAvailable(): boolean {
  return false;
}

export async function calendarPermission(): Promise<CalendarPermission> {
  return 'denied';
}

export async function requestCalendar(): Promise<boolean> {
  return false;
}

export async function eventsBetween(_start: Date, _end: Date): Promise<CalendarEventLite[]> {
  return [];
}

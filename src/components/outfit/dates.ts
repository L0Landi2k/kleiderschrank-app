import type { Occasion } from '@/domain/types';

/** Deutsche Datumsangaben ohne Abhängigkeit von Intl (Hermes/Android-sicher). */
export const MONTHS_DE = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

/** Wochentage, Montag zuerst (Kalenderkopf). */
export const WEEKDAYS_SHORT_MON = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/** Index wie Date.getDay() (Sonntag = 0). */
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** „Freitag, 27. November“ */
export function formatLongDate(date: Date): string {
  return `${WEEKDAYS_LONG[date.getDay()]}, ${date.getDate()}. ${MONTHS_DE[date.getMonth()]}`;
}

/** Ganze Tage zwischen zwei ISO-Daten (to − from). */
export function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
}

/** Werktags Business Casual, am Wochenende Casual. */
export function defaultOccasion(date: Date = new Date()): Occasion {
  const d = date.getDay();
  return d === 0 || d === 6 ? 'casual' : 'business_casual';
}

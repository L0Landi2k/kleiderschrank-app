import type { Occasion } from '@/domain/types';
import { t } from '@/i18n';

/** Deutsche Datumsangaben ohne Abhängigkeit von Intl (Hermes/Android-sicher). */
export const MONTHS_DE = [
  t('Januar'),
  t('Februar'),
  t('März'),
  t('April'),
  t('Mai'),
  t('Juni'),
  t('Juli'),
  t('August'),
  t('September'),
  t('Oktober'),
  t('November'),
  t('Dezember'),
];

/** Wochentage, Montag zuerst (Kalenderkopf). */
export const WEEKDAYS_SHORT_MON = [t('Mo'), t('Di'), t('Mi'), t('Do'), t('Fr'), t('Sa'), t('So')];

/** Index wie Date.getDay() (Sonntag = 0). */
const WEEKDAYS_LONG = [t('Sonntag'), t('Montag'), t('Dienstag'), t('Mittwoch'), t('Donnerstag'), t('Freitag'), t('Samstag')];

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** „Freitag, 27. November“ */
export function formatLongDate(date: Date): string {
  return t('{weekday}, {day}. {month}', {
    weekday: WEEKDAYS_LONG[date.getDay()],
    day: date.getDate(),
    month: MONTHS_DE[date.getMonth()],
  });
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

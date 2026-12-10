import { MONTHS_DE, daysBetweenIso, parseIsoDate } from '@/components/outfit/dates';
import { t, tp } from '@/i18n';

/** Deutsche Datumsangaben rund um Reisen (ohne Intl, Hermes-sicher). */

const WEEKDAY_SHORT = [t('So'), t('Mo'), t('Di'), t('Mi'), t('Do'), t('Fr'), t('Sa')];
const MONTH_SHORT = [t('Jan.'), t('Feb.'), t('März'), t('Apr.'), t('Mai'), t('Juni'), t('Juli'), t('Aug.'), t('Sept.'), t('Okt.'), t('Nov.'), t('Dez.')];

/** „Mo“ */
export function weekdayShort(iso: string): string {
  return WEEKDAY_SHORT[parseIsoDate(iso).getDay()];
}

/** „Mo, 14. Dez.“ */
export function shortDate(iso: string): string {
  const d = parseIsoDate(iso);
  return t('{weekday}, {day}. {month}', { weekday: WEEKDAY_SHORT[d.getDay()], day: d.getDate(), month: MONTH_SHORT[d.getMonth()] });
}

/** „12. März“ */
export function dayMonth(iso: string): string {
  const d = parseIsoDate(iso);
  return t('{day}. {month}', { day: d.getDate(), month: MONTHS_DE[d.getMonth()] });
}

/** „14.–18. Dezember“, „30. Dez. – 2. Jan.“, „14. Dezember“ */
export function formatRange(start: string, end: string): string {
  const a = parseIsoDate(start);
  const b = parseIsoDate(end);
  if (start === end) return t('{day}. {month}', { day: a.getDate(), month: MONTHS_DE[a.getMonth()] });
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) return t('{startDay}.–{endDay}. {month}', { startDay: a.getDate(), endDay: b.getDate(), month: MONTHS_DE[b.getMonth()] });
  return t('{startDay}. {startMonth} – {endDay}. {endMonth}', { startDay: a.getDate(), startMonth: MONTH_SHORT[a.getMonth()], endDay: b.getDate(), endMonth: MONTH_SHORT[b.getMonth()] });
}

/** „Ende März“, „Anfang Mai“, „Mitte Juli“ */
export function partOfMonth(iso: string): string {
  const d = parseIsoDate(iso);
  const month = MONTHS_DE[d.getMonth()];
  return d.getDate() <= 10 ? t('Anfang {month}', { month }) : d.getDate() <= 20 ? t('Mitte {month}', { month }) : t('Ende {month}', { month });
}

/** „Heute“, „Morgen“, „In 5 Tagen“, „Läuft“, „Vorbei“ */
export function countdown(start: string, end: string, today: string): string {
  if (end < today) return t('Vorbei');
  if (start <= today) return t('Unterwegs');
  const n = daysBetweenIso(today, start);
  return n === 1 ? t('Morgen') : tp(n, 'In {count} Tag', 'In {count} Tagen');
}

/** „1 Tag“, „5 Tage“ */
export function daysLabel(n: number): string {
  return tp(n, '{count} Tag', '{count} Tage');
}

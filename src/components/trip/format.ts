import { MONTHS_DE, daysBetweenIso, parseIsoDate } from '@/components/outfit/dates';

/** Deutsche Datumsangaben rund um Reisen (ohne Intl, Hermes-sicher). */

const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTH_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

/** „Mo“ */
export function weekdayShort(iso: string): string {
  return WEEKDAY_SHORT[parseIsoDate(iso).getDay()];
}

/** „Mo, 14. Dez.“ */
export function shortDate(iso: string): string {
  const d = parseIsoDate(iso);
  return `${WEEKDAY_SHORT[d.getDay()]}, ${d.getDate()}. ${MONTH_SHORT[d.getMonth()]}`;
}

/** „12. März“ */
export function dayMonth(iso: string): string {
  const d = parseIsoDate(iso);
  return `${d.getDate()}. ${MONTHS_DE[d.getMonth()]}`;
}

/** „14.–18. Dezember“, „30. Dez. – 2. Jan.“, „14. Dezember“ */
export function formatRange(start: string, end: string): string {
  const a = parseIsoDate(start);
  const b = parseIsoDate(end);
  if (start === end) return `${a.getDate()}. ${MONTHS_DE[a.getMonth()]}`;
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) return `${a.getDate()}.–${b.getDate()}. ${MONTHS_DE[b.getMonth()]}`;
  return `${a.getDate()}. ${MONTH_SHORT[a.getMonth()]} – ${b.getDate()}. ${MONTH_SHORT[b.getMonth()]}`;
}

/** „Ende März“, „Anfang Mai“, „Mitte Juli“ */
export function partOfMonth(iso: string): string {
  const d = parseIsoDate(iso);
  const part = d.getDate() <= 10 ? 'Anfang' : d.getDate() <= 20 ? 'Mitte' : 'Ende';
  return `${part} ${MONTHS_DE[d.getMonth()]}`;
}

/** „Heute“, „Morgen“, „In 5 Tagen“, „Läuft“, „Vorbei“ */
export function countdown(start: string, end: string, today: string): string {
  if (end < today) return 'Vorbei';
  if (start <= today) return 'Unterwegs';
  const n = daysBetweenIso(today, start);
  return n === 1 ? 'Morgen' : `In ${n} Tagen`;
}

/** „1 Tag“, „5 Tage“ */
export function daysLabel(n: number): string {
  return n === 1 ? '1 Tag' : `${n} Tage`;
}

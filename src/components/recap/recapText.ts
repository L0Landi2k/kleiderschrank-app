import { MONTHS_DE } from '@/components/outfit/dates';
import { shiftMonth, type MonthRecap } from '@/domain/monthRecap';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';

/** Texte des Monatsrückblicks (rein, ohne React) – Titel, Ausblick und Text zum Teilen. */

export function monthName(month: string): string {
  return MONTHS_DE[Number(month.slice(5, 7)) - 1] ?? '';
}

/** „November“, in einem anderen Jahr als heute „November 2025“. */
export function monthLabel(month: string, today: string): string {
  return month.slice(0, 4) === today.slice(0, 4) ? monthName(month) : `${monthName(month)} ${month.slice(0, 4)}`;
}

/** Überschrift: „Dein November im Schrank“, laufender Monat „Bisher im Dezember“. */
export function recapTitle(recap: Pick<MonthRecap, 'month' | 'running'>, today: string): string {
  return recap.running
    ? t('Bisher im {month}', { month: monthName(recap.month) })
    : t('Dein {month} im Schrank', { month: monthLabel(recap.month, today) });
}

/** Ausblick für dünne Monate: Ermutigung statt Bilanz. */
export function thinLine(recap: Pick<MonthRecap, 'month' | 'running'>, today: string): string {
  if (recap.running) return t('Ein Anfang. Bis zum Monatsende wird daraus ein Bild von deinem Stil.');
  const next = shiftMonth(recap.month, 1);
  // Gerade beendeter Monat: Blick auf den laufenden. Ältere Monate: kein Ausblick auf Vergangenes.
  if (next === today.slice(0, 7)) return t('Ein Anfang. Im {month} wird daraus ein Bild von deinem Stil.', { month: monthName(next) });
  return t('Ein erster Ausschnitt. Je mehr Tage du einträgst, desto klarer zeigt sich dein Stil.');
}

/**
 * Kurzer Text zum Teilen – ohne Preise, Schrankwert und Link, nur was man gern herzeigt.
 * „Mein November im Schrank: 18 Outfits, 31 verschiedene Teile, Lieblingsfarbe Navy, 9 Tage in Folge.
 * Meistgetragen: Wollmantel Camel.“
 */
export function recapShareText(recap: MonthRecap, garmentsById: ReadonlyMap<string, Pick<Garment, 'name'>>, today = recap.month): string {
  const head = recap.running
    ? t('Mein {month} bisher', { month: monthName(recap.month) })
    : t('Mein {month} im Schrank', { month: monthLabel(recap.month, today) });
  const parts = [
    tp(recap.outfits, '{count} Outfit', '{count} Outfits'),
    tp(recap.piecesWorn, '{count} Teil', '{count} verschiedene Teile'),
  ];
  if (recap.tier === 'full' && recap.topColor) parts.push(t('Lieblingsfarbe {color}', { color: recap.topColor.label }));
  if (recap.tier === 'full' && recap.longestRun >= 2) parts.push(tp(recap.longestRun, '{count} Tag in Folge', '{count} Tage in Folge'));
  const top = recap.topPieces[0] && garmentsById.get(recap.topPieces[0].id)?.name;
  return `${head}: ${parts.join(', ')}.${top ? ` ${t('Meistgetragen: {top}.', { top })}` : ''}`;
}

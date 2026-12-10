import { isoDate } from '@/domain/catalog';
import { addDays, idleText, staleGarments, type StaleItem } from '@/domain/rotation';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';

/** Reine Planung der Ladenhüter-Benachrichtigung (ohne Geräte-API, daher testbar). */

export interface StalePlan {
  garmentId: string;
  /** Zeitpunkt der Zustellung. */
  at: Date;
  title: string;
  body: string;
}

/** Nächster Sonntag um 11 Uhr, frühestens `minHours` nach `now`. */
export function nextSundayMorning(now: Date, minHours = 12): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11, 0, 0, 0);
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  while (d.getTime() - now.getTime() < minHours * 3_600_000) d.setDate(d.getDate() + 7);
  return d;
}

function describe(item: StaleItem<Pick<Garment, 'name'>>): string {
  return item.neverWorn
    ? t('„{name}“ liegt {idle} im Schrank und wurde noch nie getragen. Outfit damit oder aussortieren?', { name: item.garment.name, idle: idleText(item.idle) })
    : t('„{name}“ hast du {idle} nicht getragen. Outfit damit oder aussortieren?', { name: item.garment.name, idle: idleText(item.idle) });
}

/**
 * Wählt Teil und Zeitpunkt der nächsten Ladenhüter-Benachrichtigung: höchstens eine pro Woche
 * (Sonntagvormittag), reihum durch die Ladenhüter, damit nicht immer dasselbe Teil gemeldet wird.
 * Gibt es heute noch keinen Ladenhüter, wird für den Sonntag geplant, an dem der erste entsteht.
 */
export function planStaleNotification(
  garments: readonly Garment[],
  opts: { now: Date; staleDays: number; notified: Readonly<Record<string, string>>; lastSuggested?: Readonly<Record<string, string>> },
): StalePlan | null {
  const today = isoDate(opts.now);
  let at = nextSundayMorning(opts.now);
  let list = staleGarments(garments, { today: isoDate(at), staleDays: opts.staleDays, lastSuggested: opts.lastSuggested });
  // Bis zu acht Wochen vorausschauen, falls erst später etwas zum Ladenhüter wird.
  for (let week = 1; !list.length && week <= 8; week++) {
    at = new Date(at.getTime());
    at.setDate(at.getDate() + 7);
    list = staleGarments(garments, { today: isoDate(at), staleDays: opts.staleDays, lastSuggested: opts.lastSuggested });
  }
  if (!list.length) return null;
  // Noch nie gemeldete zuerst, dann die am längsten nicht gemeldeten; frisch Gemeldetes pausiert vier Wochen.
  const pause = addDays(today, -28);
  const pool = list.filter((s) => !opts.notified[s.garment.id] || opts.notified[s.garment.id] < pause);
  if (!pool.length) return null;
  const pick = [...pool].sort((a, b) => (opts.notified[a.garment.id] ?? '').localeCompare(opts.notified[b.garment.id] ?? '') || b.idle - a.idle)[0];
  const more = list.length - 1;
  return {
    garmentId: pick.garment.id,
    at,
    title: more > 0 ? tp(list.length, 'Lange nicht getragen ({count} Teil)', 'Lange nicht getragen ({count} Teile)') : t('Lange nicht getragen'),
    body: describe(pick),
  };
}

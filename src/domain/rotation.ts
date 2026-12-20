import { isoDate, seasonOf } from './catalog';
import type { Garment, Season } from './types';
import { t, tp } from '../i18n';

/**
 * Rotation im Schrank: Welche Teile hängen schon lange ungetragen („Ladenhüter“), welche kamen
 * lange in keinem Vorschlag vor, und was ist aussortiert. Reine Funktionen ohne Speicherzugriff.
 */

export const STALE_DAY_OPTIONS = [60, 90, 180] as const;
export const DEFAULT_STALE_DAYS = 90;
/** „Behalten“ in der Ladenhüter-Liste: so lange wird nicht erneut erinnert. */
export const KEEP_DAYS = 60;

const DAY_MS = 86_400_000;

function parse(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((parse(toIso) - parse(fromIso)) / DAY_MS);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(parse(iso) + days * DAY_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** Teile, die im Schrank sind (nicht aussortiert). */
export function activeGarments<T extends Pick<Garment, 'archivedAt'>>(garments: readonly T[]): T[] {
  return garments.filter((g) => !g.archivedAt);
}

/** Aussortiert und noch nicht verkauft (Angebot für einen späteren Marktplatz; meldet die App anonym als Zahl). */
export function forSaleCount(garments: readonly Pick<Garment, 'archivedAt' | 'soldPrice'>[]): number {
  return garments.filter((g) => !!g.archivedAt && g.soldPrice == null).length;
}

export function archivedGarments<T extends Pick<Garment, 'archivedAt'>>(garments: readonly T[]): T[] {
  return garments.filter((g) => !!g.archivedAt).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
}

/** Tage seit dem letzten Tragen; bei nie getragenen Teilen seit dem Hinzufügen. */
export function idleDays(g: Pick<Garment, 'lastWornAt' | 'createdAt'>, today: string): number {
  const from = g.lastWornAt ?? isoDate(new Date(g.createdAt));
  return Math.max(0, daysBetween(from, today));
}

/** „seit 4 Monaten“, „seit 3 Wochen“, „seit 12 Tagen“. */
export function idleText(days: number): string {
  if (days >= 365) {
    const y = Math.floor(days / 365);
    return tp(y, 'seit über einem Jahr', 'seit über {count} Jahren');
  }
  if (days >= 60) return tp(Math.floor(days / 30), 'seit einem Monat', 'seit {count} Monaten');
  if (days >= 21) return tp(Math.floor(days / 7), 'seit einer Woche', 'seit {count} Wochen');
  if (days === 1) return t('seit gestern');
  if (days === 0) return t('heute');
  return tp(days, 'seit einem Tag', 'seit {count} Tagen');
}

export interface StaleItem<T> {
  garment: T;
  /** Tage ohne Tragen. */
  idle: number;
  neverWorn: boolean;
  /** Tage seit dem letzten Vorschlag; undefined = noch nie vorgeschlagen. */
  notSuggested?: number;
}

export interface StaleOptions {
  today?: string;
  /** Ab so vielen Tagen ohne Tragen gilt ein Teil als Ladenhüter. */
  staleDays?: number;
  season?: Season;
  /** Letzter Vorschlagstag je Teil. */
  lastSuggested?: Readonly<Record<string, string>>;
}

type StaleFields = Pick<Garment, 'id' | 'lastWornAt' | 'createdAt' | 'archivedAt' | 'keepUntil' | 'seasons'>;

/**
 * Ladenhüter: seit `staleDays` nicht getragen, gerade in Saison (ein Wintermantel ist im Juli
 * kein Ladenhüter), nicht aussortiert und nicht per „Behalten“ zurückgestellt. Längste Pause zuerst.
 */
export function staleGarments<T extends StaleFields>(garments: readonly T[], opts: StaleOptions = {}): StaleItem<T>[] {
  const today = opts.today ?? isoDate();
  const limit = opts.staleDays ?? DEFAULT_STALE_DAYS;
  const [y, m, d] = today.split('-').map(Number);
  const season = opts.season ?? seasonOf(new Date(y, m - 1, d));
  const out: StaleItem<T>[] = [];
  for (const g of garments) {
    if (g.archivedAt) continue;
    if (g.keepUntil && g.keepUntil > today) continue;
    if (g.seasons.length && !g.seasons.includes(season)) continue;
    const idle = idleDays(g, today);
    if (idle < limit) continue;
    const shown = opts.lastSuggested?.[g.id];
    out.push({ garment: g, idle, neverWorn: !g.lastWornAt, notSuggested: shown ? Math.max(0, daysBetween(shown, today)) : undefined });
  }
  return out.sort((a, b) => b.idle - a.idle);
}

/**
 * Tag, an dem das nächste Teil zum Ladenhüter wird (für die geplante Benachrichtigung),
 * oder undefined, wenn in den nächsten `horizon` Tagen keines dazukommt.
 */
export function nextStaleDate<T extends StaleFields>(garments: readonly T[], opts: StaleOptions & { horizon?: number } = {}): string | undefined {
  const today = opts.today ?? isoDate();
  const limit = opts.staleDays ?? DEFAULT_STALE_DAYS;
  let best: number | undefined;
  for (const g of garments) {
    if (g.archivedAt) continue;
    const left = Math.max(limit - idleDays(g, today), g.keepUntil && g.keepUntil > today ? daysBetween(today, g.keepUntil) : 0);
    if (left <= 0 || left > (opts.horizon ?? 60)) continue;
    if (best == null || left < best) best = left;
  }
  return best == null ? undefined : addDays(today, best);
}

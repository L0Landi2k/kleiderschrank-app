import { seasonOf } from './catalog';
import type { Garment, Season } from './types';
import { t } from '../i18n';

/**
 * Saisonwechsel: einmal je Jahreszeit eine kleine Nachfrage im Schrank, ob Teile der vergangenen
 * Jahreszeit eingelagert werden sollen (und eingelagerte, die wieder passen, zurückkommen).
 *
 * Eingelagert (`storedAt`) heißt: nicht im Schrank-Raster (Schalter zeigt sie), nicht in Heute, Woche und
 * Studio. Koffer packen sieht sie weiter – für die Reise in die Sonne braucht man die Sommersachen.
 */

/** Unter so vielen Teilen lohnt das Einlagern nicht. */
export const SEASON_SWAP_MIN = 4;
/** Die Nachfrage erscheint nur in den ersten Wochen einer Jahreszeit. */
export const SEASON_SWAP_DAYS = 42;

type SwapFields = Pick<Garment, 'id' | 'seasons' | 'archivedAt' | 'storedAt'>;

export interface SeasonSwapOffer {
  /** Kennung der Jahreszeit, z. B. „2026-winter“ (Winter zählt zum Jahr, in dem er beginnt). */
  key: string;
  season: Season;
  /** Teile, die eingelagert werden können (passen nicht in diese Jahreszeit). */
  storeIds: string[];
  /** Eingelagerte Teile, die wieder passen. */
  returnIds: string[];
}

/** Erster Tag der Jahreszeit, in der `date` liegt, und deren Kennung. */
export function seasonStart(date: Date): { key: string; season: Season; start: Date } {
  const season = seasonOf(date);
  const m = date.getMonth();
  const startMonth = season === 'spring' ? 2 : season === 'summer' ? 5 : season === 'autumn' ? 8 : 11;
  const year = season === 'winter' && m < 2 ? date.getFullYear() - 1 : date.getFullYear();
  return { key: `${year}-${season}`, season, start: new Date(year, startMonth, 1) };
}

const PREVIOUS: Record<Season, Season> = { spring: 'winter', summer: 'spring', autumn: 'summer', winter: 'autumn' };

/** Passt das Teil in diese Jahreszeit? Ohne Angabe gilt: ganzjährig. */
export function fitsSeason(g: Pick<Garment, 'seasons'>, season: Season): boolean {
  return !g.seasons.length || g.seasons.includes(season);
}

/**
 * Nachfrage für heute oder `null`. `answered` = Kennung der zuletzt beantworteten Jahreszeit.
 * Zuerst das Zurückholen (Teile, die man jetzt braucht), dann das Einlagern.
 */
export function seasonSwapOffer(garments: readonly SwapFields[], now: Date, answered: string | undefined): SeasonSwapOffer | null {
  const { key, season, start } = seasonStart(now);
  if (answered === key) return null;
  if ((now.getTime() - start.getTime()) / 86_400_000 > SEASON_SWAP_DAYS) return null;
  const active = garments.filter((g) => !g.archivedAt);
  const returnIds = active.filter((g) => g.storedAt && fitsSeason(g, season)).map((g) => g.id);
  // Nur, was weder zur neuen noch zur gerade vergangenen Jahreszeit passt: Übergangsteile bleiben
  // in den ersten Wochen (milder Dezember, kühler März) im Schrank.
  const candidates = active.filter((g) => !g.storedAt && !fitsSeason(g, season) && !fitsSeason(g, PREVIOUS[season])).map((g) => g.id);
  const storeIds = candidates.length >= SEASON_SWAP_MIN ? candidates : [];
  if (!returnIds.length && !storeIds.length) return null;
  return { key, season, storeIds, returnIds };
}

/** Für Heute, Woche und Studio: eingelagerte Teile weglassen. */
export function wearableNow<T extends Pick<Garment, 'storedAt'>>(garments: readonly T[]): T[] {
  return garments.filter((g) => !g.storedAt);
}

export function seasonWelcome(season: Season): string {
  switch (season) {
    case 'spring':
      return t('Der Frühling ist da.');
    case 'summer':
      return t('Der Sommer ist da.');
    case 'autumn':
      return t('Der Herbst ist da.');
    default:
      return t('Der Winter ist da.');
  }
}

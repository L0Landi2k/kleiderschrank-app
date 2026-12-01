import { wearStreak } from './habit';
import { wardrobeValue, type WardrobeValue } from './resale';
import { activeGarments } from './rotation';
import type { Garment, Outfit, StylePrefs, WearEntry } from './types';

/**
 * „Das hast du dir aufgebaut“: Bilanz des Schranks für Profil und Abo-Seite.
 * Reine Rechnung aus Bestand, Trage-Log, gespeicherten Outfits und Stilprofil –
 * Wert und Serie kommen aus `resale.ts` bzw. `habit.ts`, hier wird nur zusammengefasst.
 */
export interface WardrobeSummary {
  /** Teile im Schrank (ohne Aussortiertes). */
  items: number;
  /** Geschätzter Wiederverkaufswert der Teile im Schrank. */
  value: WardrobeValue;
  /** Getragene Outfits (Einträge im Tagebuch). */
  outfitsWorn: number;
  /** Aktuelle Trage-Serie in Tagen. */
  streak: number;
  /** Tage mit Tagebuch-Eintrag insgesamt. */
  daysLogged: number;
  savedOutfits: number;
  /** Bewertete Outfit-Vorschläge. */
  ratings: number;
  /** Zeitpunkt des ältesten Teils (auch aussortiert), wenn vorhanden. */
  since?: number;
}

type SummaryGarment = Parameters<typeof wardrobeValue>[0][number] & Pick<Garment, 'archivedAt' | 'createdAt'>;

export function wardrobeSummary(
  garments: readonly SummaryGarment[],
  wearLog: readonly Pick<WearEntry, 'date'>[],
  outfits: readonly Pick<Outfit, 'id'>[],
  prefs: Pick<StylePrefs, 'feedbackCount'>,
  today: string,
): WardrobeSummary {
  const active = activeGarments(garments);
  const streak = wearStreak(wearLog, today);
  const since = garments.length ? Math.min(...garments.map((g) => g.createdAt)) : undefined;
  return {
    items: active.length,
    value: wardrobeValue(active),
    outfitsWorn: wearLog.length,
    streak: streak.current,
    daysLogged: streak.daysLogged,
    savedOutfits: outfits.length,
    ratings: prefs.feedbackCount,
    since,
  };
}

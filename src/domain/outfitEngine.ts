import type { ColorName, Garment, Occasion, OutfitFeedback, OutfitSuggestion, Season, StylePrefs } from './types';

/**
 * Outfit-Engine: reine Funktionen ohne UI- oder Speicherzugriff.
 * PLATZHALTER – wird durch die vollständige Implementierung ersetzt.
 */

export interface SuggestOptions {
  occasion: Occasion;
  /** Anzahl gewünschter Vorschläge (Standard 6). */
  count?: number;
  /** Jahreszeit; Standard: aktuelle. */
  season?: Season;
  /** Heutiges Datum (YYYY-MM-DD) für die „kürzlich getragen“-Logik. */
  today?: string;
  /** Vorschlags-Schlüssel, die nicht erneut erscheinen sollen. */
  excludeKeys?: string[];
  /** Teil, das in jedem Vorschlag enthalten sein muss. */
  anchorGarmentId?: string;
  /** Startwert für reproduzierbare Variation. */
  seed?: number;
}

export interface OutfitScore {
  score: number;
  reasons: string[];
  title: string;
}

export function outfitKey(garmentIds: string[]): string {
  return [...garmentIds].sort().join('+');
}

export function colorPairScore(_a: ColorName, _b: ColorName): number {
  return 0;
}

export function scoreOutfit(_items: Garment[], _occasion: Occasion, _prefs: StylePrefs, _today?: string): OutfitScore {
  return { score: 50, reasons: [], title: 'Outfit' };
}

export function suggestOutfits(_garments: Garment[], _prefs: StylePrefs, _opts: SuggestOptions): OutfitSuggestion[] {
  return [];
}

export function applyFeedback(prefs: StylePrefs, _feedback: OutfitFeedback, _garments: Garment[]): StylePrefs {
  return prefs;
}

/** Liefert einen deutschen Hinweis, falls für Vorschläge Teile fehlen, sonst null. */
export function missingForOutfits(_garments: Garment[]): string | null {
  return null;
}

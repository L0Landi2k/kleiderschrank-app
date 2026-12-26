import type { Wish } from './friends';
import { hexToHsl } from './color';
import { colorPairScore } from './outfitEngine';
import type { Garment } from './types';

/**
 * „Lieber anders: Schuhe, heller“ → passende eigene Teile. Reine Rechnung ohne KI: gleiche Kategorie, erfüllt den
 * Wunsch, sortiert danach, wie gut Farbe, Förmlichkeit und Jahreszeit zum Rest des Outfits passen.
 */

type Piece = Pick<Garment, 'id' | 'category' | 'colors' | 'formality' | 'seasons'>;

/** Helligkeit 0–1 der Hauptfarbe. */
const lightness = (g: Piece): number => (g.colors[0] ? hexToHsl(g.colors[0].hex).l : 0.5);

function meets(candidate: Piece, old: Piece, wish: Wish | undefined): boolean {
  switch (wish) {
    case 'lighter':
      return lightness(candidate) >= lightness(old) + 0.12;
    case 'color':
      return candidate.colors[0]?.name !== old.colors[0]?.name;
    case 'casual':
      return candidate.formality < old.formality;
    case 'dressier':
      return candidate.formality > old.formality;
    default:
      return true;
  }
}

export function swapCandidates<T extends Piece>(outfit: readonly T[], old: T, wish: Wish | undefined, pool: readonly T[], max = 6): T[] {
  const rest = outfit.filter((g) => g.id !== old.id);
  const mean = rest.length ? rest.reduce((n, g) => n + g.formality, 0) / rest.length : old.formality;
  const fit = (g: T): number => {
    const colors = rest.flatMap((r) => (r.colors[0] && g.colors[0] ? [colorPairScore(g.colors[0].name, r.colors[0].name)] : []));
    const color = colors.length ? colors.reduce((a, b) => a + b, 0) / colors.length : 0;
    // Bei „lässiger“/„schicker“ ist der Abstand gewollt und zählt nur halb.
    const formality = Math.abs(g.formality - mean) * (wish === 'casual' || wish === 'dressier' ? 0.2 : 0.4);
    const season = g.seasons.some((s) => old.seasons.includes(s)) ? 0 : 0.8;
    return color - formality - season;
  };
  return pool
    .filter((g) => g.category === old.category && !outfit.some((o) => o.id === g.id) && meets(g, old, wish))
    .map((g) => ({ g, score: fit(g) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ g }) => g);
}

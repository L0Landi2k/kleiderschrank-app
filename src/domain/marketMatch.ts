import { t as tr, tp } from '../i18n';
import { CATEGORY_LABEL } from './catalog';
import { fitsWardrobe } from './gender';
import { combinableWith, similarOwned, type ShopCandidate } from './shopCheck';
import type { BrandTier, Category, Garment, GarmentGender, StylePrefs, WardrobeType } from './types';

/**
 * Marktplatz-Matching: Wie gut passt ein Inserat zum Schrank der Käuferin? Läuft nur in der App.
 */

/** Merkmale eines Inserats, die das Matching braucht (stammen aus der Erkennung beim Einscannen). */
export interface ListingTraits extends ShopCandidate {
  size?: string;
  gender?: GarmentGender;
  brand?: string;
  brandTier?: BrandTier;
}

export interface MatchResult {
  /** 0..100 */
  score: number;
  /** Kurze deutsche Begründungen, wichtigste zuerst. */
  reasons: string[];
  /** Harte Filter (Größe, Schranktyp) bestanden? */
  eligible: boolean;
  /** Eigene Teile, mit denen das Inserat gut kombinierbar ist. */
  combinableIds: string[];
}

export const MATCH_WEIGHTS = { style: 35, colors: 30, gap: 15, formality: 10, brand: 10 } as const;

const normSize = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');

/** Größen, die die Käuferin in einer Kategorie trägt (aus dem Schrank). */
export function sizesFor(category: Category, garments: readonly Pick<Garment, 'category' | 'size' | 'archivedAt'>[]): string[] {
  const set = new Set<string>();
  for (const g of garments) if (!g.archivedAt && g.category === category && g.size) set.add(normSize(g.size));
  return [...set];
}

/**
 * Passung eines Inserats zum Schrank. Läuft auf dem Gerät der Käuferin, der Schrank verlässt
 * das Handy dafür nicht. Gewichte siehe MATCH_WEIGHTS; sie werden später aus Klicks und Käufen
 * nachgeschärft.
 */
export function matchListing(
  listing: ListingTraits,
  garments: readonly Garment[],
  prefs: Pick<StylePrefs, 'styleTag'>,
  wardrobeType?: WardrobeType,
): MatchResult {
  const owned = garments.filter((g) => !g.archivedAt);
  const reasons: { text: string; weight: number }[] = [];

  // Harte Filter
  const genderOk = fitsWardrobe({ gender: listing.gender, category: listing.category, subcategory: listing.subcategory, name: listing.name }, wardrobeType);
  const mySizes = sizesFor(listing.category, owned);
  const sizeOk = !listing.size || mySizes.length === 0 || mySizes.includes(normSize(listing.size)) || listing.category === 'bags' || listing.category === 'jewelry';
  const eligible = genderOk && sizeOk;

  if (!owned.length) {
    return { score: 50, reasons: [tr('Noch keine Teile im Schrank zum Vergleichen')], eligible, combinableIds: [] };
  }

  // Stil: Überschneidung der Stil-Tags mit dem Schrank und gelernte Vorlieben
  const tags = listing.styleTags.map((t) => t.toLowerCase());
  const tagCount = new Map<string, number>();
  for (const g of owned) for (const t of g.styleTags) tagCount.set(t.toLowerCase(), (tagCount.get(t.toLowerCase()) ?? 0) + 1);
  let style = 0.3;
  if (tags.length) {
    const overlap = tags.map((t) => Math.min(1, (tagCount.get(t) ?? 0) / Math.max(3, owned.length * 0.2)));
    const learned = tags.reduce((sum, t) => sum + (prefs.styleTag[t] ?? 0), 0) / tags.length;
    style = Math.min(1, Math.max(0, overlap.reduce((a, b) => a + b, 0) / tags.length + learned * 0.15));
    const shared = tags.filter((t) => (tagCount.get(t) ?? 0) > 0);
    if (shared.length) reasons.push({ text: tr('{style} wie dein Schrank', { style: capitalize(shared[0]) }), weight: style * MATCH_WEIGHTS.style });
  }

  // Farben: mit wie vielen eigenen Teilen kombinierbar
  const combinable = combinableWith(listing, owned);
  const colors = Math.min(1, combinable.length / 8);
  if (combinable.length) reasons.push({ text: tp(combinable.length, 'Passt zu {count} deiner Teile', 'Passt zu {count} deiner Teile'), weight: colors * MATCH_WEIGHTS.colors });

  // Lücke: nichts Ähnliches im Schrank, Kategorie selten
  const similar = similarOwned(listing, owned);
  const share = owned.filter((g) => g.category === listing.category).length / owned.length;
  const gap = similar.length ? 0.1 : share < 0.1 ? 1 : 0.7;
  if (!similar.length) reasons.push({ text: tr('So etwas hast du noch nicht ({category})', { category: CATEGORY_LABEL[listing.category] }), weight: gap * MATCH_WEIGHTS.gap });

  // Formalität: Abstand zum Schnitt des Schranks
  const meanFormality = owned.reduce((s, g) => s + g.formality, 0) / owned.length;
  const formality = Math.max(0, 1 - Math.abs(listing.formality - meanFormality) / 2);

  // Marke: gleiche Marke im Schrank oder gleiche Preisklasse
  let brand = 0.3;
  const b = listing.brand?.trim().toLowerCase();
  if (b && owned.some((g) => g.brand?.trim().toLowerCase() === b)) {
    brand = 1;
    reasons.push({ text: tr('Du trägst schon {brand}', { brand: listing.brand }), weight: MATCH_WEIGHTS.brand });
  } else if (listing.brandTier && listing.brandTier !== 'unknown' && owned.some((g) => g.brandTier === listing.brandTier)) {
    brand = 0.6;
  }

  const score = Math.round(
    style * MATCH_WEIGHTS.style + colors * MATCH_WEIGHTS.colors + gap * MATCH_WEIGHTS.gap + formality * MATCH_WEIGHTS.formality + brand * MATCH_WEIGHTS.brand,
  );
  return {
    score: Math.min(100, Math.max(0, score)),
    reasons: reasons.sort((a, b2) => b2.weight - a.weight).map((r) => r.text),
    eligible,
    combinableIds: combinable.map((g) => g.id),
  };
}

/** Feed sortieren: passende zuerst, ungeeignete (Größe, Schranktyp) ans Ende. */
export function rankListings<T extends ListingTraits>(
  listings: readonly T[],
  garments: readonly Garment[],
  prefs: Pick<StylePrefs, 'styleTag'>,
  wardrobeType?: WardrobeType,
): (T & { match: MatchResult })[] {
  return listings
    .map((l) => ({ ...l, match: matchListing(l, garments, prefs, wardrobeType) }))
    .sort((a, b) => Number(b.match.eligible) - Number(a.match.eligible) || b.match.score - a.match.score);
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

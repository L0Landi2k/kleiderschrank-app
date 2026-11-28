import type { Category, Garment, GarmentGender, WardrobeType } from './types';

/**
 * Zuordnung von Teilen zu Damen/Herren und Abgleich mit dem Schranktyp.
 *
 * Regel: Im Schrank darf alles liegen. Für Vorschläge zählen bei „Damen“ nur
 * Damen- und Unisex-Teile, bei „Herren“ nur Herren- und Unisex-Teile, bei
 * „Individuell“ alles.
 */

/** Arten, die ohne ausdrückliche Angabe als Damenteil gelten. */
const WOMEN_HINT =
  /kleid|rock\b|röcke|bluse|pumps|high ?heel|stiletto|absatz|ballerina|schößchen|peplum|bustier|korsage|bralette|\bbh\b|body\b|leggings|strumpfhose|culotte|tunika|handtasche|clutch|riemchen|mary jane/i;
/** Arten, die ohne ausdrückliche Angabe als Herrenteil gelten. */
const MEN_HINT = /krawatte|fliege\b|sakko|smoking|frack|muskelshirt|boxershorts|herren/i;

/** Angabe am Teil oder, bei älteren Teilen ohne Angabe, eine Schätzung aus Kategorie und Art. */
export function garmentGender(g: Pick<Garment, 'gender' | 'category' | 'subcategory' | 'name'>): GarmentGender {
  if (g.gender) return g.gender;
  if (g.category === 'dresses') return 'women';
  const text = `${g.subcategory} ${g.name}`;
  if (/damen/i.test(text)) return 'women';
  if (MEN_HINT.test(text)) return 'men';
  if (WOMEN_HINT.test(text)) return 'women';
  return 'unisex';
}

/** true, wenn das Teil in Vorschlägen für diesen Schranktyp vorkommen darf. */
export function fitsWardrobe(g: Pick<Garment, 'gender' | 'category' | 'subcategory' | 'name'>, type: WardrobeType | undefined): boolean {
  if (!type || type === 'individual') return true;
  const gender = garmentGender(g);
  return gender === 'unisex' || gender === type;
}

export function forWardrobe<T extends Pick<Garment, 'gender' | 'category' | 'subcategory' | 'name'>>(garments: T[], type: WardrobeType | undefined): T[] {
  if (!type || type === 'individual') return garments;
  return garments.filter((g) => fitsWardrobe(g, type));
}

/** Kategorien, die als Reiter gezeigt werden: Herren ohne „Kleider“, solange dort nichts liegt. */
export function visibleCategories(categories: readonly Category[], type: WardrobeType | undefined, counts: Partial<Record<Category, number>>): Category[] {
  return categories.filter((c) => !(type === 'men' && c === 'dresses' && !counts[c]));
}

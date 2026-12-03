import type { BagSize, Category, ColorName, Fit, GarmentGender, Occasion, Pattern, Season, WardrobeType } from './types';

/** Deutsche Anzeigenamen und Stammdaten. Einzige Quelle für UI-Labels der Domäne. */

export const CATEGORY_LABEL: Record<Category, string> = {
  tops: 'Oberteile',
  bottoms: 'Hosen & Röcke',
  dresses: 'Kleider',
  outerwear: 'Jacken & Mäntel',
  shoes: 'Schuhe',
  bags: 'Taschen',
  jewelry: 'Schmuck',
  accessories: 'Accessoires',
};

export const CATEGORY_LABEL_SHORT: Record<Category, string> = {
  tops: 'Oberteile',
  bottoms: 'Hosen',
  dresses: 'Kleider',
  outerwear: 'Jacken',
  shoes: 'Schuhe',
  bags: 'Taschen',
  jewelry: 'Schmuck',
  accessories: 'Accessoires',
};

export const BAG_SIZE_LABEL: Record<BagSize, string> = {
  mini: 'Mini',
  small: 'Klein',
  medium: 'Mittel',
  large: 'Groß',
};

/** Beispiele je Größe, für die Auswahl im Formular. */
export const BAG_SIZE_HINT: Record<BagSize, string> = {
  mini: 'Clutch, Abendtasche',
  small: 'Umhängetasche',
  medium: 'Handtasche',
  large: 'Shopper, Rucksack',
};

/** Zeichenreihenfolge auf dem Mannequin (zuerst = unten). */
export const LAYER_ORDER: Category[] = ['shoes', 'bottoms', 'dresses', 'tops', 'outerwear', 'jewelry', 'accessories', 'bags'];

export interface ColorInfo {
  label: string;
  hex: string;
  /** Neutrale Farben lassen sich mit (fast) allem kombinieren. */
  neutral: boolean;
}

export const COLOR_INFO: Record<ColorName, ColorInfo> = {
  black: { label: 'Schwarz', hex: '#111111', neutral: true },
  white: { label: 'Weiß', hex: '#FFFFFF', neutral: true },
  cream: { label: 'Creme', hex: '#F3EBDD', neutral: true },
  beige: { label: 'Beige', hex: '#D9C7A8', neutral: true },
  camel: { label: 'Camel', hex: '#B98B56', neutral: true },
  brown: { label: 'Braun', hex: '#6B4A32', neutral: true },
  grey: { label: 'Grau', hex: '#8E9196', neutral: true },
  navy: { label: 'Navy', hex: '#1F2A44', neutral: true },
  blue: { label: 'Blau', hex: '#2F5FB3', neutral: false },
  lightblue: { label: 'Hellblau', hex: '#A9C7E8', neutral: false },
  denim: { label: 'Denim', hex: '#5B7A9E', neutral: true },
  green: { label: 'Grün', hex: '#2E7D4F', neutral: false },
  olive: { label: 'Oliv', hex: '#6B6B3A', neutral: false },
  khaki: { label: 'Khaki', hex: '#A39A6B', neutral: true },
  red: { label: 'Rot', hex: '#C62828', neutral: false },
  burgundy: { label: 'Bordeaux', hex: '#6D1F2F', neutral: false },
  pink: { label: 'Pink', hex: '#E0457B', neutral: false },
  rose: { label: 'Rosé', hex: '#E8B4B8', neutral: false },
  purple: { label: 'Lila', hex: '#6A3D9A', neutral: false },
  yellow: { label: 'Gelb', hex: '#F2CF3A', neutral: false },
  mustard: { label: 'Senf', hex: '#C9A227', neutral: false },
  orange: { label: 'Orange', hex: '#E67E22', neutral: false },
  teal: { label: 'Petrol', hex: '#1F6F78', neutral: false },
  gold: { label: 'Gold', hex: '#C8A951', neutral: true },
  silver: { label: 'Silber', hex: '#C0C4C8', neutral: true },
};

export const PATTERN_LABEL: Record<Pattern, string> = {
  solid: 'Uni',
  striped: 'Gestreift',
  checked: 'Kariert',
  floral: 'Geblümt',
  dotted: 'Gepunktet',
  print: 'Print',
  other: 'Gemustert',
};

export const FIT_LABEL: Record<Fit, string> = {
  slim: 'Schmal',
  regular: 'Regular',
  loose: 'Locker',
  oversized: 'Oversized',
};

export const GENDER_LABEL: Record<GarmentGender, string> = {
  women: 'Damen',
  men: 'Herren',
  unisex: 'Unisex',
};

export interface WardrobeTypeInfo {
  label: string;
  hint: string;
  /** Ionicons-Name. */
  icon: string;
}

export const WARDROBE_TYPE_INFO: Record<WardrobeType, WardrobeTypeInfo> = {
  women: { label: 'Damen', hint: 'Vorschläge aus Damen- und Unisex-Teilen', icon: 'woman-outline' },
  men: { label: 'Herren', hint: 'Vorschläge aus Herren- und Unisex-Teilen', icon: 'man-outline' },
  individual: { label: 'Individuell', hint: 'Keine Einschränkung, alles wird kombiniert', icon: 'people-outline' },
};

/** Reiter-Beschriftung je Schranktyp (Herren: ohne Röcke). */
export function categoryLabel(category: Category, type?: WardrobeType, short = false): string {
  if (category === 'bottoms' && type === 'men') return 'Hosen';
  return short ? CATEGORY_LABEL_SHORT[category] : CATEGORY_LABEL[category];
}

export const SEASON_LABEL: Record<Season, string> = {
  spring: 'Frühling',
  summer: 'Sommer',
  autumn: 'Herbst',
  winter: 'Winter',
};

export interface OccasionInfo {
  label: string;
  /** Kurzbeschreibung für die Anlass-Auswahl. */
  hint: string;
  /** Ionicons-Name. */
  icon: string;
  /** Erwünschter Formalitätsbereich (1–5). */
  formality: [number, number];
}

export const OCCASION_INFO: Record<Occasion, OccasionInfo> = {
  business: { label: 'Business', hint: 'Meeting, Kundentermin', icon: 'briefcase-outline', formality: [4, 5] },
  business_casual: { label: 'Business Casual', hint: 'Büroalltag', icon: 'laptop-outline', formality: [3, 4] },
  casual: { label: 'Casual', hint: 'Alltag, Stadt, Freunde', icon: 'cafe-outline', formality: [2, 3] },
  evening: { label: 'Ausgehen', hint: 'Dinner, Bar, Theater', icon: 'wine-outline', formality: [3, 5] },
  date: { label: 'Date', hint: 'Schick, aber entspannt', icon: 'heart-outline', formality: [3, 4] },
  festive: { label: 'Festlich', hint: 'Hochzeit, Feier', icon: 'sparkles-outline', formality: [4, 5] },
  sporty: { label: 'Sportlich', hint: 'Aktiv, Athleisure', icon: 'fitness-outline', formality: [1, 2] },
  lounge: { label: 'Sonntag', hint: 'Gemütlich, zuhause', icon: 'home-outline', formality: [1, 2] },
};

export function seasonOf(date: Date = new Date()): Season {
  const m = date.getMonth();
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}

export function isoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatPrice(value: number | undefined): string {
  if (value == null || Number.isNaN(value)) return '';
  return value.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

import type { BagSize, Category, ColorName, Fit, GarmentGender, Occasion, Pattern, Season, WardrobeType } from './types';
import { t, locale } from '../i18n';

/** Deutsche Anzeigenamen und Stammdaten. Einzige Quelle für UI-Labels der Domäne. */

export const CATEGORY_LABEL: Record<Category, string> = {
  tops: t('Oberteile'),
  bottoms: t('Hosen & Röcke'),
  dresses: t('Kleider'),
  outerwear: t('Jacken & Mäntel'),
  shoes: t('Schuhe'),
  bags: t('Taschen'),
  jewelry: t('Schmuck'),
  accessories: t('Accessoires'),
};

export const CATEGORY_LABEL_SHORT: Record<Category, string> = {
  tops: t('Oberteile'),
  bottoms: t('Hosen'),
  dresses: t('Kleider'),
  outerwear: t('Jacken'),
  shoes: t('Schuhe'),
  bags: t('Taschen'),
  jewelry: t('Schmuck'),
  accessories: t('Accessoires'),
};

export const BAG_SIZE_LABEL: Record<BagSize, string> = {
  mini: t('Mini'),
  small: t('Klein'),
  medium: t('Mittel'),
  large: t('Groß'),
};

/** Beispiele je Größe, für die Auswahl im Formular. */
export const BAG_SIZE_HINT: Record<BagSize, string> = {
  mini: t('Clutch, Abendtasche'),
  small: t('Umhängetasche'),
  medium: t('Handtasche'),
  large: t('Shopper, Rucksack'),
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
  black: { label: t('Schwarz'), hex: '#111111', neutral: true },
  white: { label: t('Weiß'), hex: '#FFFFFF', neutral: true },
  cream: { label: t('Creme'), hex: '#F3EBDD', neutral: true },
  beige: { label: t('Beige'), hex: '#D9C7A8', neutral: true },
  camel: { label: t('Camel'), hex: '#B98B56', neutral: true },
  brown: { label: t('Braun'), hex: '#6B4A32', neutral: true },
  grey: { label: t('Grau'), hex: '#8E9196', neutral: true },
  navy: { label: t('Navy'), hex: '#1F2A44', neutral: true },
  blue: { label: t('Blau'), hex: '#2F5FB3', neutral: false },
  lightblue: { label: t('Hellblau'), hex: '#A9C7E8', neutral: false },
  denim: { label: t('Denim'), hex: '#5B7A9E', neutral: true },
  green: { label: t('Grün'), hex: '#2E7D4F', neutral: false },
  olive: { label: t('Oliv'), hex: '#6B6B3A', neutral: false },
  khaki: { label: t('Khaki'), hex: '#A39A6B', neutral: true },
  red: { label: t('Rot'), hex: '#C62828', neutral: false },
  burgundy: { label: t('Bordeaux'), hex: '#6D1F2F', neutral: false },
  pink: { label: t('Pink'), hex: '#E0457B', neutral: false },
  rose: { label: t('Rosé'), hex: '#E8B4B8', neutral: false },
  purple: { label: t('Lila'), hex: '#6A3D9A', neutral: false },
  yellow: { label: t('Gelb'), hex: '#F2CF3A', neutral: false },
  mustard: { label: t('Senf'), hex: '#C9A227', neutral: false },
  orange: { label: t('Orange'), hex: '#E67E22', neutral: false },
  teal: { label: t('Petrol'), hex: '#1F6F78', neutral: false },
  gold: { label: t('Gold'), hex: '#C8A951', neutral: true },
  silver: { label: t('Silber'), hex: '#C0C4C8', neutral: true },
};

export const PATTERN_LABEL: Record<Pattern, string> = {
  solid: t('Uni'),
  striped: t('Gestreift'),
  checked: t('Kariert'),
  floral: t('Geblümt'),
  dotted: t('Gepunktet'),
  print: t('Print'),
  other: t('Gemustert'),
};

export const FIT_LABEL: Record<Fit, string> = {
  slim: t('Schmal'),
  regular: t('Regular'),
  loose: t('Locker'),
  oversized: t('Oversized'),
};

export const GENDER_LABEL: Record<GarmentGender, string> = {
  women: t('Damen'),
  men: t('Herren'),
  unisex: t('Unisex'),
};

export interface WardrobeTypeInfo {
  label: string;
  hint: string;
  /** Ionicons-Name. */
  icon: string;
}

export const WARDROBE_TYPE_INFO: Record<WardrobeType, WardrobeTypeInfo> = {
  women: { label: t('Damen'), hint: t('Vorschläge aus Damen- und Unisex-Teilen'), icon: 'woman-outline' },
  men: { label: t('Herren'), hint: t('Vorschläge aus Herren- und Unisex-Teilen'), icon: 'man-outline' },
  individual: { label: t('Individuell'), hint: t('Keine Einschränkung, alles wird kombiniert'), icon: 'people-outline' },
};

/** Reiter-Beschriftung je Schranktyp (Herren: ohne Röcke). */
export function categoryLabel(category: Category, type?: WardrobeType, short = false): string {
  if (category === 'bottoms' && type === 'men') return t('Hosen');
  return short ? CATEGORY_LABEL_SHORT[category] : CATEGORY_LABEL[category];
}

export const SEASON_LABEL: Record<Season, string> = {
  spring: t('Frühling'),
  summer: t('Sommer'),
  autumn: t('Herbst'),
  winter: t('Winter'),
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
  business: { label: t('Business'), hint: t('Meeting, Kundentermin'), icon: 'briefcase-outline', formality: [4, 5] },
  business_casual: { label: t('Business Casual'), hint: t('Büroalltag'), icon: 'laptop-outline', formality: [3, 4] },
  casual: { label: t('Casual'), hint: t('Alltag, Stadt, Freunde'), icon: 'cafe-outline', formality: [2, 3] },
  evening: { label: t('Ausgehen'), hint: t('Dinner, Bar, Theater'), icon: 'wine-outline', formality: [3, 5] },
  date: { label: t('Date'), hint: t('Schick, aber entspannt'), icon: 'heart-outline', formality: [3, 4] },
  festive: { label: t('Festlich'), hint: t('Hochzeit, Feier'), icon: 'sparkles-outline', formality: [4, 5] },
  sporty: { label: t('Sportlich'), hint: t('Aktiv, Athleisure'), icon: 'fitness-outline', formality: [1, 2] },
  lounge: { label: t('Sonntag'), hint: t('Gemütlich, zuhause'), icon: 'home-outline', formality: [1, 2] },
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

/** Betrag in einer anderen Währung als Euro (Shop-Angebote); Cent → „49,99 €“. */
export function formatMoney(cents: number, currency: string): string {
  return (cents / 100).toLocaleString(locale(), { style: 'currency', currency });
}

export function formatPrice(value: number | undefined): string {
  if (value == null || Number.isNaN(value)) return '';
  return value.toLocaleString(locale(), { style: 'currency', currency: 'EUR' });
}

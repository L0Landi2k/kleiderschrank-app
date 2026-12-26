import { BAG_SIZE_LABEL, CATEGORY_LABEL, COLOR_INFO, formatPrice } from './catalog';
import { locale, t } from '../i18n';
import type { NewPriceCheck } from './newPrice';
import { quantityOf } from './quantity';
import type { BrandTier, Category, Condition, Garment } from './types';

/**
 * Wiederverkaufswert: bewusst vorsichtige Schätzung als Verkaufshilfe für Vinted, eBay und
 * Kleinanzeigen. Reine Rechnung: Die KI liefert beim Erkennen Zustand, Markenstufe und (bei
 * sicherer Marke) einen geschätzten Neupreis; bei bekannter Marke sucht sie zusätzlich einmal den
 * echten Neupreis im Netz (`newPrice.ts`). Der Preis entsteht hier nachvollziehbar aus
 *
 *   Neupreis × Zustandsfaktor × Markenfaktor − Sicherheitsabschlag.
 *
 * Neupreis in dieser Reihenfolge: Kaufpreis der Nutzerin, Onlinesuche, KI-Schätzung, Tabelle.
 *
 * Niemand wird nach dem Zustand gefragt. Fehlt die Angabe (ältere Teile), gilt „gut“, und viel
 * getragene Teile werden automatisch eine Stufe schlechter gerechnet.
 */

export const CONDITION_LABEL: Record<Condition, string> = {
  like_new: t('Wie neu'),
  very_good: t('Sehr gut'),
  good: t('Gut'),
  worn: t('Getragen'),
};

export const BRAND_TIER_LABEL: Record<BrandTier, string> = {
  luxury: t('Luxusmarke'),
  premium: t('Premium-Marke'),
  mid: t('Mittelklasse'),
  fast_fashion: t('Günstige Marke'),
  unknown: t('Marke unbekannt'),
};

/**
 * Anteil des Neupreises, den gebrauchte Mode je Zustand typischerweise erzielt
 * (Richtwerte von Vinted/eBay: Markenware in sehr gutem Zustand bringt rund 35–45 %).
 */
const CONDITION_FACTOR: Record<Condition, number> = { like_new: 0.5, very_good: 0.4, good: 0.3, worn: 0.18 };
/** Luxus hält den Wert besser, günstige Ware deutlich schlechter. */
const TIER_FACTOR: Record<BrandTier, number> = { luxury: 1.5, premium: 1.15, mid: 1, fast_fashion: 0.75, unknown: 0.9 };
/** Abschlag, damit die Schätzung eher zu niedrig als zu hoch liegt. */
const SAFETY = 0.85;
const MIN_VALUE = 2;

/** Typische Neupreise in Euro je Kategorie und Markenstufe (wenn weder Kaufpreis noch KI-Schätzung vorliegt). */
const NEW_PRICE: Record<Category, Record<Exclude<BrandTier, 'unknown'>, number>> = {
  tops: { fast_fashion: 20, mid: 50, premium: 110, luxury: 450 },
  bottoms: { fast_fashion: 30, mid: 70, premium: 140, luxury: 550 },
  dresses: { fast_fashion: 35, mid: 90, premium: 190, luxury: 1100 },
  outerwear: { fast_fashion: 60, mid: 150, premium: 320, luxury: 1800 },
  shoes: { fast_fashion: 35, mid: 90, premium: 190, luxury: 650 },
  bags: { fast_fashion: 30, mid: 90, premium: 280, luxury: 1500 },
  jewelry: { fast_fashion: 10, mid: 45, premium: 150, luxury: 1200 },
  accessories: { fast_fashion: 12, mid: 35, premium: 90, luxury: 350 },
};

// Bekannte Marken für Teile, die ohne KI-Markenstufe gespeichert wurden. Die Liste ist bewusst
// kurz gehalten; alles Unbekannte wird wie eine günstige Marke gerechnet (konservativ).
const LUXURY =
  /louis vuitton|\blv\b|gucci|prada|chanel|herm[eè]s|dior|balenciaga|saint laurent|\bysl\b|bottega|burberry|fendi|celine|céline|valentino|givenchy|loewe|moncler|versace|miu miu|brunello|loro piana|tom ford|alexander mcqueen|chlo[eé]|jil sander|max mara|canada goose|stone island|off-white|rolex|cartier/i;
const PREMIUM =
  /profuomo|olymp|eterna|seidensticker|van laack|fred perry|polo ralph|tommy jeans|hackett|paul smith|marc cain|windsor|baldessarini|boggi|scalpers|cinque|hugo boss|\bboss\b|ralph lauren|tommy hilfiger|calvin klein|lacoste|michael kors|coach|sandro|maje|ganni|acne|\bcos\b|arket|& other stories|other stories|massimo dutti|marc o.?polo|closed|drykorn|joop|strellson|barbour|patagonia|arc.?teryx|the north face|north face|lululemon|dr\.? martens|ugg|birkenstock|new balance|levi|diesel|g-star|filippa k|samsøe|samsoe|reiss|ted baker|allsaints|veja|woolrich|peuterey|napapijri|furla|longchamp|aigner|mcm\b|liebeskind|karl lagerfeld|armani|guess|scotch & soda|gant|lloyd|timberland/i;
const MID =
  /\bzara\b|mango|esprit|s\.?oliver|tom tailor|\bedc\b|vero moda|\bonly\b|jack & jones|jack and jones|selected|\bnike\b|adidas|puma|reebok|asics|vans|converse|uniqlo|\bgap\b|benetton|street one|cecil|gerry weber|opus|comma|hallhuber|bershka|pull ?& ?bear|stradivarius|abercrombie|hollister|superdry|review|mavi|pepe jeans|wrangler|\blee\b|fila|champion|carhartt|under armour|tamaris|gabor|rieker|ecco|geox|clarks|skechers|bugatti|camel active|pierre cardin|brax|\bmac\b|alberto|weekday|only & sons|jack wolfskin|columbia|\bnorth sails/i;
const FAST =
  /h ?& ?m\b|\bhm\b|primark|shein|c ?& ?a\b|\bkik\b|takko|new yorker|\basos\b|boohoo|pimkie|orsay|tally weijl|bonprix|\blidl\b|esmara|\baldi\b|tchibo|pepco|ernsting|nkd|forever 21|zeeman|amazon essentials|even&odd|anna field|pier one/i;

/** Markenstufe: Angabe der KI, sonst aus der Markenliste, sonst unbekannt. */
export function brandTierOf(g: Pick<Garment, 'brandTier' | 'brand'>): BrandTier {
  if (g.brandTier && g.brandTier !== 'unknown') return g.brandTier;
  const b = g.brand?.trim();
  if (!b) return 'unknown';
  if (LUXURY.test(b)) return 'luxury';
  if (PREMIUM.test(b)) return 'premium';
  if (FAST.test(b)) return 'fast_fashion';
  if (MID.test(b)) return 'mid';
  return 'unknown';
}

const CONDITION_ORDER: Condition[] = ['like_new', 'very_good', 'good', 'worn'];

/**
 * Zustand für die Rechnung: Angabe der Nutzerin oder der KI, sonst „gut“. Häufiges Tragen
 * seit dem Hinzufügen drückt den Zustand, ohne dass jemand danach gefragt wird.
 */
export function conditionOf(g: Pick<Garment, 'condition' | 'wearCount'>): Condition {
  const base = g.condition ?? 'good';
  const floor: Condition = g.wearCount >= 60 ? 'worn' : g.wearCount >= 25 ? 'good' : 'like_new';
  return CONDITION_ORDER[Math.max(CONDITION_ORDER.indexOf(base), CONDITION_ORDER.indexOf(floor))];
}

function roundPrice(v: number): number {
  if (v < 50) return Math.max(MIN_VALUE, Math.round(v));
  if (v < 200) return Math.round(v / 5) * 5;
  return Math.round(v / 10) * 10;
}

export interface ResaleEstimate {
  low: number;
  high: number;
  /** Realistischer Preisvorschlag für die Anzeige. */
  mid: number;
  condition: Condition;
  tier: BrandTier;
  /** Angenommener Neupreis. */
  newPrice: number;
  /** Woher der Neupreis stammt. */
  basis: 'purchase' | 'web' | 'ai' | 'table';
}

type ResaleFields = Pick<Garment, 'category' | 'brand' | 'brandTier' | 'condition' | 'estNewPrice' | 'price' | 'wearCount' | 'newPriceCheck'>;

type PricedTier = Exclude<BrandTier, 'unknown'>;
const PRICED_TIERS: PricedTier[] = ['fast_fashion', 'mid', 'premium', 'luxury'];

/** Markenstufe, deren typischer Neupreis dem gefundenen am nächsten liegt (für unbekannte Marken). */
function tierFromPrice(category: Category, price: number): PricedTier {
  let best: PricedTier = 'mid';
  for (const t of PRICED_TIERS) {
    if (Math.abs(Math.log(price / NEW_PRICE[category][t])) < Math.abs(Math.log(price / NEW_PRICE[category][best]))) best = t;
  }
  return best;
}

export function estimateResale(g: ResaleFields): ResaleEstimate {
  let tier = brandTierOf(g);
  const condition = conditionOf(g);
  const webPrice = g.newPriceCheck?.price;
  // Unbekannte, aber genannte Marke: Mittelklasse annehmen; ganz ohne Marke wie günstige Ware.
  const tableTier: PricedTier = tier !== 'unknown' ? tier : g.brand?.trim() ? 'mid' : 'fast_fashion';
  let newPrice = NEW_PRICE[g.category][tableTier];
  let basis: ResaleEstimate['basis'] = 'table';
  if (g.price != null && g.price > 0) {
    newPrice = g.price;
    basis = 'purchase';
  } else if (webPrice != null && webPrice > 0) {
    // Gefundener Neupreis; grobe Obergrenze gegen Fehltreffer (z. B. ein Mantel statt eines Shirts).
    newPrice = Math.min(webPrice, NEW_PRICE[g.category][tableTier] * 8);
    basis = 'web';
    if (tier === 'unknown') tier = tierFromPrice(g.category, newPrice);
  } else if (g.estNewPrice != null && g.estNewPrice > 0) {
    // KI-Neupreise nach oben deckeln, damit ein Ausreißer den Schrankwert nicht verfälscht.
    newPrice = Math.min(g.estNewPrice, NEW_PRICE[g.category][tableTier] * 4);
    basis = 'ai';
  }
  const value = newPrice * CONDITION_FACTOR[condition] * TIER_FACTOR[tier] * SAFETY;
  const mid = roundPrice(value);
  const low = roundPrice(value * 0.8);
  const high = Math.max(low + 1, roundPrice(value * 1.2));
  return { low, high, mid: Math.min(high, Math.max(low, mid)), condition, tier, newPrice, basis };
}

const euro = (v: number) => `${Math.round(v).toLocaleString(locale())} €`;

/**
 * Zeile zum Neupreis für die Anzeige, z. B. „Neupreis laut Onlinesuche: ca. 80 € (59–99 €)“.
 * Der Betrag ist der, mit dem gerechnet wurde.
 */
export function newPriceLine(e: Pick<ResaleEstimate, 'basis' | 'newPrice'>, check?: Pick<NewPriceCheck, 'low' | 'high'>): string {
  switch (e.basis) {
    case 'purchase':
      // Wie überall beim Kaufpreis (Kachel, Detailkopf) mit Cent: „34,95 €“.
      return t('Dein Kaufpreis: {price}', { price: formatPrice(e.newPrice) });
    case 'web': {
      const range = check?.low != null && check?.high != null && check.high > check.low ? ` (${euro(check.low).replace(' €', '')}–${euro(check.high)})` : '';
      return t('Neupreis laut Onlinesuche: ca. {price}{range}', { price: euro(e.newPrice), range });
    }
    case 'ai':
      return t('Geschätzter Neupreis der Marke: ca. {price}', { price: euro(e.newPrice) });
    default:
      return t('Typischer Neupreis für diese Art: ca. {price}', { price: euro(e.newPrice) });
  }
}

/** Kurzer Seitenname einer Quelle, z. B. „zalando.de“. */
export function sourceHost(url: string | undefined): string | undefined {
  const m = url?.match(/^https:\/\/(?:www\.)?([^/?#]+)/i);
  return m?.[1];
}

/** „ca. 10–16 €“ */
export function formatRange(e: Pick<ResaleEstimate, 'low' | 'high'>): string {
  return t('ca. {low}–{high} €', { low: e.low, high: e.high });
}

/** Schrankwert als eine runde Zahl („rund 500 €“): Die Schätzung soll nicht genauer aussehen, als sie ist. */
export function formatTotal(mid: number): string {
  const rounded = Math.max(10, Math.round(mid / 10) * 10);
  return t('rund {value}', { value: rounded.toLocaleString(locale(), { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }) });
}

export interface WardrobeValue {
  low: number;
  high: number;
  mid: number;
  count: number;
}

/** Summe der Schätzungen über alle übergebenen Teile („Schrankwert“). */
export function wardrobeValue(garments: readonly (ResaleFields & Pick<Garment, 'quantity'>)[]): WardrobeValue {
  const sum = { low: 0, high: 0, mid: 0, count: garments.length };
  for (const g of garments) {
    const e = estimateResale(g);
    const n = quantityOf(g);
    sum.low += e.low * n;
    sum.high += e.high * n;
    sum.mid += e.mid * n;
  }
  return sum;
}

/** Bereits erzielte Erlöse aus verkauften, aussortierten Teilen. */
export function soldTotal(garments: readonly Pick<Garment, 'soldPrice'>[]): { sum: number; count: number } {
  let sum = 0;
  let count = 0;
  for (const g of garments) {
    if (g.soldPrice != null) {
      sum += g.soldPrice;
      count++;
    }
  }
  return { sum, count };
}

type ListingFields = ResaleFields &
  Pick<Garment, 'name' | 'subcategory' | 'colors' | 'material' | 'size' | 'bagSize' | 'conditionNotes' | 'fit'>;

/** Fertiger Anzeigentext zum Kopieren (Titel, Beschreibung, Preisvorschlag). */
export function listingText(g: ListingFields): { title: string; body: string; price: number } {
  const e = estimateResale(g);
  const title = [g.brand, g.name, g.size ? t('Gr. {size}', { size: g.size }) : ''].filter(Boolean).join(' ').slice(0, 80);
  const colors = g.colors.map((c) => COLOR_INFO[c.name]?.label).filter(Boolean).join(', ');
  const lines = [
    `${g.brand ? `${g.brand} ` : ''}${g.subcategory || CATEGORY_LABEL[g.category]}${colors ? t(' in {colors}', { colors }) : ''}.`,
    g.size ? t('Größe: {size}', { size: g.size }) : '',
    g.category === 'bags' && g.bagSize ? t('Format: {format}', { format: BAG_SIZE_LABEL[g.bagSize] }) : '',
    g.material ? t('Material: {material}', { material: g.material }) : '',
    `${t('Zustand: {condition}', { condition: CONDITION_LABEL[e.condition] })}${g.conditionNotes ? ` (${g.conditionNotes})` : ''}`,
    '',
    t('Privatverkauf, keine Rücknahme. Versand möglich.'),
  ].filter((l, i, arr) => l !== '' || (i > 0 && arr[i - 1] !== ''));
  return { title, body: lines.join('\n'), price: e.mid };
}

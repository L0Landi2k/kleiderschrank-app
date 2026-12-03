import { CATEGORY_LABEL } from './catalog';
import type { Category, Garment, GarmentGender } from './types';

/**
 * Neupreis-Suche: Für Teile mit bekannter Marke sucht die KI einmal im Netz, was so ein Teil
 * dieser Marke neu kostet (Markenshop, Zalando & Co.). Das Ergebnis ist die Grundlage der
 * Wertschätzung in `resale.ts`.
 *
 * Gesucht wird bewusst nach Marke + Art + Damen/Herren, nicht nach dem genauen Modell: Das ist aus
 * einem Foto ohnehin nicht sicher zu erkennen, und so teilen sich alle Nutzer dasselbe Ergebnis
 * (Zwischenspeicher auf dem Server). Reine Logik, wird von App und Server genutzt.
 */

/** Höher setzen, wenn sich Suche oder Auswertung grundlegend ändern (alle Teile werden neu gesucht). */
export const PRICE_LOOKUP_VERSION = 1;

/** Günstigstes Modell mit Websuche; die Aufgabe ist einfach. */
export const PRICE_LOOKUP_MODEL = 'claude-haiku-5-5';
/** Höchstens so viele Suchanfragen je Teil (je 1 Cent). */
export const PRICE_LOOKUP_MAX_SEARCHES = 2;

export interface PriceLookupInput {
  brand: string;
  category: Category;
  subcategory: string;
  gender?: GarmentGender;
  /** Nur für die Suche (Material, Anzeigename), nicht Teil des Schlüssels. */
  name?: string;
  material?: string;
}

export interface PriceLookupResult {
  /** Üblicher Neupreis in Euro (Normalpreis, kein Sale); fehlt, wenn nichts Verlässliches gefunden wurde. */
  price?: number;
  low?: number;
  high?: number;
  /** Seite, auf der der Preis gefunden wurde. */
  source?: string;
}

/** Gespeichertes Ergebnis am Teil. `key` zeigt, für welche Angaben gesucht wurde. */
export interface NewPriceCheck extends PriceLookupResult {
  key: string;
  at: number;
}

function norm(text: string | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9ß]+/g, ' ')
    .trim();
}

/** Angaben für die Suche aus einem Teil; ohne Marke gibt es nichts zu suchen. */
export function priceLookupInput(g: Pick<Garment, 'brand' | 'category' | 'subcategory' | 'gender' | 'name' | 'material'>): PriceLookupInput | null {
  const brand = g.brand?.trim();
  if (!brand || norm(brand).length < 2) return null;
  return {
    brand: brand.slice(0, 60),
    category: g.category,
    subcategory: (g.subcategory?.trim() || CATEGORY_LABEL[g.category]).slice(0, 60),
    gender: g.gender,
    name: g.name?.trim().slice(0, 80) || undefined,
    material: g.material?.trim().slice(0, 40) || undefined,
  };
}

/** Schlüssel für den Zwischenspeicher: Marke, Art, Damen/Herren (z. B. „v1|tommy hilfiger|hemd|men“). */
export function priceLookupKey(input: PriceLookupInput): string {
  return [`v${PRICE_LOOKUP_VERSION}`, norm(input.brand), norm(input.subcategory) || input.category, input.gender ?? 'unisex'].join('|');
}

/** true, wenn für das Teil (noch) eine Suche fällig ist. */
export function needsPriceLookup(g: Pick<Garment, 'brand' | 'category' | 'subcategory' | 'gender' | 'name' | 'material' | 'price' | 'demo' | 'newPriceCheck'>): boolean {
  if (g.demo || (g.price != null && g.price > 0)) return false;
  const input = priceLookupInput(g);
  return !!input && g.newPriceCheck?.key !== priceLookupKey(input);
}

const GENDER_TEXT: Record<GarmentGender, string> = { women: 'Damen', men: 'Herren', unisex: '' };

const SYSTEM = `Du recherchierst Neupreise von Kleidung für eine Kleiderschrank-App in Deutschland.
Suche den üblichen Normalpreis (kein Sale, kein Outlet, keine Gebrauchtware) in Euro, bevorzugt im Onlineshop der Marke, sonst bei großen Händlern wie Zalando, About You, Breuninger oder Peek & Cloppenburg.
Gibt es viele Modelle, nimm den typischen mittleren Preis für diese Art Teil der Marke.
Antworte am Ende ausschließlich mit einer JSON-Zeile:
{"price_eur": Zahl oder null, "low_eur": Zahl oder null, "high_eur": Zahl oder null, "source_url": "URL oder leer"}
price_eur = null, wenn du keinen verlässlichen Preis findest. Erfinde nichts.`;

/** Anfrage an die Messages-API (für App und Server gleich). */
export function priceLookupRequest(input: PriceLookupInput) {
  const who = input.gender ? GENDER_TEXT[input.gender] : '';
  const details = [input.name && `Bezeichnung in der App: ${input.name}`, input.material && `Material: ${input.material}`].filter(Boolean).join('. ');
  return {
    model: PRICE_LOOKUP_MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    tools: [{ type: 'web_search_20250305' as const, name: 'web_search' as const, max_uses: PRICE_LOOKUP_MAX_SEARCHES, user_location: { type: 'approximate' as const, country: 'DE' } }],
    messages: [
      {
        role: 'user' as const,
        content: `Was kostet ${[who, input.subcategory].filter(Boolean).join('-')} von ${input.brand} neu?${details ? ` ${details}.` : ''}`,
      },
    ],
  };
}

/** Plausible Neupreise je Kategorie (Euro); alles außerhalb gilt als Fehltreffer. */
const PRICE_BOUNDS: Partial<Record<Category, [number, number]>> = {
  tops: [4, 3000],
  bottoms: [5, 3000],
  dresses: [8, 10000],
  outerwear: [10, 15000],
  shoes: [8, 5000],
  bags: [5, 30000],
  jewelry: [2, 100000],
};

function num(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Wertet die Textantwort aus (letztes JSON-Objekt im Text). */
export function parsePriceAnswer(text: string, category: Category): PriceLookupResult {
  const matches = text.match(/\{[^{}]*"price_eur"[^{}]*\}/g);
  if (!matches) return {};
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(matches[matches.length - 1]) as Record<string, unknown>;
  } catch {
    return {};
  }
  const [min, max] = PRICE_BOUNDS[category] ?? [2, 100000];
  const price = num(raw.price_eur);
  if (price == null || price < min || price > max) return {};
  let low = num(raw.low_eur);
  let high = num(raw.high_eur);
  if (low != null && low > price) low = undefined;
  if (high != null && high < price) high = undefined;
  const source = typeof raw.source_url === 'string' && /^https:\/\/\S+$/.test(raw.source_url) ? raw.source_url.slice(0, 300) : undefined;
  return { price: Math.round(price), low: low && Math.round(low), high: high && Math.round(high), source };
}

/** Text aller Textblöcke einer Messages-API-Antwort. */
export function answerText(content: readonly { type: string; text?: string }[] | undefined): string {
  return (content ?? [])
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n');
}

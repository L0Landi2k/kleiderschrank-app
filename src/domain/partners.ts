import type { ColorName, WardrobeType } from './types';
import { GAP_SPECS, isGapId, type GapId } from './wardrobeGaps';

/**
 * Shop-Partner (Affiliate) für „Was dir fehlt“ (reine Logik, App, Server und Feed-Import).
 *
 * Grundsätze:
 * - Kein Partner braucht eigenen Code: Jeder Shop liefert einen Produkt-Feed (Google-Merchant-Format oder die üblichen
 *   Spalten der Affiliate-Netzwerke). `parseFeedRow` übersetzt die Spalten, `matchGap` ordnet jedes Produkt einem Basic zu.
 *   Abweichende Spaltennamen stehen in der Partner-Konfiguration (`columns`).
 * - Der Import (tools/partners, Workflow „Partner-Feeds“) filtert den Feed und schickt nur die wenigen passenden Produkte
 *   an den Server. Der Server prüft alles noch einmal (`sanitizeProduct`).
 * - Es verlässt nichts über die Nutzerin das Gerät: Die App fragt nur nach Kennungen der Basics, Bilder laufen über den
 *   eigenen Server, Klicks werden ohne Konto gezählt.
 * - Reihenfolge ohne Einfluss der Provision (`arrangeOffers`), jedes Angebot trägt sichtbar „Anzeige“.
 */

export interface PartnerConfig {
  /** Kurze Kennung, z. B. „mode-shop“. */
  id: string;
  /** Anzeigename. */
  name: string;
  /** Affiliate-Netzwerk (nur für die Verwaltung). */
  network?: string;
  /** Länder (ISO, Großbuchstaben), für die Preise und Versand gelten. */
  countries: string[];
  /** Parameter für die Klick-Kennung des Netzwerks (z. B. „clickref“, „subid“); darin steht nur das Basic. */
  clickParam?: string;
  /** Darf ein Produktbild in der Shop-Anprobe verwendet werden (steht im Partnervertrag)? */
  tryOn?: boolean;
  /** false = vorübergehend ausgeblendet. */
  active?: boolean;
}

/** Zusätzliche Angaben für den Feed-Import (bleiben im Import, der Server sieht sie nie: die Feed-Adresse enthält oft einen Schlüssel). */
export interface FeedConfig extends PartnerConfig {
  feedUrl: string;
  /** Eigene Spaltennamen, z. B. {"title": "produktname"}. */
  columns?: Partial<Record<FeedField, string>>;
  /** Standard-Währung, wenn der Feed keine nennt. */
  currency?: string;
}

export interface PartnerProduct {
  sku: string;
  gapId: GapId;
  title: string;
  brand?: string;
  priceCents: number;
  /** Preis vor der Reduzierung (nur, wenn höher). */
  oldPriceCents?: number;
  currency: string;
  imageUrl: string;
  linkUrl: string;
  gender?: 'women' | 'men';
}

/** Angebot, wie es die App bekommt. Der Link kommt erst beim Antippen (`/v1/partners/click`). */
export interface PartnerOffer {
  id: string;
  partnerId: string;
  partner: string;
  title: string;
  brand?: string;
  priceCents: number;
  oldPriceCents?: number;
  currency: string;
  /** Pfad auf dem eigenen Server. */
  image: string;
  tryOn: boolean;
}

/** Höchstens so viele Angebote je Basic in der App. */
export const OFFERS_PER_GAP = 6;
/** Höchstens so viele Produkte je Basic und Partner auf dem Server. */
export const PRODUCTS_PER_GAP = 24;
/** Ältere Produkte zeigt die App nicht mehr (Preise müssen stimmen). */
export const PRODUCT_MAX_AGE_MS = 3 * 86_400_000;

// ── Feed lesen ────────────────────────────────────────────────────────────────

export const FEED_FIELDS = ['sku', 'title', 'link', 'image', 'price', 'oldPrice', 'salePrice', 'currency', 'availability', 'color', 'gender', 'ageGroup', 'type', 'brand', 'group'] as const;
export type FeedField = (typeof FEED_FIELDS)[number];

/** Übliche Spaltennamen (klein, ohne „g:“): Google Merchant, danach verbreitete Netzwerk-Formate. */
const ALIASES: Record<FeedField, string[]> = {
  sku: ['id', 'sku', 'aw_product_id', 'merchant_product_id', 'product_id', 'offer_id'],
  title: ['title', 'product_name', 'name', 'product_title'],
  link: ['aw_deep_link', 'tracking_link', 'deeplink', 'deep_link', 'producturl', 'product_url', 'link', 'url'],
  image: ['image_link', 'large_image', 'merchant_image_url', 'aw_image_url', 'image_url', 'imageurl', 'image'],
  price: ['price', 'search_price', 'store_price', 'current_price'],
  salePrice: ['sale_price', 'special_price'],
  oldPrice: ['rrp_price', 'product_price_old', 'old_price', 'previous_price', 'list_price'],
  currency: ['currency', 'currency_code', 'currencyid'],
  availability: ['availability', 'in_stock', 'stock_status', 'instock'],
  color: ['color', 'colour', 'fashion:colour', 'farbe'],
  gender: ['gender', 'fashion:suitable_for', 'suitable_for', 'geschlecht'],
  ageGroup: ['age_group'],
  type: ['product_type', 'merchant_category', 'category_name', 'merchant_product_category_path', 'google_product_category', 'category'],
  brand: ['brand', 'brand_name', 'manufacturer'],
  group: ['item_group_id', 'parent_product_id'],
};

export type RawRow = Record<string, string>;

export const normalizeColumn = (name: string) => name.trim().toLowerCase().replace(/^\ufeff/, '').replace(/^g:/, '');

function field(row: RawRow, name: FeedField, columns?: FeedConfig['columns']): string {
  const own = columns?.[name];
  if (own) return (row[normalizeColumn(own)] ?? '').trim();
  for (const a of ALIASES[name]) {
    const v = row[a]?.trim();
    if (v) return v;
  }
  return '';
}

/** „49,99 EUR“, „1.299,00 €“, „USD 49.99“ → Cent und Währung. */
export function parsePrice(text: string): { cents: number; currency?: string } | null {
  const m = text.match(/\d[\d.,\s']*/);
  if (!m) return null;
  let num = m[0].replace(/[\s']/g, '').replace(/[.,]+$/, '');
  const dec = num.match(/[.,](\d{1,2})$/);
  num = dec ? `${num.slice(0, -dec[0].length).replace(/[.,]/g, '')}.${dec[1]}` : num.replace(/[.,]/g, '');
  const cents = Math.round(Number(num) * 100);
  if (!Number.isFinite(cents) || cents <= 0) return null;
  const code = text.match(/\b([A-Z]{3})\b/)?.[1] ?? (text.includes('€') ? 'EUR' : text.includes('£') ? 'GBP' : text.includes('zł') ? 'PLN' : text.includes('₺') ? 'TRY' : undefined);
  return { cents, currency: code };
}

/** Farbwörter der Shops (Deutsch, Englisch). Reihenfolge zählt: genauere Töne zuerst. */
const COLOR_WORDS: [RegExp, ColorName][] = [
  [/off.?white|ecru|ivory|creme|cream|naturwei|wollwei/i, 'cream'],
  [/hellblau|light.?blue|sky.?blue/i, 'lightblue'],
  [/navy|marine|dunkelblau|dark.?blue|midnight/i, 'navy'],
  [/denim/i, 'denim'],
  [/camel|cognac/i, 'camel'],
  [/khaki/i, 'khaki'],
  [/beige|sand|stone|taupe/i, 'beige'],
  [/wei(ß|ss)|white/i, 'white'],
  [/schwarz|black/i, 'black'],
  [/silber|silver/i, 'silver'],
  [/grau|gr[ea]y|anthra/i, 'grey'],
  [/braun|brown/i, 'brown'],
  [/blau|blue|indigo/i, 'blue'],
];

const OTHER_COLOR = /rot\b|\bred\b|gr(ü|ue)n|green|gelb|yellow|rosa|pink|lila|purple|orange|bordeaux|burgund/i;

/** Hauptfarbe: das zuerst genannte Farbwort („Weiß/Blau gestreift“ → Weiß). */
export function feedColor(text: string): ColorName | undefined {
  let best: { at: number; color: ColorName } | undefined;
  for (const [re, color] of COLOR_WORDS) {
    const at = text.search(re);
    if (at >= 0 && (!best || at < best.at)) best = { at, color };
  }
  const other = text.search(OTHER_COLOR);
  return other >= 0 && (!best || other < best.at) ? undefined : best?.color;
}

/** Wonach ein Basic im Feed erkannt wird (Titel + Produktart, Deutsch/Englisch). */
const GAP_MATCH: Record<GapId, { kind: RegExp; not?: RegExp }> = {
  'white-tee': { kind: /t-?shirt|\btee\b/i, not: /polo|langarm|long.?sleeve|top\b.*spaghetti/i },
  'white-blouse': { kind: /bluse|blouse|hemdbluse/i, not: /kleid|dress/i },
  'white-shirt': { kind: /hemd|dress shirt|oxford shirt|poplin shirt/i, not: /unterhemd|t-?shirt|nacht|bluse|jacke|overshirt|kleid/i },
  'grey-knit': { kind: /pullover|strick|sweater|jumper|knit/i, not: /kleid|dress|m(ü|ue)tze|schal|beanie|scarf|rock\b|hose|socken|weste|vest/i },
  jeans: { kind: /jeans/i, not: /jacke|jacket|hemd|shirt|rock\b|skirt|kleid|dress|short|weste|bluse|g(ü|ue)rtel/i },
  'black-trousers': { kind: /stoffhose|anzughose|bundfaltenhose|b(ü|ue)gelfalte|trousers|dress pants|tailored pants/i, not: /jeans|short|jogg|leggings/i },
  'beige-chino': { kind: /chino/i, not: /short|bermuda|rock\b/i },
  'black-dress': { kind: /kleid\b|\bdress\b/i, not: /shirt\b(?!.*kleid)|unterkleid|dress shirt|nacht|umstand|schuh|shoes/i },
  trench: { kind: /trench/i, not: /kleid|dress/i },
  blazer: { kind: /blazer|sakko/i, not: /kleid|dress|weste/i },
  'white-sneakers': { kind: /sneaker|turnschuh|trainers/i, not: /socken|socks/i },
  'black-boots': { kind: /stiefelette|ankle boot|chelsea|boots/i, not: /gummistiefel|rain|ski|snow|overknee|socken|bootcut/i },
  'black-bag': { kind: /handtasche|umh(ä|ae)ngetasche|schultertasche|handbag|shoulder bag|crossbody/i, not: /kosmetik|laptop|sport/i },
};

/** Teile ohne Kinder-, Set- und Musterware; ein Basic soll schlicht sein. */
const NOT_BASIC = /kinder|kids|baby|m(ä|ae)dchen|jungen\b|girls|boys|\bset\b|\d er[- ]pack|\d-?er-pack|multipack|gestreift|striped|kariert|checked|geblümt|floral|bedruckt|print|leopard/i;

export interface FeedCandidate {
  title: string;
  type: string;
  color: string;
  gender?: 'women' | 'men';
}

/** Welchem Basic entspricht das Produkt? */
export function matchGap(p: FeedCandidate): GapId | null {
  const text = `${p.title} ${p.type}`;
  if (NOT_BASIC.test(`${text} ${p.color}`)) return null;
  const color = feedColor(p.color) ?? feedColor(p.title);
  for (const spec of GAP_SPECS) {
    const m = GAP_MATCH[spec.id];
    // Die Art muss im Titel oder in der Produktart stehen, Ausschlüsse zählen nur im Titel (Kategoriepfade sind breit).
    if (!m.kind.test(text) || m.not?.test(p.title)) continue;
    if (spec.only && p.gender && p.gender !== spec.only) continue;
    // Bei Jeans fehlt oft eine Farbangabe; sonst ist die Farbe Pflicht.
    if (color ? !spec.sameColors.includes(color) : spec.id !== 'jeans') continue;
    return spec.id;
  }
  return null;
}

function feedGender(text: string): 'women' | 'men' | 'kids' | undefined {
  if (/kid|child|kinder|baby|girl|boy|mädchen|junge/i.test(text)) return 'kids';
  if (/unisex/i.test(text)) return undefined;
  if (/female|women|damen|frau/i.test(text)) return 'women';
  if (/\bmale\b|\bmen|herren|mann|männer/i.test(text)) return 'men';
  return undefined;
}

const OUT_OF_STOCK = /^(0|no|false|n)$|out.?of.?stock|nicht|discontinued|sold.?out/i;

/** Eine Feed-Zeile (Spaltennamen über `normalizeColumn`) in ein Produkt übersetzen; null = unbrauchbar oder kein Basic. */
export function parseFeedRow(row: RawRow, cfg: Pick<FeedConfig, 'columns' | 'currency'> = {}): (PartnerProduct & { group: string }) | null {
  const f = (name: FeedField) => field(row, name, cfg.columns);
  const title = f('title');
  if (!title) return null;
  const stock = f('availability');
  if (stock && OUT_OF_STOCK.test(stock)) return null;
  const type = f('type');
  const age = f('ageGroup');
  if (age && !/adult|erwachsen/i.test(age)) return null;
  const gender = feedGender(f('gender')) ?? feedGender(`${title} ${type}`);
  if (gender === 'kids') return null;
  const gapId = matchGap({ title, type, color: f('color'), gender });
  if (!gapId) return null;
  const list = parsePrice(f('price'));
  const sale = parsePrice(f('salePrice'));
  const now = sale && (!list || sale.cents < list.cents) ? sale : list;
  if (!now) return null;
  const before = now === sale && list ? list : parsePrice(f('oldPrice'));
  const product = sanitizeProduct({
    sku: f('sku'),
    gapId,
    title,
    brand: f('brand'),
    priceCents: now.cents,
    oldPriceCents: before?.cents,
    currency: now.currency ?? (f('currency') || cfg.currency),
    imageUrl: f('image'),
    linkUrl: f('link'),
    gender,
  });
  return product && { ...product, group: f('group') || product.title.toLowerCase() };
}

/**
 * Auswahl für den Server: je Modell nur eine Größe/Variante, je Basic höchstens `PRODUCTS_PER_GAP`,
 * verteilt über die Preisspanne (nicht nur das Billigste).
 */
export function selectProducts(products: readonly (PartnerProduct & { group: string })[]): PartnerProduct[] {
  const byGap = new Map<GapId, Map<string, PartnerProduct>>();
  for (const { group, ...p } of products) {
    const m = byGap.get(p.gapId) ?? new Map<string, PartnerProduct>();
    if (!m.has(group)) m.set(group, p);
    byGap.set(p.gapId, m);
  }
  const out: PartnerProduct[] = [];
  for (const m of byGap.values()) {
    const sorted = [...m.values()].sort((a, b) => a.priceCents - b.priceCents || (a.sku < b.sku ? -1 : 1));
    if (sorted.length <= PRODUCTS_PER_GAP) out.push(...sorted);
    else for (let i = 0; i < PRODUCTS_PER_GAP; i++) out.push(sorted[Math.floor((i * sorted.length) / PRODUCTS_PER_GAP)]);
  }
  return out;
}

// ── Prüfen (Server) ───────────────────────────────────────────────────────────

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Nur https ohne Zugangsdaten. */
export function safeHttps(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2000) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}

const cents = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 10_000_000 ? v : null);

export function sanitizeProduct(raw: unknown): PartnerProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const sku = text(o.sku, 100);
  const title = text(o.title, 140);
  const priceCents = cents(o.priceCents);
  const currency = text(o.currency, 3).toUpperCase();
  const imageUrl = safeHttps(o.imageUrl);
  const linkUrl = safeHttps(o.linkUrl);
  if (!sku || !title || !priceCents || !/^[A-Z]{3}$/.test(currency) || !imageUrl || !linkUrl || !isGapId(o.gapId)) return null;
  const old = cents(o.oldPriceCents);
  const brand = text(o.brand, 60);
  return {
    sku,
    gapId: o.gapId,
    title,
    ...(brand ? { brand } : {}),
    priceCents,
    ...(old && old > priceCents ? { oldPriceCents: old } : {}),
    currency,
    imageUrl,
    linkUrl,
    ...(o.gender === 'women' || o.gender === 'men' ? { gender: o.gender } : {}),
  };
}

export function sanitizePartner(raw: unknown, id: string): PartnerConfig | null {
  if (!raw || typeof raw !== 'object' || !/^[a-z0-9-]{2,32}$/.test(id)) return null;
  const o = raw as Record<string, unknown>;
  const name = text(o.name, 60);
  const countries = Array.isArray(o.countries) ? [...new Set(o.countries.map((c) => text(c, 9).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))] : [];
  if (!name || !countries.length) return null;
  const network = text(o.network, 40);
  const clickParam = text(o.clickParam, 30);
  return {
    id,
    name,
    countries,
    ...(network ? { network } : {}),
    ...(/^[\w-]+$/.test(clickParam) ? { clickParam } : {}),
    tryOn: o.tryOn === true,
    active: o.active !== false,
  };
}

// ── Anzeige ───────────────────────────────────────────────────────────────────

/**
 * Reihenfolge: reihum je Partner (Start wechselt täglich), innerhalb eines Partners nach Preis. Die Provision geht nicht ein.
 */
export function arrangeOffers<T extends { partnerId: string; priceCents: number }>(offers: readonly T[], day: number, limit = OFFERS_PER_GAP): T[] {
  const byPartner = new Map<string, T[]>();
  for (const o of offers) byPartner.set(o.partnerId, [...(byPartner.get(o.partnerId) ?? []), o]);
  const ids = [...byPartner.keys()].sort();
  if (!ids.length) return [];
  const start = day % ids.length;
  const queues = [...ids.slice(start), ...ids.slice(0, start)].map((id) => byPartner.get(id)!.sort((a, b) => a.priceCents - b.priceCents));
  const out: T[] = [];
  for (let i = 0; out.length < limit && queues.some((q) => q.length > i); i++) {
    for (const q of queues) if (q[i] && out.length < limit) out.push(q[i]);
  }
  return out;
}

/** Ziel-Link mit Klick-Kennung: nur das Basic, nie etwas über die Nutzerin. */
export function clickUrl(linkUrl: string, clickParam: string | null | undefined, gapId: string): string {
  if (!clickParam) return linkUrl;
  const u = new URL(linkUrl);
  u.searchParams.set(clickParam, `tuckly-${gapId}`);
  return u.toString();
}

/** Für welche Abteilung sucht dieser Schrank? undefined = beide. */
export function offerGender(type: WardrobeType | undefined): 'women' | 'men' | undefined {
  return type === 'women' || type === 'men' ? type : undefined;
}

import { parseShopFitText } from './shopFitText';
import { sanitizeShopProduct } from './shopInbox';
import type { ShopProductInfo } from './shopProduct';

/**
 * Geteilte Links (Android „Teilen → Kleiderschrank“): Adresse aus dem geteilten Text holen und die
 * Produktseite auslesen – ohne DOM, nur per Mustersuche im HTML. Die Seite ist fremder Inhalt:
 * alles läuft am Ende durch `sanitizeShopProduct`, das Bild nur als http(s)-Adresse.
 */

/**
 * Liegt die Datei im Ablageordner für geteilte Bilder? (`/add?images=` nimmt nur solche an, damit kein
 * fremder Link beliebige Dateien oder Adressen in den Schrank holt.)
 */
export function isInsideDir(uri: string, dir: string): boolean {
  if (!dir || !uri.startsWith(dir)) return false;
  const rest = uri.slice(dir.length);
  return rest.length > 0 && !rest.includes('/') && !rest.includes('\\') && !/%2f|%5c/i.test(rest) && rest !== '..' && rest !== '.';
}

/** Erste http(s)-Adresse im Text („Schau mal: https://… via App“). Satzzeichen am Ende fallen weg. */
export function extractUrl(text: string | null | undefined): string | undefined {
  if (!text) return undefined;
  const match = /https?:\/\/[^\s<>"'„“”«»]+/i.exec(text);
  if (!match) return undefined;
  let url = match[0];
  // Schließende Klammern nur abschneiden, wenn sie nicht zur Adresse gehören.
  while (/[.,;:!?)\]}]$/.test(url)) {
    const last = url[url.length - 1];
    if (last === ')' && (url.match(/\(/g)?.length ?? 0) >= (url.match(/\)/g)?.length ?? 0)) break;
    url = url.slice(0, -1);
  }
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) && parsed.hostname.includes('.') ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export interface SharedPage {
  /** Produktbild (absolut, http/https), falls die Seite eins nennt. */
  imageUrl?: string;
  product: ShopProductInfo;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', euro: '€', auml: 'ä', ouml: 'ö', uuml: 'ü', szlig: 'ß' };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (all, code: string) => {
    const lower = code.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower];
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16) || 32);
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10) || 32);
    return all;
  });
}

function clean(s: unknown): string | undefined {
  if (typeof s !== 'string') return undefined;
  const t = decodeEntities(s).replace(/\s+/g, ' ').trim();
  return t || undefined;
}

/** Attribute eines Tags (`<meta property="og:image" content="…">`) als Objekt. */
function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  return out;
}

/** Alle <meta>-Angaben (property oder name → content); die erste gewinnt. */
function metaTags(html: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const a = attributes(tag);
    const key = (a.property ?? a.name ?? a.itemprop)?.toLowerCase();
    if (key && a.content != null && !map.has(key)) map.set(key, a.content);
  }
  return map;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : v == null ? [] : [v];
}

/** Erstes schema.org-Product (auch in @graph oder als ProductGroup). */
function jsonLdProduct(html: string): Record<string, unknown> | undefined {
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const queue = asArray(JSON.parse(m[1].trim()));
      while (queue.length) {
        const node = queue.shift() as Record<string, unknown> | null;
        if (!node || typeof node !== 'object') continue;
        const type = asArray(node['@type']).map(String);
        if (type.includes('Product') || type.includes('ProductGroup')) return node;
        queue.push(...asArray(node['@graph']), ...asArray(node.mainEntity), ...asArray(node.hasVariant));
      }
    } catch {
      // kaputtes JSON-LD ignorieren
    }
  }
  return undefined;
}

function toNumber(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  // „49,99“ und „1.299,00“ wie „49.99“ und „1,299.00“
  const s = v.replace(/[^\d.,]/g, '');
  const normalized = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Bildadresse absolut machen (relativ zur Seite); nur http(s). */
function absoluteImage(src: string | undefined, pageUrl: string): string | undefined {
  if (!src) return undefined;
  try {
    const url = new URL(decodeEntities(src.trim()), pageUrl);
    return /^https?:$/.test(url.protocol) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function imageOf(v: unknown): string | undefined {
  const first = asArray(v)[0];
  if (typeof first === 'string') return first;
  if (first && typeof first === 'object') {
    const o = first as Record<string, unknown>;
    return typeof o.url === 'string' ? o.url : typeof o.contentUrl === 'string' ? o.contentUrl : undefined;
  }
  return undefined;
}

/** Liest Bild, Name, Marke und Preis aus einer Produktseite (Open Graph, JSON-LD, product:price). */
export function parseSharedPage(html: string, url: string): SharedPage {
  const meta = metaTags(html);
  const ld = jsonLdProduct(html);
  const offers = asArray(ld?.offers)[0] as Record<string, unknown> | undefined;
  const brandRaw = ld?.brand;
  const ldBrand = typeof brandRaw === 'string' ? brandRaw : (brandRaw as Record<string, unknown> | undefined)?.name;
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];

  const name = clean(ld?.name) ?? clean(meta.get('og:title')) ?? clean(titleTag);
  const price =
    toNumber(offers?.price) ??
    toNumber(offers?.lowPrice) ??
    toNumber(meta.get('product:price:amount')) ??
    toNumber(meta.get('og:price:amount'));
  const currency = clean(offers?.priceCurrency) ?? clean(meta.get('product:price:currency')) ?? clean(meta.get('og:price:currency'));
  const description = clean(ld?.description) ?? clean(meta.get('og:description')) ?? clean(meta.get('description'));
  const fit = parseShopFitText([name, description].filter(Boolean).join('\n'));
  const hasFit = fit.cut || fit.sizeAdvice || fit.modelHeightCm || fit.modelSize || fit.notes.length;

  const product = sanitizeShopProduct({
    name,
    brand: clean(ldBrand) ?? clean(meta.get('product:brand')) ?? clean(meta.get('og:brand')),
    url,
    price,
    currency,
    colors: clean(ld?.color) ? [clean(ld?.color)] : undefined,
    material: clean(ld?.material),
    fit: hasFit ? { ...fit, notes: fit.notes.length ? fit.notes : undefined } : undefined,
  });
  const imageUrl =
    absoluteImage(meta.get('og:image:secure_url') ?? meta.get('og:image'), url) ??
    absoluteImage(imageOf(ld?.image), url) ??
    absoluteImage(meta.get('twitter:image'), url);
  return { imageUrl, product };
}

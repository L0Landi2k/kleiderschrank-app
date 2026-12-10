import { MAX_MAIL_IMAGES, MAX_MAIL_LINKS } from '../../src/domain/mailImport';

/**
 * Bestellmail für die KI aufbereiten: HTML zu kurzem Text, Bilder und Links nummeriert
 * ([img N], [link N]), damit die KI nur Nummern zurückgibt und nie selbst Adressen nennt.
 * Persönliche Angaben (Mail-Adressen, Telefonnummern, IBAN) fliegen vorher raus.
 */

/** Höchstlänge des Textes für die KI (ca. 10–12 k Tokens). */
export const MAX_TEXT_CHARS = 40_000;

export interface PreparedMail {
  text: string;
  /** Index i = [img i+1]: http(s)- oder cid:-Adresse. */
  images: string[];
  /** Index i = [link i+1]. */
  links: string[];
  /** Rohdaten aus <script type="application/ld+json"> (vor dem Entfernen der Skripte gelesen). */
  jsonLd: unknown[];
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  euro: '€',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  eacute: 'é',
  egrave: 'è',
  middot: '·',
  ndash: '–',
  mdash: '—',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
  zwnj: '',
  zwj: '',
  shy: '',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    }
    return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m;
  });
}

const attr = (tag: string, name: string): string | undefined => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decodeEntities(m[2] ?? m[3] ?? m[4] ?? '').trim() : undefined;
};

/** Logos, Zählpixel, Social-Media- und App-Store-Symbole sind nie Produktbilder. */
const NOT_PRODUCT = /pixel|spacer|tracking|track\.|beacon|open\.gif|logo|facebook|instagram|twitter|pinterest|youtube|tiktok|linkedin|social|icon|badge|app-?store|google-?play|blank\.|transparent|divider|banner|header|footer|rating|star/i;

function isProductImage(src: string, tag: string): boolean {
  const w = Number(attr(tag, 'width') ?? Number.NaN);
  const h = Number(attr(tag, 'height') ?? Number.NaN);
  if ((Number.isFinite(w) && w <= 2) || (Number.isFinite(h) && h <= 2)) return false;
  const style = attr(tag, 'style') ?? '';
  if (/display\s*:\s*none|width\s*:\s*[0-2]px|height\s*:\s*[0-2]px/i.test(style)) return false;
  if (/^cid:/i.test(src)) return true;
  if (!/^https?:\/\//i.test(src)) return false;
  return !NOT_PRODUCT.test(src.replace(/[?#].*$/, '')) && !NOT_PRODUCT.test(attr(tag, 'alt') ?? '');
}

/** Zeilen mit persönlichen Angaben (Adresse der Nutzerin, Telefon, Konto) weglassen. */
const PERSONAL = [
  /[\w.+-]+@[\w-]+\.[\w.-]+/, // Mail-Adresse
  /(\+|00)\d{2}[\s/-]?\d[\d\s/-]{6,}/, // Telefon international
  /\b0\d{2,5}[\s/-]?\d{3,}[\s/-]?\d*\b.*\b(tel|fon|phone|mobil)/i,
  /\b(tel|telefon|phone|mobil|handy)\b\.?\s*:?\s*[+\d(][\d\s()/-]{6,}/i,
  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}/, // IBAN
  /\b(iban|bic|kontonummer|blz)\b/i,
  /(liefer|rechnungs|versand)adresse|anschrift/i,
  // Anrede mit Namen („Hallo Anna,“, „Liebe Frau Muster“, „Sehr geehrter Herr …“, „Hi Anna!“)
  /^(hallo|liebe[rs]?|liebe\/r|sehr geehrte[rs]?|guten (tag|morgen|abend)|dear|moin|servus)\b.{0,60}$/i,
  /^(hi|hey|hello)\b[^|]{0,50}[,!]$/i,
  /\b\d{5}\s+[A-ZÄÖÜ][a-zäöüß]+/, // PLZ + Ort
  /[a-zäöüß](straße|strasse|str\.|weg|allee|platz|gasse|ring|damm)\s*\d+/i, // Straße + Hausnummer
];

export function prepareMail(html: string | undefined, text: string | undefined): PreparedMail {
  const images: string[] = [];
  const links: string[] = [];
  const jsonLd: unknown[] = [];
  let body: string;
  if (html && html.trim()) {
    let h = html;
    for (const m of h.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        jsonLd.push(JSON.parse(decodeEntities(m[1].trim())));
      } catch {
        // kaputtes JSON-LD ignorieren
      }
    }
    h = h
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<head[\s>][\s\S]*?<\/head>/gi, ' ')
      .replace(/<(style|script|noscript|title)[\s>][\s\S]*?<\/\1>/gi, ' ');
    h = h.replace(/<img\b[^>]*>/gi, (tag) => {
      const src = attr(tag, 'src') ?? '';
      if (!src || !isProductImage(src, tag) || images.length >= MAX_MAIL_IMAGES) return ' ';
      let n = images.indexOf(src) + 1;
      if (!n) n = images.push(src);
      const alt = attr(tag, 'alt');
      return ` [img ${n}]${alt ? ` ${alt.slice(0, 80)}` : ''} `;
    });
    h = h.replace(/<a\b([^>]*)>/gi, (tag) => {
      const href = attr(tag, 'href') ?? '';
      if (!/^https?:\/\//i.test(href) || links.length >= MAX_MAIL_LINKS) return ' ';
      let n = links.indexOf(href) + 1;
      if (!n) n = links.push(href);
      return ` [link ${n}] `;
    });
    h = h
      .replace(/<(br|hr)\b[^>]*>/gi, '\n')
      .replace(/<\/(p|div|tr|li|h[1-6]|table|tbody|thead|section|article|header|footer|blockquote)>/gi, '\n')
      .replace(/<\/(td|th)>/gi, ' | ')
      .replace(/<[^>]+>/g, ' ');
    body = decodeEntities(h);
  } else {
    // Nur Text: Adressen in spitzen Klammern („<https://…>“) als Link nummerieren.
    body = (text ?? '').replace(/<?(https?:\/\/[^\s>]+)>?/g, (_m, href: string) => {
      if (links.length >= MAX_MAIL_LINKS) return ' ';
      let n = links.indexOf(href) + 1;
      if (!n) n = links.push(href);
      return ` [link ${n}] `;
    });
  }
  const lines = body
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').replace(/(\s*\|\s*)+/g, ' | ').replace(/^[\s|]+|[\s|]+$/g, ''))
    .filter((l) => l && !PERSONAL.some((re) => re.test(l)));
  // Doppelte Leerzeilen und unmittelbar wiederholte Zeilen entfallen.
  const out: string[] = [];
  for (const l of lines) if (out[out.length - 1] !== l) out.push(l);
  let joined = out.join('\n');
  if (joined.length > MAX_TEXT_CHARS) joined = joined.slice(0, MAX_TEXT_CHARS);
  return { text: joined, images, links, jsonLd };
}

/**
 * Gmail-Weiterleitung einrichten: Bestätigungsmail von Google mit Code.
 * `from`: alle bekannten Absender (Umschlag und Kopfzeile „From“) – der Umschlag ist bei Google oft eine Bounce-Adresse.
 */
export function gmailVerification(from: string | readonly string[], subject: string, text: string): { code: string | null } | null {
  const senders = typeof from === 'string' ? [from] : from;
  if (!senders.some((f) => /forwarding-noreply(\+[^@\s]*)?@google\.com/i.test(f))) return null;
  const m = subject.match(/\(#(\d{6,12})\)/) ?? text.match(/(?:confirmation code|best[äa]tigungscode)\D{0,20}(\d{6,12})/i);
  return { code: m ? m[1] : null };
}

// ── JSON-LD (schema.org Order) ─────────────────────────────────────────────────

export interface JsonLdOrder {
  shop?: string;
  orderedAt?: string;
  items: (Record<string, unknown> & { imageUrl?: string })[];
}

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const typeOf = (o: Record<string, unknown>) => asArray(o['@type']).map(String);
const text = (v: unknown): string | undefined => {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object' && typeof (v as Record<string, unknown>).name === 'string') return (v as Record<string, unknown>).name as string;
  return undefined;
};
const firstUrl = (v: unknown): string | undefined => {
  for (const x of asArray(v)) {
    if (typeof x === 'string') return x;
    if (x && typeof x === 'object' && typeof (x as Record<string, unknown>).url === 'string') return (x as Record<string, unknown>).url as string;
  }
  return undefined;
};

/** Bestellung aus schema.org-Daten (manche Shops liefern sie für Gmail mit). */
export function orderFromJsonLd(data: unknown[]): JsonLdOrder | null {
  const nodes: Record<string, unknown>[] = [];
  const walk = (v: unknown) => {
    for (const x of asArray(v)) {
      if (!x || typeof x !== 'object') continue;
      const o = x as Record<string, unknown>;
      nodes.push(o);
      if (o['@graph']) walk(o['@graph']);
    }
  };
  walk(data);
  const order = nodes.find((o) => typeOf(o).includes('Order'));
  if (!order) return null;
  const items: JsonLdOrder['items'] = [];
  const push = (product: unknown, offer: Record<string, unknown>, quantity: unknown) => {
    if (!product || typeof product !== 'object') return;
    const p = product as Record<string, unknown>;
    const price = Number(offer.price ?? (p.offers as Record<string, unknown> | undefined)?.price);
    items.push({
      name: text(p.name),
      brand: text(p.brand),
      color: text(p.color),
      size: text(p.size),
      url: typeof p.url === 'string' ? p.url : undefined,
      price: Number.isFinite(price) ? price : undefined,
      currency: typeof offer.priceCurrency === 'string' ? offer.priceCurrency : undefined,
      quantity: Number(quantity) || undefined,
      imageUrl: firstUrl(p.image),
    });
  };
  for (const oi of asArray(order.orderedItem)) {
    if (!oi || typeof oi !== 'object') continue;
    const o = oi as Record<string, unknown>;
    if (typeOf(o).includes('OrderItem')) push(o.orderedItem, o, o.orderQuantity);
    else push(o, {}, undefined);
  }
  if (!items.length) {
    for (const offer of asArray(order.acceptedOffer)) {
      if (!offer || typeof offer !== 'object') continue;
      const o = offer as Record<string, unknown>;
      push(o.itemOffered, o, (o.eligibleQuantity as Record<string, unknown> | undefined)?.value);
    }
  }
  const date = typeof order.orderDate === 'string' ? order.orderDate.slice(0, 10) : undefined;
  return items.length ? { shop: text(order.merchant) ?? text(order.seller), orderedAt: date, items } : null;
}

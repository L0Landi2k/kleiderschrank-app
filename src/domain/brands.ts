import type { Garment } from './types';

/**
 * Marken: Vorschläge beim Eintragen (eigene Marken zuerst, dann bekannte) und die Liste,
 * die die Erkennung als Hinweis bekommt. Schreibweise wie die Marke sich selbst schreibt.
 */
export const POPULAR_BRANDS = [
  // Fast Fashion und Mittelklasse
  'H&M', 'Zara', 'Mango', 'Primark', 'C&A', 'Shein', 'Bershka', 'Pull&Bear', 'Stradivarius', 'Massimo Dutti', 'COS', '& Other Stories',
  'Arket', 'Weekday', 'Uniqlo', 'Gap', 'Esprit', 's.Oliver', 'Tom Tailor', 'Street One', 'Cecil', 'Opus', 'Comma', 'Marc O’Polo',
  'Only', 'Vero Moda', 'Jack & Jones', 'Selected Homme', 'Selected Femme', 'Only & Sons', 'Reserved', 'New Yorker', 'Orsay', 'Takko',
  'Kiabi', 'Benetton', 'Bonita', 'Gerry Weber', 'Betty Barclay', 'Hallhuber', 'Edc', 'Review', 'Superdry', 'Abercrombie & Fitch',
  'Hollister', 'American Eagle', 'Urban Outfitters', 'Asos', 'About You', 'Monki', 'Mavi', 'Pepe Jeans', 'Levi’s', 'Wrangler', 'Lee',
  'Diesel', 'G-Star Raw', 'Replay', 'Camel Active', 'Brax', 'Mac', 'Alberto', 'Pierre Cardin', 'Bugatti', 'Olymp', 'Eterna', 'Seidensticker',
  'Charles Tyrwhitt', 'Profuomo', 'Mr Marvis', 'Scotch & Soda', 'Tommy Hilfiger', 'Tommy Jeans', 'Calvin Klein', 'Lacoste', 'Fred Perry',
  'Gant', 'Polo Ralph Lauren', 'Ralph Lauren', 'Boss', 'Hugo', 'Strellson', 'Drykorn', 'Closed', 'Armedangels', 'Jan ’n June', 'Hessnatur',
  'Paul Hunter', 'Revolution', 'Deeluxe', 'Bonnie & Clyde', 'Pull & Bear', 'Carhartt WIP', 'Dickies', 'Napapijri', 'Timberland',
  // Premium und Luxus
  'Sandro', 'Maje', 'Claudie Pierlot', 'The Kooples', 'Ba&sh', 'Reiss', 'Ted Baker', 'Hobbs', 'Whistles', 'Max Mara', 'Weekend Max Mara',
  'Marc Cain', 'Riani', 'Windsor', 'Joop!', 'Michael Kors', 'Guess', 'Liu Jo', 'Patrizia Pepe', 'Twinset', 'Pinko', 'Massimo Dutti',
  'Burberry', 'Gucci', 'Prada', 'Miu Miu', 'Louis Vuitton', 'Chanel', 'Dior', 'Saint Laurent', 'Celine', 'Loewe', 'Bottega Veneta',
  'Balenciaga', 'Valentino', 'Versace', 'Fendi', 'Hermès', 'Moncler', 'Stone Island', 'Canada Goose', 'Barbour', 'Acne Studios',
  'Isabel Marant', 'Ganni', 'Jacquemus', 'Moschino', 'Dolce & Gabbana', 'Armani', 'Emporio Armani', 'Tod’s', 'Longchamp', 'Coach', 'Kate Spade',
  // Sport und Schuhe
  'Nike', 'Adidas', 'Puma', 'Reebok', 'New Balance', 'Asics', 'Vans', 'Converse', 'Fila', 'Champion', 'Under Armour', 'The North Face',
  'Patagonia', 'Columbia', 'Jack Wolfskin', 'Salomon', 'On', 'Hoka', 'Birkenstock', 'Dr. Martens', 'Ugg', 'Veja', 'Tamaris', 'Gabor',
  'Rieker', 'Ecco', 'Geox', 'Clarks', 'Skechers', 'Lloyd', 'Marco Tozzi', 'Paul Green', 'Kennel & Schmenger', 'Esprit', 'Deichmann',
  // Schmuck und Uhren
  'Pandora', 'Thomas Sabo', 'Swarovski', 'Tiffany & Co.', 'Cartier', 'Rolex', 'Omega', 'Tissot', 'Fossil', 'Daniel Wellington', 'Paul Hewitt',
] as const;

const unique = [...new Set<string>(POPULAR_BRANDS)];

/** Vergleichswert: klein, ohne Akzente, Apostrophe, Leer- und Sonderzeichen. */
export function brandKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

/** Marken im Schrank, häufigste zuerst (gleich oft: alphabetisch). */
export function wardrobeBrands(garments: readonly Pick<Garment, 'brand'>[]): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const g of garments) {
    const name = g.brand?.trim();
    if (!name) continue;
    const key = brandKey(name);
    if (!key) continue;
    const entry = counts.get(key);
    if (entry) entry.n++;
    else counts.set(key, { name, n: 1 });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((e) => e.name);
}

/**
 * Vorschläge beim Tippen: eigene Marken vor bekannten, Wortanfang vor Treffer im Wort.
 * Leere Eingabe: nur eigene Marken (die meistgenutzten).
 */
export function brandSuggestions(query: string, own: readonly string[], limit = 6): string[] {
  const q = brandKey(query);
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (name: string) => {
    const key = brandKey(name);
    if (!key || seen.has(key) || key === q) return;
    seen.add(key);
    out.push(name);
  };
  if (!q) {
    own.slice(0, limit).forEach(add);
    return out;
  }
  const starts = (name: string) => brandKey(name).startsWith(q) || name.toLowerCase().split(/[\s&.'’-]+/).some((w) => brandKey(w).startsWith(q));
  const contains = (name: string) => brandKey(name).includes(q);
  for (const test of [starts, contains]) {
    for (const name of own) if (test(name)) add(name);
    for (const name of unique) if (test(name)) add(name);
  }
  return out.slice(0, limit);
}

/** Bekannte Schreibweise einer Marke (eigene zuerst), sonst die Eingabe, getrimmt. */
export function canonicalBrand(text: string, own: readonly string[] = []): string {
  const key = brandKey(text);
  if (!key) return text.trim();
  return own.find((b) => brandKey(b) === key) ?? unique.find((b) => brandKey(b) === key) ?? text.trim();
}

/** Hinweis für die Erkennung: bis zu `limit` Marken aus dem Schrank (Kommaliste, gekürzt). */
export function brandHintLine(garments: readonly Pick<Garment, 'brand'>[], limit = 40): string {
  return wardrobeBrands(garments)
    .slice(0, limit)
    .map((b) => b.replace(/[\n,]/g, ' ').slice(0, 40))
    .join(', ');
}

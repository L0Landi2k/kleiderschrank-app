/**
 * Übersetzung der Oberfläche. Quelltext ist Deutsch und dient zugleich als Schlüssel:
 * `t('Speichern')`, `t('Noch {n} Teile', { n })`, `tp(count, 'Ein Teil', '{count} Teile')`.
 *
 * Bewusst ohne React/Expo, damit Domäne und Server (`server/`) dieselben Dateien nutzen können.
 * Ohne geladene Kataloge (Server, Jest) kommt immer der deutsche Text zurück.
 * Die Sprache steht für die ganze Laufzeit fest (Wechsel = Neustart), deshalb dürfen auch
 * Modul-Konstanten `t()` aufrufen – `src/i18n/setup` läuft vor allen anderen Modulen (`index.ts`).
 */

export const LANGUAGES = ['de', 'en', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'tr'] as const;
export type Language = (typeof LANGUAGES)[number];

/** Eigenname je Sprache, für die Auswahl im Profil (nicht übersetzen). */
export const LANGUAGE_NAME: Record<Language, string> = {
  de: 'Deutsch',
  en: 'English',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
  nl: 'Nederlands',
  pl: 'Polski',
  pt: 'Português',
  tr: 'Türkçe',
};

/** Englischer Name je Sprache, für Anweisungen an die KI. */
export const LANGUAGE_NAME_EN: Record<Language, string> = {
  de: 'German',
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  it: 'Italian',
  nl: 'Dutch',
  pl: 'Polish',
  pt: 'Portuguese',
  tr: 'Turkish',
};

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
export type CatalogEntry = string | Partial<Record<PluralCategory, string>>;
export type Catalog = Record<string, CatalogEntry>;

/** Trennt Einzahl und Mehrzahl im Schlüssel von `tp()`. */
export const PLURAL_SEPARATOR = ' ‖ ';

let current: Language = 'de';
let regionTag: string | null = null;
const catalogs: Partial<Record<Language, Catalog>> = {};

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

/** Erste unterstützte Sprache aus einer Liste von Gebietsschemas (z. B. „pt-BR“), sonst Englisch. */
export function pickLanguage(locales: readonly string[]): Language {
  for (const tag of locales) {
    const base = tag.toLowerCase().split(/[-_]/)[0];
    if (isLanguage(base)) return base;
  }
  return 'en';
}

export function setLanguage(language: Language, locale?: string): void {
  current = language;
  regionTag = locale && locale.toLowerCase().startsWith(language) ? locale : null;
}

export function registerCatalog(language: Language, catalog: Catalog): void {
  catalogs[language] = catalog;
}

export function language(): Language {
  return current;
}

/** BCP-47-Tag für `Intl`/`toLocale…`, z. B. „de-DE“ oder das Gerätegebiet („en-GB“). */
export function locale(): string {
  if (regionTag) return regionTag;
  const fallback: Record<Language, string> = {
    de: 'de-DE',
    en: 'en-GB',
    fr: 'fr-FR',
    es: 'es-ES',
    it: 'it-IT',
    nl: 'nl-NL',
    pl: 'pl-PL',
    pt: 'pt-PT',
    tr: 'tr-TR',
  };
  return fallback[current];
}

type Params = Record<string, string | number | null | undefined>;

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}

function lookup(key: string): CatalogEntry | undefined {
  if (current === 'de') return undefined;
  return catalogs[current]?.[key] ?? (current !== 'en' ? catalogs.en?.[key] : undefined);
}

/** Übersetzt einen deutschen UI-Text; `{name}` wird aus `params` ersetzt. */
export function t(source: string, params?: Params): string {
  const entry = lookup(source);
  const text = typeof entry === 'string' ? entry : source;
  return fill(text, params);
}

/** Pluralregeln der unterstützten Sprachen (Hermes hat kein verlässliches Intl.PluralRules). */
export function pluralCategory(lang: Language, n: number): PluralCategory {
  const abs = Math.abs(n);
  const int = Number.isInteger(abs);
  switch (lang) {
    case 'fr':
    case 'pt':
      return abs < 2 ? 'one' : 'other';
    case 'pl': {
      if (!int) return 'other';
      if (abs === 1) return 'one';
      const m10 = abs % 10;
      const m100 = abs % 100;
      if (m10 >= 2 && m10 <= 4 && !(m100 >= 12 && m100 <= 14)) return 'few';
      return 'many';
    }
    default:
      return abs === 1 ? 'one' : 'other';
  }
}

/**
 * Einzahl/Mehrzahl: `tp(n, 'Ein Teil', '{count} Teile')`. `{count}` ist immer gesetzt.
 * Kataloge speichern je Sprache die nötigen Formen (Polnisch: one/few/many).
 */
export function tp(count: number, one: string, other: string, params?: Params): string {
  const all = { count, ...params };
  const entry = lookup(one + PLURAL_SEPARATOR + other);
  if (entry && typeof entry === 'object') {
    const cat = pluralCategory(current, count);
    const text = entry[cat] ?? entry.other ?? entry.one;
    if (text) return fill(text, all);
  }
  const lang = entry ? current : 'de';
  return fill(pluralCategory(lang, count) === 'one' ? one : other, all);
}

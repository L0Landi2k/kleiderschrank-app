import { catalogs } from './catalogs';
import { isLanguage, LANGUAGES, pickLanguage, registerCatalog, setLanguage } from './index';

/** Bevorzugte Sprachen des Geräts bzw. Browsers, ohne natives Zusatzmodul. */
export function deviceLocales(): string[] {
  const out: string[] = [];
  const nav = (globalThis as { navigator?: { languages?: readonly string[]; language?: string } }).navigator;
  if (nav?.languages?.length) out.push(...nav.languages);
  else if (nav?.language) out.push(nav.language);
  try {
    out.push(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    // Intl fehlt: Englisch als Rückfall.
  }
  return out.filter((x): x is string => typeof x === 'string' && x.length > 0);
}

export function applyDetectedLanguage(choice: string | null): void {
  for (const lang of LANGUAGES) if (lang !== 'de') registerCatalog(lang, catalogs[lang]);
  const locales = deviceLocales();
  if (isLanguage(choice)) {
    setLanguage(choice, locales.find((l) => l.toLowerCase().startsWith(choice)));
    return;
  }
  const lang = pickLanguage(locales);
  setLanguage(lang, locales.find((l) => l.toLowerCase().startsWith(lang)));
}

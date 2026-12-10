// Erzeugt von tools/i18n/translate.mjs – Kataloge je Sprache (Schlüssel = deutscher Quelltext).
import type { Catalog, Language } from './index';

import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import it from './locales/it.json';
import nl from './locales/nl.json';
import pl from './locales/pl.json';
import pt from './locales/pt.json';
import tr from './locales/tr.json';

export const catalogs: Record<Exclude<Language, 'de'>, Catalog> = { en, fr, es, it, nl, pl, pt, tr };

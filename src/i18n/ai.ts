import { language, LANGUAGE_NAME_EN } from './index';

/**
 * Zusatz für System-Prompts: Die Prompts sind deutsch, Texte für die Nutzerin sollen aber in der
 * App-Sprache kommen. Leer bei Deutsch, damit sich für deutsche Nutzer nichts ändert (Prompt-Cache).
 * `keepGerman` nennt Felder, die intern bleiben (z. B. `subcategory` für Abgleich und Preis-Cache).
 */
export function aiLanguageNote(keepGerman: readonly string[] = []): string {
  const lang = language();
  if (lang === 'de') return '';
  const name = LANGUAGE_NAME_EN[lang];
  const keep = keepGerman.length ? ` Exception: keep the fields ${keepGerman.join(', ')} in German as described above (they are used internally).` : '';
  return `\n\nLANGUAGE: The user reads the app in ${name}. Write every human-readable text meant for the user (names, descriptions, tags, notes, reasons, answers) in ${name}, even where the instructions above say German. Enum values, ids and keys stay exactly as specified.${keep}`;
}

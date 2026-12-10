/** Web-Variante von `setup.ts`: Wahl im localStorage. */
import { applyDetectedLanguage } from './detect';

const KEY = 'app-language';

function readChoice(): string | null {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

export function saveLanguageChoice(choice: string): void {
  try {
    globalThis.localStorage?.setItem(KEY, choice);
  } catch {
    // Ohne Speicher bleibt es bei der Browsersprache.
  }
}

export function storedLanguageChoice(): string {
  return readChoice() ?? '';
}

applyDetectedLanguage(readChoice());

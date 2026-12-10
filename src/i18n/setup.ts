/**
 * Läuft als erstes Modul der App (`index.ts`): Kataloge laden und Sprache festlegen,
 * bevor irgendein Modul `t()` aufruft. Wahl im Profil liegt in einer kleinen Datei,
 * weil sie hier synchron gelesen werden muss (AsyncStorage ist asynchron).
 */
import { File, Paths } from 'expo-file-system';

import { applyDetectedLanguage } from './detect';

const FILE_NAME = 'app-language.txt';

function readChoice(): string | null {
  try {
    const file = new File(Paths.document, FILE_NAME);
    return file.exists ? file.textSync().trim() : null;
  } catch {
    return null;
  }
}

/** Speichert die Wahl ('' = Gerätesprache). Wirkt nach dem Neustart. */
export function saveLanguageChoice(choice: string): void {
  try {
    const file = new File(Paths.document, FILE_NAME);
    if (!file.exists) file.create();
    file.write(choice);
  } catch {
    // Ohne Datei bleibt es bei der Gerätesprache.
  }
}

export function storedLanguageChoice(): string {
  return readChoice() ?? '';
}

applyDetectedLanguage(readChoice());

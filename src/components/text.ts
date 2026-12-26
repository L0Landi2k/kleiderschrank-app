/** Erster Buchstabe groß: für Wörter und Monatsnamen, die in manchen Sprachen klein stehen, am Satzanfang. */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

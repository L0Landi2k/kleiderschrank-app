import type { StylingPlan } from './styling';

/**
 * Prüfung der Anprobe „Drüber getragen“ (App **und** Server).
 *
 * Das Bildmodell steckt ein Oberteil manchmal trotzdem in die Hose (vor allem T-Shirt oder Bluse mit enger Jeans).
 * Deshalb schaut ein Textmodell von Google einmal auf den Taillen-Ausschnitt; ist der Bund zu sehen, wird das Foto
 * genau einmal neu erzeugt, ohne dass es vom Kontingent abgeht. Google statt Claude, weil Bilder des persönlichen
 * Modells laut Einwilligung nur an Google gehen.
 * Labor 26.12.2026 (92 Bilder): 91 richtig beurteilt; die Lite-Modelle übersahen die Hälfte der Fehler.
 */

/** Festes Modell der Prüfung (Server erzwingt es, Kosten sind damit planbar: rund 0,2 ct je Foto). */
export const TRY_ON_CHECK_MODEL = 'gemini-3.8-flash';
/** Obergrenze der Antwort samt Denken (Server erzwingt sie). */
export const TRY_ON_CHECK_MAX_TOKENS = 1500;

/** Taillen-Ausschnitt des Ganzkörperfotos (Anteile von Breite und Höhe): Auf dem ganzen Bild übersieht das Modell den Bund. */
export const WAIST_CROP = { x0: 0.22, y0: 0.36, x1: 0.78, y1: 0.64 } as const;

export const TRY_ON_CHECK_PROMPT = [
  'This is the waist area of a person wearing a top and trousers or a skirt. Trousers have a waistband with a button and fly just below it, belt loops and front pocket openings.',
  'First describe what is visible at the center front, directly where the top meets the trousers. Then answer: can you see any part of the waistband, the button or the belt loops (even if the hem hangs out at the sides)?',
].join('\n');

/** Antwortformat der Prüfung (Gemini `responseSchema`). */
export const TRY_ON_CHECK_SCHEMA = {
  type: 'OBJECT',
  properties: { center: { type: 'STRING' }, waistband_visible: { type: 'BOOLEAN' } },
  required: ['center', 'waistband_visible'],
  propertyOrdering: ['center', 'waistband_visible'],
} as const;

/** Geprüft wird nur „drüber“: Dort passieren die Fehler. Kurze Oberteile zeigen den Bund zu Recht, geschlossene Sakkos verdecken ihn. */
export function shouldCheckWaist(plan: StylingPlan): boolean {
  return plan.tuck === 'out' && !plan.cropped && plan.outerwear !== 'closed';
}

/** true = Bund sichtbar, also falsch gesteckt. Unklare Antwort = null (dann bleibt das Bild, wie es ist). */
export function waistbandVisible(answer: string): boolean | null {
  try {
    const value = (JSON.parse(answer) as { waistband_visible?: unknown } | null)?.waistband_visible;
    return typeof value === 'boolean' ? value : null;
  } catch {
    return null;
  }
}

/** So viele kostenlose Neuversuche sind bei `tryOns` Anproben höchstens möglich (Missbrauchsschutz; üblich sind unter 20 %). */
export function maxTryOnRedos(tryOns: number): number {
  return Math.ceil(tryOns / 2) + 1;
}

import type { StylingPlan } from './styling';

/**
 * Prüfung der Anprobe „Drüber getragen“ (App **und** Server).
 *
 * Das Bildmodell steckt ein Oberteil manchmal trotzdem in die Hose (vor allem T-Shirt oder Bluse mit enger Jeans).
 * Deshalb schaut ein Textmodell von Google einmal auf den Taillen-Ausschnitt; ist der Bund zu sehen, wird im Foto
 * genau einmal der Saum korrigiert, ohne dass es vom Kontingent abgeht. Google statt Claude, weil Bilder des persönlichen
 * Modells laut Einwilligung nur an Google gehen.
 * Labor 26.12.2026 (92 Bilder): 89 richtig beurteilt; die Lite-Modelle übersahen die Hälfte der Fehler.
 * Ganz neu erzeugen wiederholte den Fehler bei denselben Teilen; nur den Saum zu ändern gelang bei 3 von 3 Bildern.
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

/** Korrektur im fertigen Foto: nur der Saum ändert sich, Person und übrige Teile bleiben. */
export const HEM_FIX_PROMPT = [
  'Edit this photo. The top is worn over the trousers or skirt, but its hem is wrongly bunched up at the waist and shows the waistband.',
  "Change only the hem of the top: let it hang straight down all around, loose and untucked, ending at hip level, a hand's width below the waistband. The front hem is one continuous, even line in front of the trousers or skirt. Waistband, button, belt loops and the top of the fly are completely covered by the fabric of the top.",
  'Keep everything else exactly the same: person, face, hair, pose, hands, jacket, trousers or skirt, shoes, colors, fabric, light, background and framing.',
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

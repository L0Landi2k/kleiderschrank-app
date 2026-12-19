import type { Category } from './types';

/**
 * Prüfung der einmaligen Anpassung eines Teils ans Studio-Modell.
 *
 * Die Bild-KI trifft das Teil meist gut, verändert aber manchmal Schnitt oder Länge
 * (Stiefel zu kurz, Knopfleiste erfunden, Hose zu lang). Weil die Ebene danach in jedem
 * Outfit steckt, prüft Claude das angezogene Bild einmal gegen das Produktfoto; bei einem
 * echten Fehler wird das Teil genau einmal mit einer Korrektur neu angezogen.
 * Kosten je Teil: Prüfung immer (~1,5 ct), Neuanpassung nur bei Fehlern (~8 ct, im Labor 3 von 15 Teilen).
 */

/** Festes Modell der Prüfung (Server erzwingt es, Kosten sind damit planbar). */
export const FIT_CHECK_MODEL = 'claude-sonnet-5-5';
/** Obergrenze der Antwortlänge (Server erzwingt sie). */
export const FIT_CHECK_MAX_TOKENS = 1200;

/** Höchstens so viele Mängel fließen in die Korrektur (der Rest ist meist Kleinkram). */
const MAX_ISSUES = 3;
const MAX_FIX_CHARS = 240;

export type FitIssueAspect = 'length' | 'shape' | 'details' | 'color' | 'pattern' | 'extra';

export interface FitIssue {
  aspect: FitIssueAspect;
  /** Englische Anweisung für die Bild-KI, z. B. „knee-high boots: the shaft reaches just below the knee“. */
  fix: string;
}

export interface FitCheckResult {
  /** true = Anpassung trifft das Teil (kleine Abweichungen bei Falten/Licht sind normal). */
  ok: boolean;
  issues: FitIssue[];
}

/**
 * Prüfen nur dort, wo ein Fehler sichtbar wäre und eine Neuanpassung hilft (Schmuck ist zu klein), und nur am
 * eingebauten Modell: Bilder des persönlichen Modells gehen laut Einwilligung nur an Google, nicht an Claude.
 */
export function shouldCheckFit(category: Category, side: 'front' | 'back', personalModel: boolean): boolean {
  return side === 'front' && category !== 'jewelry' && !personalModel;
}

/** Wonach je Kategorie besonders geschaut wird (häufige Fehler der Bild-KI aus dem Labor). */
const FOCUS: Record<Category, string> = {
  tops: 'neckline and collar shape, buttons or placket (present or not), sleeve length, hem length, fabric pattern',
  bottoms: 'leg length (full length, ankle length or cropped), leg width, waistband type (elastic, belt loops, tab), pockets',
  dresses: 'hem length, neckline, sleeve length, silhouette, pattern',
  outerwear: 'length, collar and lapels, closures, pockets, sleeve length, trims',
  shoes: 'shaft height of boots (ankle, calf or knee high), heel type and height, toe shape, colour of sole',
  bags: 'shape, size relative to the body, strap or handles, hardware',
  jewelry: 'shape and size',
  accessories: 'shape and size',
};

/** System-Prompt der Prüfung (Englisch: Ergebnis geht als Anweisung an die Bild-KI, nie an die Nutzerin). */
export function fitCheckSystem(category: Category): string {
  return [
    'You check AI-generated try-on images for a wardrobe app.',
    'Image 1 is the product photo of one garment. Image 2 shows a model wearing what should be exactly this garment.',
    'Decide whether image 2 shows the SAME item. Report only clear, visible differences that a shopper would notice:',
    `especially ${FOCUS[category]}.`,
    'Ignore normal differences: folds, lighting, slight colour shift from lighting, perspective, how the fabric drapes on a body, the rest of the outfit.',
    'If image 1 itself is damaged (cut-out holes, blotches), do not report what image 2 copied from that damage.',
    'Do report parts that do not belong to the garment, such as a care label, hanger or dark mannequin neck copied from image 1.',
    'For each real difference write one short English instruction for the image generator that describes the correct look of the item (not what was wrong).',
    'When in doubt, answer ok.',
  ].join('\n');
}

/** Antwort der KI absichern (Länge, Anzahl, Zeilenumbrüche) – sie geht als Text in den nächsten Bild-Prompt. */
export function sanitizeFitCheck(raw: unknown): FitCheckResult {
  const r = (raw ?? {}) as { ok?: unknown; issues?: unknown };
  const issues = (Array.isArray(r.issues) ? r.issues : [])
    .map((i) => (i ?? {}) as { aspect?: unknown; fix?: unknown })
    .filter((i) => typeof i.fix === 'string' && i.fix.trim().length > 3)
    .slice(0, MAX_ISSUES)
    .map((i) => ({
      aspect: (['length', 'shape', 'details', 'color', 'pattern', 'extra'].includes(String(i.aspect)) ? i.aspect : 'details') as FitIssueAspect,
      fix: String(i.fix).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_FIX_CHARS),
    }));
  return { ok: r.ok !== false || !issues.length, issues: r.ok === false ? issues : [] };
}

/** Korrektur für die Neuanpassung (Anhang an den Anpass-Prompt), oder null, wenn nichts zu tun ist. */
export function fitCorrection(result: FitCheckResult | null | undefined): string | null {
  if (!result || result.ok || !result.issues.length) return null;
  return [
    'Correction from a quality check of a previous attempt. Match these design details of image 2, while she still wears it naturally on her body (no flat product-photo look, nothing copied from the mannequin or labels):',
    ...result.issues.map((i) => `- ${i.fix}`),
  ].join('\n');
}

/**
 * Neuanpassung nur übernehmen, wenn die zweite Prüfung sie besser findet: bestanden oder weniger Mängel.
 * Ohne Ergebnis der zweiten Prüfung bleibt die erste Fassung (eine Korrektur darf nie verschlechtern).
 */
export function preferRefit(first: FitCheckResult, second: FitCheckResult | null | undefined): boolean {
  if (!second) return false;
  if (second.ok) return true;
  return second.issues.length < first.issues.length;
}

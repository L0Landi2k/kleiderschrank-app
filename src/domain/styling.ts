import type { Fit, Garment } from './types';

/**
 * Tragweise eines Outfits, wie eine Stylistin es anziehen würde: Hemd rein oder raus, Sakko offen oder
 * zu, Ärmel gekrempelt. Nie ein erfundener Gürtel oder Schuhe. Gilt für die echte Anprobe (Prompt) und das Studio (Ebenen).
 * Reine Regeln, keine KI: kostet nichts und ist immer gleich.
 *
 * Grundregel (Andreas, 12.12.2026): je förmlicher, desto eher gesteckt – Business und Business Casual
 * mit Hemd in der Hose, Freizeit locker drüber. Dazu die Machart des Teils (`Garment.tuck` aus der
 * Erkennung): gerader, kurzer Saum bleibt draußen, lange Hemdschöße gehören bei Anlass in die Hose.
 */

export type Tuck = 'in' | 'out';

type StyleFields = Pick<Garment, 'category' | 'subcategory' | 'name' | 'formality' | 'material' | 'fit'> & Partial<Pick<Garment, 'tuck'>>;

// Deutsch plus die gängigen Wörter der anderen App-Sprachen (Art und Name stehen in der App-Sprache).
export const KNIT = /pullover|pulli|strick|sweat|hoodie|kapuzen|cardigan|jacke|weste|sweater|jumper|knit|pull\b|maglion|jersey de punto|trui|sweter|kazak|suéter|camisola/i;
const CROPPED = /crop|bauchfrei|kurz geschnitten|cropped/i;
const STRAIGHT_HEM = /overshirt|hemdjacke|bowling|resort|hawaii|cuban|kubakragen|camp collar|reverskragen|shacket|kurzarm.?hemd|short.?sleeve shirt/i;
const SHIRT = /hemd|bluse|shirt|oxford|button|camicia|camisa|chemise|overhemd|koszula|gömlek/i;
const TEE = /t-?shirt|tee\b|top\b|tanktop|träger|polo|longsleeve|body\b/i;
/** Hemden mit Knopfleiste (keine Blusen: die haben oft keine Knöpfe, und das Modell würde welche erfinden). */
const BUTTON_SHIRT = /hemd|oxford|button|\bshirt|camicia|camisa\b|chemise\b|overhemd|koszula|gömlek/i;
const UNDERSHIRT = /unterhemd|nachthemd|undershirt|trägerhemd|onderhemd/i;
const SHORTS = /shorts|bermuda|kurze hose|pantaloncini|pantalones cortos|korte broek|szorty|şort|calções|calcoes/i;
const SPORTY = /jogg|sweatpant|track|trainingshose|leggings|radler|cargo/i;
export const BLAZER = /blazer|sakko|anzugjacke|suit jacket|veste de costume|chaqueta de traje|giacca|colbert|marynarka|ceket/i;
const LINEN = /leinen|linen|lin\b|lino|linnen|len\b|keten|linho/i;

const text = (g: Pick<Garment, 'subcategory' | 'name'>) => `${g.subcategory} ${g.name}`;

/** Wie förmlich das ganze Outfit wirkt: Anlass hat Vorrang, sonst Mittel aus Oberteil und Hose (1–5). */
export function outfitFormality(garments: readonly Pick<Garment, 'category' | 'formality'>[], occasionRange?: [number, number]): number {
  if (occasionRange) return (occasionRange[0] + occasionRange[1]) / 2;
  const core = garments.filter((g) => g.category === 'tops' || g.category === 'bottoms' || g.category === 'dresses' || g.category === 'outerwear');
  const list = core.length ? core : garments;
  if (!list.length) return 3;
  return list.reduce((sum, g) => sum + (g.formality || 3), 0) / list.length;
}

/** Machart des Oberteils: aus der Erkennung, sonst aus Art und Name geschätzt. */
export function tuckStyleOf(top: StyleFields): 'in' | 'out' | 'either' {
  if (top.tuck) return top.tuck;
  const s = text(top);
  if (KNIT.test(s) || CROPPED.test(s) || STRAIGHT_HEM.test(s)) return 'out';
  if (top.fit === 'oversized') return 'out';
  if (SHIRT.test(s) && !TEE.test(s)) return 'either';
  return TEE.test(s) ? 'out' : 'either';
}

/**
 * Hemd rein oder raus? null = trifft nicht zu (kein Oberteil, keine Hose/Rock, Kleid).
 * - Strick, Hoodies, Cropped, gerader Freizeitsaum: immer draußen.
 * - Shorts und Jogginghosen: draußen (außer sehr förmlich mit Hemd).
 * - Sonst nach Förmlichkeit: Hemden ab Business Casual gesteckt (fürs Reinstecken gemachte schon ab 3),
 *   T-Shirts erst bei Business/Festlich.
 */
export function tuckFor(top: StyleFields | undefined, bottom: StyleFields | undefined, formality: number): Tuck | null {
  if (!top || !bottom || top.category !== 'tops' || bottom.category !== 'bottoms') return null;
  const style = tuckStyleOf(top);
  if (style === 'out') return 'out';
  const b = text(bottom);
  const casualBottom = SHORTS.test(b) || SPORTY.test(b);
  if (casualBottom && formality < 4) return 'out';
  const isTee = TEE.test(text(top)) && !SHIRT.test(text(top).replace(/t-?shirt/gi, ''));
  // Anlass-Mitte: Casual 2,5 · Business Casual/Date 3,5 · Ausgehen 4 · Business/Festlich 4,5.
  // Ohne Anlass zählt das Mittel der Teile; ein Hemd mit Chino (je 3) bleibt dann locker draußen.
  const threshold = isTee ? 4.25 : style === 'in' ? 3 : 3.25;
  return formality >= threshold ? 'in' : 'out';
}

export interface StylingPlan {
  tuck: Tuck | null;
  /** Sakko/Blazer geschlossen (förmlich) oder offen; Jacken und Mäntel bleiben offen. */
  outerwear: 'open' | 'closed' | null;
  /** Langarm-Leinenhemd im lockeren Look: Ärmel einmal gekrempelt. */
  rollSleeves: boolean;
  /** Hemd mit Knopfleiste: zugeknöpft zeigen, sonst steht es in der Anprobe oft offen über der Basiskleidung. */
  buttonUp?: boolean;
  /** Kurz geschnittenes Oberteil: endet über dem Bund, darf in der Anprobe nicht länger werden. */
  cropped?: boolean;
}

export interface StylingOptions {
  /** Formalitätsbereich des Anlasses (`OccasionRule.formality`). */
  occasionRange?: [number, number];
  /** Wahl der Nutzerin im Studio („Reinstecken“/„Rauslassen“); hat Vorrang. */
  tuck?: Tuck;
}

export function stylingPlan(garments: readonly StyleFields[], options: StylingOptions = {}): StylingPlan {
  const top = garments.find((g) => g.category === 'tops');
  const bottom = garments.find((g) => g.category === 'bottoms');
  const outer = garments.find((g) => g.category === 'outerwear');
  const formality = outfitFormality(garments, options.occasionRange);
  const auto = tuckFor(top, bottom, formality);
  const tuck = auto === null ? null : (options.tuck ?? auto);
  const longSleeveShirt = !!top && SHIRT.test(text(top)) && !/kurzarm|short.?sleeve|ärmellos|sleeveless/i.test(text(top));
  const name = top ? text(top) : '';
  return {
    tuck,
    buttonUp: BUTTON_SHIRT.test(name) && !TEE.test(name) && !KNIT.test(name) && !STRAIGHT_HEM.test(name) && !UNDERSHIRT.test(name),
    cropped: CROPPED.test(name),
    outerwear: outer ? (BLAZER.test(text(outer)) && formality >= 4 ? 'closed' : 'open') : null,
    rollSleeves: !outer && longSleeveShirt && LINEN.test(`${top?.material ?? ''} ${top ? text(top) : ''}`) && formality < 3,
  };
}

const FIT_EN: Record<Fit, string> = {
  slim: 'slim fit, close to the body',
  regular: 'regular fit',
  loose: 'relaxed loose fit',
  oversized: 'deliberately oversized fit with dropped shoulders',
};

export function fitPhrase(fit: Fit): string {
  return FIT_EN[fit];
}

/** Anweisungen für die Anprobe (Englisch, wie die übrigen Bild-Prompts). */
export function stylingPrompt(plan: StylingPlan): string | null {
  const lines: string[] = [];
  if (plan.tuck === 'in') {
    lines.push('Styling: the top is neatly tucked into the waistband all around (no fabric hanging over the waistband, a little natural blousing is fine), as for a polished business-casual look.');
  } else if (plan.tuck === 'out') {
    // Reihenfolge der Lagen statt „NOT tucked in“: Die Verneinung hat das Bildmodell bei T-Shirts oft übersehen (Test 26.12.2026).
    lines.push(
      plan.cropped
        ? 'Layering at the waist: the short hem of the top hangs loose on the outside and keeps its cropped length, nothing is pushed into the waistband.'
        : 'Layering order from outside to inside at the waist: first the top, then the trousers or skirt. The hem of the top lies on the outside, hangs straight down over the hips and ends below the waistband; waistband, button, fly top and belt loops are completely hidden underneath the top, even though their product photo shows them. The full hem line is visible all the way across.',
    );
  }
  if (plan.buttonUp) {
    lines.push(
      'The shirt is worn closed: every button from the second one down to the hem is done up, so the two front panels overlap and no skin or undergarment shows below the collarbone, even if the product photo shows the shirt open.',
    );
  }
  // Kein erfundener Gürtel (Andreas, 13.12.2026): nur, wenn er als Teil mit angezogen ist.
  if (plan.tuck === 'in') lines.push('Tucking in adds nothing: no belt unless a belt is one of the given items, and the shoes stay exactly as given (barefoot if none are given).');
  if (plan.outerwear === 'closed') lines.push('The blazer is buttoned (top button only on a two-button blazer), sitting cleanly on the shoulders.');
  if (plan.outerwear === 'open') lines.push('The outer layer is worn open, so the top underneath stays visible.');
  if (plan.rollSleeves) lines.push('The shirt sleeves are casually rolled up once or twice to the forearm.');
  lines.push('Every item keeps its own length and cut: trousers break naturally at the feet, sleeves end at the wrist unless rolled, nothing looks too tight or too baggy unless it is cut that way.');
  return lines.join(' ');
}

/** Teil des Zwischenspeicher-Schlüssels der Anprobe: anders gestylt = eigenes Bild. „tuck-out“ ersetzt ältere Bilder, die trotz „Drüber“ gesteckt waren. */
export function stylingKey(plan: StylingPlan): string {
  return plan.tuck ? `tuck-${plan.tuck}` : '';
}

/** Rock statt Hose (für die Beschriftung „Über dem Rock“); die Art steht immer auf Deutsch am Teil. */
export function isSkirt(g: Pick<Garment, 'subcategory'> | undefined): boolean {
  return /rock\b|skirt/i.test(g?.subcategory ?? '');
}

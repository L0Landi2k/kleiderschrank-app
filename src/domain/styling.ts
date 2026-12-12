import type { Fit, Garment } from './types';

/**
 * Tragweise eines Outfits, wie eine Stylistin es anziehen würde: Hemd rein oder raus, Sakko offen oder
 * zu, Ärmel gekrempelt, Gürtel. Gilt für die echte Anprobe (Prompt) und das Studio (Ebenen).
 * Reine Regeln, keine KI: kostet nichts und ist immer gleich.
 *
 * Grundregel (Andreas, 12.12.2026): je förmlicher, desto eher gesteckt – Business und Business Casual
 * mit Hemd in der Hose, Freizeit locker drüber. Dazu die Machart des Teils (`Garment.tuck` aus der
 * Erkennung): gerader, kurzer Saum bleibt draußen, lange Hemdschöße gehören bei Anlass in die Hose.
 */

export type Tuck = 'in' | 'out';

type StyleFields = Pick<Garment, 'category' | 'subcategory' | 'name' | 'formality' | 'material' | 'fit'> & Partial<Pick<Garment, 'tuck'>>;

// Deutsch plus die gängigen Wörter der anderen App-Sprachen (Art und Name stehen in der App-Sprache).
const KNIT = /pullover|pulli|strick|sweat|hoodie|kapuzen|cardigan|jacke|weste|sweater|jumper|knit|pull\b|maglion|jersey de punto|trui|sweter|kazak|suéter|camisola/i;
const CROPPED = /crop|bauchfrei|kurz geschnitten|cropped/i;
const STRAIGHT_HEM = /overshirt|hemdjacke|bowling|resort|hawaii|cuban|kubakragen|camp collar|reverskragen|shacket|kurzarm.?hemd|short.?sleeve shirt/i;
const SHIRT = /hemd|bluse|shirt|oxford|button|camicia|camisa|chemise|overhemd|koszula|gömlek/i;
const TEE = /t-?shirt|tee\b|top\b|tanktop|träger|polo|longsleeve|body\b/i;
const SHORTS = /shorts|bermuda|kurze hose|pantaloncini|pantalones cortos|korte broek|szorty|şort|calções|calcoes/i;
const SPORTY = /jogg|sweatpant|track|trainingshose|leggings|radler|cargo/i;
const DRAWSTRING = /kordel|tunnelzug|gummizug|drawstring|elastic|elastisch|jogg|sweat|leggings|pull-on/i;
const SKIRT = /rock\b|skirt|jupe|falda|gonna|rok\b|spódnic|etek|saia/i;
const BLAZER = /blazer|sakko|anzugjacke|suit jacket|veste de costume|chaqueta de traje|giacca|colbert|marynarka|ceket/i;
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
  /** Gesteckt zu Hose mit Gürtelschlaufen: schlichter Gürtel passend zu den Schuhen. */
  belt: boolean;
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
  const hasBelt = garments.some((g) => g.category === 'accessories' && /gürtel|belt|ceinture|cintur|riem|pasek|kemer|cinto/i.test(text(g)));
  const isSkirt = !!bottom && SKIRT.test(text(bottom));
  const longSleeveShirt = !!top && SHIRT.test(text(top)) && !/kurzarm|short.?sleeve|ärmellos|sleeveless/i.test(text(top));
  return {
    tuck,
    outerwear: outer ? (BLAZER.test(text(outer)) && formality >= 4 ? 'closed' : 'open') : null,
    rollSleeves: !outer && longSleeveShirt && LINEN.test(`${top?.material ?? ''} ${top ? text(top) : ''}`) && formality < 3,
    belt: tuck === 'in' && !!bottom && !isSkirt && !hasBelt && !DRAWSTRING.test(text(bottom)),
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
    lines.push('Styling: the top is NOT tucked in – its hem hangs loose outside over the trousers or skirt and covers the waistband, as for a relaxed casual look.');
  }
  if (plan.belt) lines.push('Since the top is tucked in, add a simple slim leather belt in a colour matching the shoes; it is the only allowed extra item.');
  if (plan.outerwear === 'closed') lines.push('The blazer is buttoned (top button only on a two-button blazer), sitting cleanly on the shoulders.');
  if (plan.outerwear === 'open') lines.push('The outer layer is worn open, so the top underneath stays visible.');
  if (plan.rollSleeves) lines.push('The shirt sleeves are casually rolled up once or twice to the forearm.');
  lines.push('Every item keeps its own length and cut: trousers break naturally on the shoes, sleeves end at the wrist unless rolled, nothing looks too tight or too baggy unless it is cut that way.');
  return lines.join(' ');
}

/** Teil des Zwischenspeicher-Schlüssels der Anprobe: anders gestylt = eigenes Bild. Leer = wie bisher. */
export function stylingKey(plan: StylingPlan): string {
  return plan.tuck === 'in' ? 'tuck-in' : '';
}

/**
 * Passform-Hinweise aus Shop-Texten lesen (Produktname, Beschreibung,
 * „Details & Passform“, Größenberatung). Reine Textanalyse ohne KI, deutsch
 * und englisch. Wird von der Browser-Erweiterung (im Browser der Nutzerin)
 * und in der App genutzt. Das Ergebnis passt zu `ShopFitInfo` (shopProduct.ts);
 * Anzeige und Größenempfehlung liegen dort (`fitLines`, `sizeRecommendation`).
 *
 * Beispiele, die erkannt werden:
 * - „Oversized Twill-Blazer“, „Hoodie in Loose Fit“, „Slim Fit“, „figurbetont“
 * - „Fällt klein aus“, „Runs large“, „Wir empfehlen, eine Größe größer zu bestellen“
 * - „Das Model ist 189 cm groß und trägt Größe M“, „Model is 5'9" and wears a size S“,
 *   „Größe des Models: 1,77 m, trägt Größe 36“
 */

import { t } from '../i18n';

export type FitCut = 'slim' | 'regular' | 'loose' | 'oversized';
/** Empfehlung bei der Größenwahl: kleiner bestellen, normal, größer bestellen. */
export type SizeAdvice = 'smaller' | 'true' | 'larger';

export interface ShopFitHints {
  cut?: FitCut;
  sizeAdvice?: SizeAdvice;
  modelHeightCm?: number;
  modelSize?: string;
  /** Weitere Hinweise auf Deutsch, z. B. „dehnbar (Elasthan)“, „kurz geschnitten“. */
  notes: string[];
}

// Reihenfolge = Priorität: ausdrückliche „X Fit“-Angaben vor beschreibenden Wörtern.
const CUT_PATTERNS: [FitCut, RegExp][] = [
  ['oversized', /\b(over-?sized?|boxy|boyfriend[- ]fit)\b/i],
  ['loose', /\b(loose|relaxed|baggy|wide|balloon|mom)[- ]?fit\b|\blockere?r? (passform|schnitt)\b|\bweite[rn]? (schnitt|passform)\b|\bweit geschnitten\b/i],
  ['slim', /\b(slim|skinny|muscle|fitted|tailored|tight|super[- ]?skinny)[- ]?fit\b|\bfigurbetont|\bkörpernah|\beng (anliegend|geschnitten)|\btailliert/i],
  ['regular', /\b(regular|straight|classic|standard)[- ]?fit\b|\bnormale?r? (passform|schnitt)\b|\bgerade geschnitten\b/i],
  // Schwächere Wörter ohne „Fit“
  ['loose', /\b(locker|relaxed|loose)\b/i],
  ['slim', /\b(slim|skinny)\b/i],
];

const LARGER = [
  /f(ä|ae)llt (eher |etwas |sehr )?(klein|eng) aus/i,
  /runs? (a bit |slightly |very )?(small|narrow)/i,
  /(eine|1) (nummer|gr(ö|oe)(ß|ss)e) gr(ö|oe)(ß|ss)er/i,
  /\bsize up\b|one size (up|larger|bigger)|order (a|one) size (up|larger|bigger)/i,
];
const SMALLER = [
  /f(ä|ae)llt (eher |etwas |sehr )?(gro(ß|ss)|weit) aus/i,
  /runs? (a bit |slightly |very )?(large|big|wide)/i,
  /(eine|1) (nummer|gr(ö|oe)(ß|ss)e) kleiner/i,
  /\bsize down\b|one size (down|smaller)|order (a|one) size (down|smaller)/i,
];
const TRUE = [/f(ä|ae)llt (normal|gr(ö|oe)(ß|ss)engerecht) aus/i, /true to size|fits true|gr(ö|oe)(ß|ss)engerecht/i];

const SIZE_TOKEN = String.raw`((?:EU\s*)?(?:XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL|\d{2}(?:\s*\/\s*\d{2})?|W\d{2}\s*\/?\s*L\d{2}))\b`;

/** Körpergröße des Models in cm aus „189 cm“, „1,89 m“, „1.89m“, „6'2"“, „6 ft 2 in“. */
function parseHeight(s: string): number | undefined {
  const cm = s.match(/(\d{3})\s*cm/i);
  if (cm) return plausible(Number(cm[1]));
  const m = s.match(/\b([12])[,.](\d{2})\s*m\b/i);
  if (m) return plausible(Number(m[1]) * 100 + Number(m[2]));
  const ft = s.match(/\b([4-6])\s*(?:'|’|ft|feet|foot)\s*(\d{1,2})?\s*(?:"|”|''|in|inches)?/i);
  if (ft) return plausible(Math.round(Number(ft[1]) * 30.48 + Number(ft[2] ?? 0) * 2.54));
  return undefined;
}

const plausible = (cm: number) => (cm >= 140 && cm <= 210 ? cm : undefined);

const HEIGHT_RE = String.raw`(\d{3}\s*cm|[12][,.]\d{2}\s*m\b|[4-6]\s*(?:'|’|ft|feet)\s*\d{0,2}\s*(?:"|”|''|in|inches)?)`;

/** Model-Angaben: Größe in cm und getragene Konfektionsgröße. */
function parseModel(text: string): Pick<ShopFitHints, 'modelHeightCm' | 'modelSize'> {
  const out: Pick<ShopFitHints, 'modelHeightCm' | 'modelSize'> = {};
  // Nur Sätze/Zeilen, in denen das Model vorkommt, damit Maßtabellen nicht stören.
  const sentences = text.split(/(?<=[.!?\n•|])\s+|\n/).filter((x) => /\bmod(el|els|ell)\b|\bmannequin\b/i.test(x));
  for (const s of sentences) {
    if (out.modelHeightCm == null) {
      const h = s.match(new RegExp(HEIGHT_RE, 'i'));
      if (h) out.modelHeightCm = parseHeight(h[1]);
    }
    if (!out.modelSize) {
      const sz =
        s.match(new RegExp(String.raw`(?:trägt|traegt|trägt|wears?|wearing|in)\s+(?:die\s+|eine\s+|a\s+|the\s+)?(?:gr(?:ö|oe)(?:ß|ss)e|size|gr\.)\s*:?\s*` + SIZE_TOKEN, 'i')) ??
        s.match(new RegExp(String.raw`(?:gr(?:ö|oe)(?:ß|ss)e|size)\s*:?\s*` + SIZE_TOKEN + String.raw`\s*(?:getragen|worn)`, 'i'));
      if (sz) out.modelSize = sz[1].replace(/\s+/g, '').replace(/^EU/i, '').toUpperCase();
    }
    if (out.modelHeightCm != null && out.modelSize) break;
  }
  return out;
}

function parseNotes(text: string): string[] {
  const notes: string[] = [];
  const stretch = text.match(/(\d{1,2})\s*%\s*(elast(h)?an|elastane|spandex|lycra)/i);
  if (stretch) notes.push(t('dehnbar ({percent} % Elasthan)', { percent: stretch[1] }));
  else if (/\b(stretch|dehnbar|elastisch)\b/i.test(text)) notes.push(t('dehnbar'));
  if (/\b(cropped|kurz geschnitten|bauchfrei)\b/i.test(text)) notes.push(t('kurz geschnitten'));
  if (/\b(longline|verlängert|extra lang|lang geschnitten)\b/i.test(text)) notes.push(t('lang geschnitten'));
  if (/\b(high[- ]?waist|hoher bund|hohe taille)\b/i.test(text)) notes.push(t('hoher Bund'));
  if (/\b(low[- ]?waist|tiefer bund)\b/i.test(text)) notes.push(t('tiefer Bund'));
  if (/\bdropped shoulders?\b|überschnittene schultern/i.test(text)) notes.push(t('überschnittene Schultern'));
  return notes;
}

export function parseShopFitText(text: string): ShopFitHints {
  const t = text.replace(/ /g, ' ');
  const hints: ShopFitHints = { notes: parseNotes(t), ...parseModel(t) };
  for (const [cut, re] of CUT_PATTERNS) {
    if (re.test(t)) {
      hints.cut = cut;
      break;
    }
  }
  if (LARGER.some((re) => re.test(t))) hints.sizeAdvice = 'larger';
  else if (SMALLER.some((re) => re.test(t))) hints.sizeAdvice = 'smaller';
  else if (TRUE.some((re) => re.test(t))) hints.sizeAdvice = 'true';
  return hints;
}

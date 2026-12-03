/**
 * Angaben zu einem Produkt aus einem Online-Shop (H&M, Zara …), wie sie die Browser-Erweiterung
 * von der Produktseite liest oder die KI aus einem Screenshot erkennt. Alles optional: Ein
 * Screenshot zeigt oft nur Bild, Name und Preis.
 */

/** Schnitt laut Shop („Slim Fit“, „Oversized“). */
export const SHOP_CUTS = ['slim', 'regular', 'loose', 'oversized'] as const;
export type ShopCut = (typeof SHOP_CUTS)[number];

/** Größenhinweis des Shops: „fällt klein aus“ = eine Größe größer nehmen. */
export const SIZE_ADVICE = ['smaller', 'true', 'larger'] as const;
export type SizeAdvice = (typeof SIZE_ADVICE)[number];

export interface ShopFitInfo {
  cut?: ShopCut;
  /** smaller = eher eine Größe kleiner nehmen, larger = eher eine größer, true = normal. */
  sizeAdvice?: SizeAdvice;
  /** Größe des Shop-Models in cm („Model ist 1,78 m groß“). */
  modelHeightCm?: number;
  /** Größe, die das Model trägt („trägt Größe S“). */
  modelSize?: string;
  /** Weitere Hinweise im Wortlaut des Shops, z. B. „körpernah“, „knöchellang“. */
  notes?: string[];
}

export interface ShopProductInfo {
  name?: string;
  brand?: string;
  /** Produktseite. */
  url?: string;
  price?: number;
  /** ISO-Code, Standard EUR. */
  currency?: string;
  /** Farbangaben des Shops im Wortlaut („Hellbeige/Gestreift“). */
  colors?: string[];
  material?: string;
  fit?: ShopFitInfo;
}

const CUT_LABEL: Record<ShopCut, string> = {
  slim: 'Slim Fit',
  regular: 'Regular Fit',
  loose: 'Lockerer Schnitt',
  oversized: 'Oversized',
};

const ADVICE_LABEL: Record<SizeAdvice, string> = {
  smaller: 'Fällt groß aus, eher eine Größe kleiner',
  true: 'Fällt normal aus',
  larger: 'Fällt klein aus, eher eine Größe größer',
};

/** Kurze deutsche Zeilen zur Passform für die Anzeige. */
export function fitLines(fit: ShopFitInfo | undefined): string[] {
  if (!fit) return [];
  const lines: string[] = [];
  if (fit.cut) lines.push(CUT_LABEL[fit.cut]);
  if (fit.sizeAdvice) lines.push(ADVICE_LABEL[fit.sizeAdvice]);
  if (fit.modelHeightCm && fit.modelSize) lines.push(`Model ${formatHeight(fit.modelHeightCm)} trägt ${fit.modelSize}`);
  else if (fit.modelSize) lines.push(`Model trägt ${fit.modelSize}`);
  for (const n of fit.notes ?? []) if (n.trim()) lines.push(n.trim());
  return lines;
}

/** 178 → „1,78 m“ */
export function formatHeight(cm: number): string {
  return `${(cm / 100).toFixed(2).replace('.', ',')} m`;
}

/** Buchstabengrößen in Reihenfolge (für einen Schritt größer/kleiner). */
const LETTER_SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'];

function shiftSize(size: string, steps: number): string | undefined {
  const s = size.trim().toUpperCase();
  const i = LETTER_SIZES.indexOf(s);
  if (i >= 0) return LETTER_SIZES[Math.min(LETTER_SIZES.length - 1, Math.max(0, i + steps))];
  const n = Number(s);
  // Konfektionsgrößen (34, 36, 38 …) springen in Zweierschritten, Hosenweiten (W30, 31 …) in Einerschritten.
  if (Number.isFinite(n) && n >= 30 && n <= 60) return String(n + steps * (n % 2 === 0 && n >= 32 ? 2 : 1));
  return undefined;
}

/**
 * Grobe Größenempfehlung aus Shop-Hinweisen und eigener Größe. Liefert nur etwas,
 * wenn die Angaben dafür reichen – nie geraten.
 */
export function sizeRecommendation(
  fit: ShopFitInfo | undefined,
  me: { heightCm?: number; usualSize?: string },
): string | undefined {
  if (!me.usualSize) return undefined;
  const steps = fit?.sizeAdvice === 'larger' ? 1 : fit?.sizeAdvice === 'smaller' ? -1 : 0;
  const size = steps ? (shiftSize(me.usualSize, steps) ?? me.usualSize) : me.usualSize.trim().toUpperCase();
  const reason =
    fit?.sizeAdvice === 'larger'
      ? 'weil das Teil klein ausfällt'
      : fit?.sizeAdvice === 'smaller'
        ? 'weil das Teil groß ausfällt'
        : fit?.cut === 'oversized'
          ? 'der weite Schnitt ist so gewollt'
          : 'deine übliche Größe';
  let model = '';
  if (fit?.modelHeightCm && fit.modelSize && me.heightCm) {
    const diff = me.heightCm - fit.modelHeightCm;
    if (Math.abs(diff) >= 6) {
      model = diff < 0 ? ` Du bist ${Math.abs(diff)} cm kleiner als das Model, das Teil wirkt an dir etwas länger.` : ` Du bist ${diff} cm größer als das Model, das Teil wirkt an dir etwas kürzer.`;
    }
  }
  return `Größe ${size}, ${reason}.${model}`;
}

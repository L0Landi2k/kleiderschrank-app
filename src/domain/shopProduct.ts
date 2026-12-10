/**
 * Angaben zu einem Produkt aus einem Online-Shop (H&M, Zara …), wie sie die Browser-Erweiterung
 * von der Produktseite liest oder die KI aus einem Screenshot erkennt. Alles optional: Ein
 * Screenshot zeigt oft nur Bild, Name und Preis.
 */

import { t, locale } from '../i18n';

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
  slim: t('Slim Fit'),
  regular: t('Regular Fit'),
  loose: t('Lockerer Schnitt'),
  oversized: t('Oversized'),
};

const ADVICE_LABEL: Record<SizeAdvice, string> = {
  smaller: t('Fällt groß aus, eher eine Größe kleiner'),
  true: t('Fällt normal aus'),
  larger: t('Fällt klein aus, eher eine Größe größer'),
};

/** Kurze deutsche Zeilen zur Passform für die Anzeige. */
export function fitLines(fit: ShopFitInfo | undefined): string[] {
  if (!fit) return [];
  const lines: string[] = [];
  if (fit.cut) lines.push(CUT_LABEL[fit.cut]);
  if (fit.sizeAdvice) lines.push(ADVICE_LABEL[fit.sizeAdvice]);
  if (fit.modelHeightCm && fit.modelSize) lines.push(t('Model {height} trägt {size}', { height: formatHeight(fit.modelHeightCm), size: fit.modelSize }));
  else if (fit.modelSize) lines.push(t('Model trägt {size}', { size: fit.modelSize }));
  for (const n of fit.notes ?? []) if (n.trim()) lines.push(n.trim());
  return lines;
}

/** 178 → „1,78 m“ */
export function formatHeight(cm: number): string {
  return `${(cm / 100).toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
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
      ? t('weil das Teil klein ausfällt')
      : fit?.sizeAdvice === 'smaller'
        ? t('weil das Teil groß ausfällt')
        : fit?.cut === 'oversized'
          ? t('der weite Schnitt ist so gewollt')
          : t('deine übliche Größe');
  let model = '';
  if (fit?.modelHeightCm && fit.modelSize && me.heightCm) {
    const diff = me.heightCm - fit.modelHeightCm;
    if (Math.abs(diff) >= 6) {
      model = diff < 0 ? ` ${t('Du bist {diff} cm kleiner als das Model, das Teil wirkt an dir etwas länger.', { diff: Math.abs(diff) })}` : ` ${t('Du bist {diff} cm größer als das Model, das Teil wirkt an dir etwas kürzer.', { diff })}`;
    }
  }
  return t('Größe {size}, {reason}.{model}', { size, reason, model });
}

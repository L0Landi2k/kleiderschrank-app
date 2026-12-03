import { parseShopFitText } from '../../src/domain/shopFitText';

import type { PageExtract } from './extract';

/**
 * Produktangaben im Format von `ShopProductInfo` (src/domain/shopProduct.ts),
 * so wie sie die App an die Anprobe übergibt.
 */
export interface ShopProductPayload {
  name?: string;
  brand?: string;
  url?: string;
  price?: number;
  currency?: string;
  colors?: string[];
  material?: string;
  fit?: {
    cut?: 'slim' | 'regular' | 'loose' | 'oversized';
    sizeAdvice?: 'smaller' | 'true' | 'larger';
    modelHeightCm?: number;
    modelSize?: string;
    notes?: string[];
  };
}

/** Marke aus dem Hostnamen, falls die Seite keine nennt (www2.hm.com → „H&M“). */
const KNOWN_SHOPS: [RegExp, string][] = [
  [/(^|\.)hm\.com$/, 'H&M'],
  [/(^|\.)zara\.(com|net)$/, 'Zara'],
  [/(^|\.)mango\.com$/, 'Mango'],
  [/(^|\.)cos\.com$|cosstores\.com$/, 'COS'],
  [/(^|\.)arket\.com$/, 'Arket'],
  [/(^|\.)bershka\.com$/, 'Bershka'],
  [/(^|\.)pullandbear\.com$/, 'Pull&Bear'],
  [/(^|\.)massimodutti\.com$/, 'Massimo Dutti'],
  [/(^|\.)uniqlo\.com$/, 'Uniqlo'],
];

export function brandFromHost(host: string): string | undefined {
  return KNOWN_SHOPS.find(([re]) => re.test(host))?.[1];
}

export function toProduct(page: PageExtract): ShopProductPayload {
  const host = (() => {
    try {
      return new URL(page.url).hostname;
    } catch {
      return '';
    }
  })();
  const fit = parseShopFitText(page.fitText);
  const hasFit = fit.cut || fit.sizeAdvice || fit.modelHeightCm || fit.modelSize || fit.notes.length;
  return {
    name: page.jsonLd?.name ?? page.title,
    brand: page.jsonLd?.brand ?? brandFromHost(host),
    url: page.url,
    price: page.jsonLd?.price,
    currency: page.jsonLd?.currency,
    colors: page.jsonLd?.color ? [page.jsonLd.color] : undefined,
    material: page.jsonLd?.material,
    fit: hasFit ? { ...fit, notes: fit.notes.length ? fit.notes : undefined } : undefined,
  };
}

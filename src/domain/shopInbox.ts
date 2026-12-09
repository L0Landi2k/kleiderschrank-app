import { SHOP_CUTS, SIZE_ADVICE, type ShopFitInfo, type ShopProductInfo } from './shopProduct';

/**
 * Produktangaben aus dem Eingang (von der Browser-Erweiterung gesendet) prüfen:
 * nur bekannte Felder, richtige Typen, Längen begrenzt. Die Seite eines Shops
 * ist fremder Inhalt, daher wird nichts ungeprüft übernommen.
 */
export function sanitizeShopProduct(raw: unknown): ShopProductInfo {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const str = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
  const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined);
  const url = str(o.url, 2000);
  const product: ShopProductInfo = {
    name: str(o.name),
    brand: str(o.brand, 80),
    url: url && /^https?:\/\//i.test(url) ? url : undefined,
    price: num(o.price, 0, 100000),
    currency: str(o.currency, 3)?.toUpperCase(),
    colors: Array.isArray(o.colors) ? o.colors.map((c) => str(c, 60)).filter((c): c is string => !!c).slice(0, 5) : undefined,
    material: str(o.material, 300),
  };
  const f = o.fit && typeof o.fit === 'object' ? (o.fit as Record<string, unknown>) : null;
  if (f) {
    const fit: ShopFitInfo = {
      cut: (SHOP_CUTS as readonly string[]).includes(f.cut as string) ? (f.cut as ShopFitInfo['cut']) : undefined,
      sizeAdvice: (SIZE_ADVICE as readonly string[]).includes(f.sizeAdvice as string) ? (f.sizeAdvice as ShopFitInfo['sizeAdvice']) : undefined,
      modelHeightCm: num(f.modelHeightCm, 140, 210),
      modelSize: str(f.modelSize, 12),
      notes: Array.isArray(f.notes) ? f.notes.map((n) => str(n, 80)).filter((n): n is string => !!n).slice(0, 6) : undefined,
    };
    if (Object.values(fit).some((v) => v !== undefined)) product.fit = fit;
  }
  return product;
}

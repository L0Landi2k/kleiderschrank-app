/**
 * Läuft auf der Produktseite (per chrome.scripting.executeScript, nur nach
 * Klick der Nutzerin). Muss in sich geschlossen sein: keine Importe, keine
 * Variablen von außerhalb, weil Chrome nur den Funktionstext überträgt.
 *
 * Liest: schema.org-Produktdaten (JSON-LD), Open-Graph-Angaben, Überschrift
 * und kurze Textstellen zu Passform/Model/Material, dazu Lage des geklickten Bilds.
 */
export interface PageExtract {
  url: string;
  title?: string;
  jsonLd?: {
    name?: string;
    brand?: string;
    color?: string;
    material?: string;
    price?: number;
    currency?: string;
    image?: string;
    description?: string;
  };
  ogImage?: string;
  /** Text für die Passform-Erkennung (Name, Beschreibung, Passform-Absätze), gekürzt. */
  fitText: string;
  /** Bild, das angeklickt wurde (bzw. das Hauptbild), mit Lage im Fenster für den Ausschnitt-Notfall. */
  image?: { src: string; rect?: { x: number; y: number; width: number; height: number }; dpr: number };
}

export function extractProductPage(clickedSrc: string | null): PageExtract {
  const text = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : undefined);
  const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

  // JSON-LD: erstes Product (auch in @graph oder ProductGroup → hasVariant)
  let product: Record<string, unknown> | undefined;
  for (const el of Array.from(document.querySelectorAll('script[type="application/ld+json"]'))) {
    try {
      const data = JSON.parse(el.textContent ?? '');
      const queue: unknown[] = asArray(data);
      while (queue.length && !product) {
        const node = queue.shift() as Record<string, unknown> | null;
        if (!node || typeof node !== 'object') continue;
        const type = asArray(node['@type']).map(String);
        if (type.includes('Product') || type.includes('ProductGroup')) product = node;
        else queue.push(...asArray(node['@graph']), ...asArray(node.mainEntity), ...asArray(node.itemListElement));
      }
    } catch {
      // kaputtes JSON-LD ignorieren
    }
    if (product) break;
  }
  let jsonLd: PageExtract['jsonLd'];
  if (product) {
    const brand = product.brand as unknown;
    const offers = asArray(product.offers)[0] as Record<string, unknown> | undefined;
    const img = asArray(product.image)[0] as unknown;
    jsonLd = {
      name: text(product.name),
      brand: typeof brand === 'string' ? brand : text((brand as Record<string, unknown> | undefined)?.name),
      color: text(product.color),
      material: text(product.material),
      price: offers?.price != null ? Number(offers.price) || undefined : offers?.lowPrice != null ? Number(offers.lowPrice) || undefined : undefined,
      currency: text(offers?.priceCurrency),
      image: typeof img === 'string' ? img : text((img as Record<string, unknown> | undefined)?.url),
      description: text(product.description)?.slice(0, 1500),
    };
  }

  const meta = (p: string) => document.querySelector<HTMLMetaElement>(`meta[property="${p}"], meta[name="${p}"]`)?.content;
  const title = text(document.querySelector('h1')?.textContent) ?? text(meta('og:title')) ?? text(document.title);

  // Kurze Textstellen mit Passform-Wörtern sammeln (keine ganze Seite übertragen).
  const KEY = /\b(model|modell|passform|fit|schnitt|fällt|faellt|runs|größe|groesse|size|elast\w*|stretch|material|länge|length|taille|waist)\b/i;
  const snippets: string[] = [];
  let budget = 3000;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<string>();
  while (walker.nextNode() && budget > 0) {
    const node = walker.currentNode;
    const parent = node.parentElement;
    if (!parent || /^(SCRIPT|STYLE|NOSCRIPT|NAV|FOOTER|BUTTON|OPTION|SELECT)$/.test(parent.tagName)) continue;
    if (parent.closest('nav, footer, header, [role="navigation"]')) continue;
    const t = text(node.textContent);
    if (!t || t.length < 6 || t.length > 400 || seen.has(t) || !KEY.test(t)) continue;
    seen.add(t);
    snippets.push(t);
    budget -= t.length;
  }
  const fitText = [title, jsonLd?.name, jsonLd?.description, text(meta('og:description')), ...snippets].filter(Boolean).join('\n').slice(0, 6000);

  // Angeklicktes Bild finden (src oder currentSrc), sonst Hauptbild.
  let image: PageExtract['image'];
  const src = clickedSrc ?? jsonLd?.image ?? meta('og:image') ?? undefined;
  if (src) {
    const el = Array.from(document.images).find((i) => i.currentSrc === src || i.src === src);
    const r = el?.getBoundingClientRect();
    image = {
      src,
      rect: r && r.width > 40 && r.height > 40 ? { x: r.x, y: r.y, width: r.width, height: r.height } : undefined,
      dpr: window.devicePixelRatio || 1,
    };
  }
  return { url: location.href, title, jsonLd, ogImage: meta('og:image'), fitText, image };
}

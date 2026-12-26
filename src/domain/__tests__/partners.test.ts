import { describe, expect, it } from '@jest/globals';

import { arrangeOffers, clickUrl, feedColor, matchGap, parseFeedRow, parsePrice, PRODUCTS_PER_GAP, sanitizePartner, sanitizeProduct, selectProducts, type PartnerProduct } from '../partners';

const google = (over: Record<string, string> = {}) => ({
  id: '1',
  title: 'Trenchcoat mit Gürtel',
  link: 'https://shop.example.com/1',
  image_link: 'https://img.example.com/1.jpg',
  price: '129.99 EUR',
  availability: 'in_stock',
  color: 'Beige',
  gender: 'female',
  age_group: 'adult',
  ...over,
});

describe('Shop-Partner: Feed lesen', () => {
  it('Preise in den üblichen Schreibweisen', () => {
    expect(parsePrice('49,99 €')).toEqual({ cents: 4999, currency: 'EUR' });
    expect(parsePrice('1.299,00 EUR')).toEqual({ cents: 129900, currency: 'EUR' });
    expect(parsePrice('GBP 1,299.50')).toEqual({ cents: 129950, currency: 'GBP' });
    expect(parsePrice('89')).toEqual({ cents: 8900, currency: undefined });
    expect(parsePrice('1.299')).toEqual({ cents: 129900, currency: undefined });
    expect(parsePrice('auf Anfrage')).toBeNull();
  });

  it('Google-Format mit reduziertem Preis', () => {
    expect(parseFeedRow(google({ sale_price: '99.99 EUR' }))).toMatchObject({ gapId: 'trench', priceCents: 9999, oldPriceCents: 12999, currency: 'EUR', gender: 'women' });
  });

  it('Netzwerk-Format und eigene Spaltennamen', () => {
    const row = {
      aw_product_id: '77',
      product_name: 'Straight Jeans',
      aw_deep_link: 'https://track.example.com/77',
      merchant_deep_link: 'https://shop.example.com/77',
      merchant_image_url: 'https://img.example.com/77.jpg',
      search_price: '59.95',
      currency: 'EUR',
      in_stock: '1',
    };
    expect(parseFeedRow(row)).toMatchObject({ gapId: 'jeans', linkUrl: 'https://track.example.com/77', priceCents: 5995 });
    expect(parseFeedRow({ ...google({ title: '' }), produktname: 'Trenchcoat' }, { columns: { title: 'Produktname' } })).toMatchObject({ gapId: 'trench' });
  });

  it('lässt Ausverkauftes, Kinderware und unsichere Links weg', () => {
    expect(parseFeedRow(google({ availability: 'out of stock' }))).toBeNull();
    expect(parseFeedRow(google({ age_group: 'kids' }))).toBeNull();
    expect(parseFeedRow(google({ link: 'http://shop.example.com/1' }))).toBeNull();
    expect(parseFeedRow(google({ link: 'javascript:alert(1)' }))).toBeNull();
    expect(parseFeedRow(google({ price: '' }))).toBeNull();
  });

  it('erkennt Farben auch in gemischten Angaben', () => {
    expect(feedColor('Weiß/Blau')).toBe('white');
    expect(feedColor('Offwhite')).toBe('cream');
    expect(feedColor('Rot')).toBeUndefined();
    expect(feedColor('Dunkelblau')).toBe('navy');
  });

  it('ordnet Basics zu und lässt Falsches liegen', () => {
    const m = (title: string, color: string, gender?: 'women' | 'men', type = '') => matchGap({ title, color, gender, type });
    expect(m('Basic T-Shirt', 'Weiß')).toBe('white-tee');
    expect(m('Bluse aus Crêpe', 'Weiß', 'women')).toBe('white-blouse');
    expect(m('Slim Fit Hemd', 'Weiß', 'men')).toBe('white-shirt');
    expect(m('Rundhals-Pullover', 'Grau meliert')).toBe('grey-knit');
    expect(m('Anzughose', 'Schwarz')).toBe('black-trousers');
    expect(m('Chino Slim', 'Beige', 'men')).toBe('beige-chino');
    expect(m('Etuikleid', 'Schwarz', 'women')).toBe('black-dress');
    expect(m('Einreihiger Blazer', 'Schwarz')).toBe('blazer');
    expect(m('Leder-Sneaker', 'Weiß')).toBe('white-sneakers');
    expect(m('Chelsea Boots', 'Schwarz')).toBe('black-boots');
    expect(m('Handtasche aus Leder', 'Schwarz', 'women')).toBe('black-bag');
    expect(m('Blouse', 'White', 'women', 'Women > Shirts & Blouses')).toBe('white-blouse');
    expect(m('Jeansjacke', 'Blau')).toBeNull();
    expect(m('Basic T-Shirt', 'Rot')).toBeNull();
    expect(m('T-Shirt gestreift', 'Weiß')).toBeNull();
    expect(m('Gummistiefel', 'Schwarz')).toBeNull();
    // Ohne Farbangabe kein Raten.
    expect(m('Trenchcoat', '')).toBeNull();
  });
});

describe('Shop-Partner: Auswahl und Anzeige', () => {
  const product = (i: number, over: Partial<PartnerProduct> = {}): PartnerProduct & { group: string } => ({
    sku: String(i),
    gapId: 'jeans',
    title: `Jeans ${i}`,
    priceCents: 1000 + i * 100,
    currency: 'EUR',
    imageUrl: 'https://img.example.com/a.jpg',
    linkUrl: 'https://shop.example.com/a',
    group: `g${i}`,
    ...over,
  });

  it('je Modell eine Variante, Preisspanne bleibt erhalten', () => {
    expect(selectProducts([product(1), { ...product(2), group: 'g1' }])).toHaveLength(1);
    const many = selectProducts(Array.from({ length: 200 }, (_, i) => product(i)));
    expect(many).toHaveLength(PRODUCTS_PER_GAP);
    expect(many[0].priceCents).toBe(1000);
    expect(many.at(-1)!.priceCents).toBeGreaterThan(19000);
  });

  it('Reihenfolge: reihum je Partner, der Anfang wechselt täglich', () => {
    const o = [
      { partnerId: 'a', priceCents: 1 },
      { partnerId: 'a', priceCents: 2 },
      { partnerId: 'a', priceCents: 3 },
      { partnerId: 'b', priceCents: 50 },
    ];
    expect(arrangeOffers(o, 0).map((x) => x.partnerId)).toEqual(['a', 'b', 'a', 'a']);
    expect(arrangeOffers(o, 1).map((x) => x.partnerId)).toEqual(['b', 'a', 'a', 'a']);
    expect(arrangeOffers(o, 0, 2)).toHaveLength(2);
    expect(arrangeOffers([], 5)).toEqual([]);
  });

  it('Klick-Kennung nennt nur das Basic', () => {
    expect(clickUrl('https://track.example.com/x?a=1', 'clickref', 'trench')).toBe('https://track.example.com/x?a=1&clickref=tuckly-trench');
    expect(clickUrl('https://track.example.com/x', null, 'trench')).toBe('https://track.example.com/x');
  });

  it('prüft Partner und Produkte', () => {
    expect(sanitizePartner({ name: ' Shop ', countries: ['de', 'DE', 'xyz9'], clickParam: 'click ref' }, 'shop')).toEqual({ id: 'shop', name: 'Shop', countries: ['DE'], tryOn: false, active: true });
    expect(sanitizePartner({ name: 'Shop', countries: [] }, 'shop')).toBeNull();
    expect(sanitizePartner({ name: 'Shop', countries: ['DE'] }, 'Böse/../')).toBeNull();
    const { group: _g, ...p } = product(1);
    expect(sanitizeProduct(p)).toEqual(p);
    expect(sanitizeProduct({ ...p, gapId: 'socken' })).toBeNull();
    expect(sanitizeProduct({ ...p, oldPriceCents: 5 })).toEqual(p);
    expect(sanitizeProduct({ ...p, imageUrl: 'https://user:pw@img.example.com/a.jpg' })).toBeNull();
  });
});

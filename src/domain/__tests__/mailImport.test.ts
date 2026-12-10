import { describe, expect, it } from '@jest/globals';

import {
  applyPreset,
  dedupeMailItems,
  isInWardrobe,
  largerImageUrl,
  mailItemKey,
  mailItemPreset,
  mailLogLine,
  parseMailAnswer,
  sanitizeMailItem,
  sanitizeMailItems,
  stripTracking,
  MAX_MAIL_ITEMS,
} from '../mailImport';

describe('sanitizeMailItems', () => {
  it('übernimmt bekannte Felder und begrenzt Längen', () => {
    const [item] = sanitizeMailItems([
      { name: '  Strickpullover   mit Rundhals ', brand: 'Esprit', color: 'Beige', size: 'M', price: 49.951, currency: 'eur', quantity: 2, shop: 'Zalando', orderedAt: '2026-11-28', url: 'https://shop.example/p/1', evil: '<script>' },
    ]);
    expect(item).toEqual({
      name: 'Strickpullover mit Rundhals',
      brand: 'Esprit',
      colors: ['Beige'],
      size: 'M',
      price: 49.95,
      currency: 'EUR',
      quantity: 2,
      shop: 'Zalando',
      orderedAt: '2026-11-28',
      url: 'https://shop.example/p/1',
    });
  });

  it('verwirft Artikel ohne Namen, falsche Typen und unsichere Adressen', () => {
    expect(sanitizeMailItem({ brand: 'X' })).toBeNull();
    expect(sanitizeMailItem(null)).toBeNull();
    const item = sanitizeMailItem({ name: 'Hose', url: 'javascript:alert(1)', price: '12', quantity: 500, orderedAt: 'gestern', size: 7 });
    expect(item).toEqual({ name: 'Hose' });
    expect(sanitizeMailItems('kein Array')).toEqual([]);
  });

  it('übernimmt nur Euro-Preise als Kaufpreis', () => {
    expect(sanitizeMailItem({ name: 'Bluse', price: 39.99, currency: 'CHF' })).toEqual({ name: 'Bluse', currency: 'CHF' });
    expect(sanitizeMailItem({ name: 'Bluse', price: 39.99 })?.price).toBe(39.99);
  });

  it('fasst Doppelte zusammen und begrenzt die Anzahl', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `Teil ${i}` }));
    expect(sanitizeMailItems(many)).toHaveLength(MAX_MAIL_ITEMS);
    const dupes = sanitizeMailItems([
      { name: 'Shirt', url: 'https://s.example/p/1?utm=a' },
      { name: 'Shirt', url: 'https://s.example/p/1?utm=b' },
      { name: 'Jeans', size: '32' },
      { name: 'jeans ', size: '32' },
      { name: 'Jeans', size: '34' },
    ]);
    expect(dupes.map((d) => `${d.name}/${d.size ?? ''}`)).toEqual(['Shirt/', 'Jeans/32', 'Jeans/34']);
  });
});

describe('Abgleich', () => {
  it('erkennt bekannte Schlüssel und Teile im Schrank', () => {
    const known = [mailItemKey({ name: 'Rock', size: 'S' })];
    expect(dedupeMailItems([{ name: 'Rock', size: 'S' }, { name: 'Rock', size: 'M' }], known)).toEqual([{ name: 'Rock', size: 'M' }]);
    const garments = [{ notes: 'Gekauft bei Zalando https://s.example/p/9?x=1' }, { notes: undefined }];
    expect(isInWardrobe({ url: 'https://s.example/p/9' }, garments)).toBe(true);
    expect(isInWardrobe({ url: 'https://s.example/p/8' }, garments)).toBe(false);
    expect(isInWardrobe({}, garments)).toBe(false);
  });
});

describe('mailItemPreset und applyPreset', () => {
  it('belegt Name, Marke, Größe, Kaufpreis, Zustand, Link und Kaufdatum vor', () => {
    expect(mailItemPreset({ name: 'Mantel', brand: 'COS', size: '36', price: 250, url: 'https://cos.example/m', orderedAt: '2026-11-20' })).toEqual({
      condition: 'like_new',
      name: 'Mantel',
      brand: 'COS',
      size: '36',
      price: 250,
      estNewPrice: 250,
      notes: 'https://cos.example/m',
      purchaseDate: '2026-11-20',
    });
    expect(mailItemPreset({ name: 'Schal', price: 0 })).toEqual({ condition: 'like_new', name: 'Schal' });
  });

  it('überschreibt die Erkennung nur mit vorhandenen Werten', () => {
    const fields = { name: 'Beiger Mantel', brand: 'Unbekannt', size: undefined as string | undefined, formality: 3, condition: 'good' as const };
    const merged = applyPreset(fields, { name: 'Wollmantel', brand: '', size: '36', condition: 'like_new' });
    expect(merged).toEqual({ name: 'Wollmantel', brand: 'Unbekannt', size: '36', formality: 3, condition: 'like_new' });
    expect(applyPreset(fields, undefined)).toEqual(fields);
  });
});

describe('largerImageUrl', () => {
  it('fragt bei bekannten Shop-CDNs eine größere Fassung an', () => {
    expect(largerImageUrl('https://img01.ztat.net/article/x.jpg?imwidth=156')).toBe('https://img01.ztat.net/article/x.jpg?imwidth=1024');
    expect(largerImageUrl('https://static.zara.net/photos/a.jpg?ts=1&w=150')).toBe('https://static.zara.net/photos/a.jpg?ts=1&w=1024');
    expect(largerImageUrl('https://m.media-amazon.com/images/I/71abc._SX38_SY50_CR,0,0,38,50_.jpg')).toBe('https://m.media-amazon.com/images/I/71abc._SL1200_.jpg');
    expect(largerImageUrl('https://cdn.aboutstatic.com/file/abc?width=120')).toBe('https://cdn.aboutstatic.com/file/abc?width=1024');
  });
  it('lässt unbekannte Adressen in Ruhe', () => {
    expect(largerImageUrl('https://shop.example/a.jpg')).toBeUndefined();
    expect(largerImageUrl('cid:abc')).toBeUndefined();
    expect(largerImageUrl('kein link')).toBeUndefined();
    expect(largerImageUrl('https://m.media-amazon.com/images/I/plain.jpg')).toBeUndefined();
  });
});

describe('parseMailAnswer', () => {
  it('liest JSON auch mit Text drumherum und prüft Nummern', () => {
    const r = parseMailAnswer('Hier: {"is_order": true, "shop": "Zara", "ordered_at": "2026-11-30", "items": [{"name": "Kleid", "image": 2, "link": 0}, {"name": "Gürtel", "image": "3"}]} fertig');
    expect(r.isOrder).toBe(true);
    expect(r.shop).toBe('Zara');
    expect(r.orderedAt).toBe('2026-11-30');
    expect(r.items.map((i) => [i.image, i.link])).toEqual([
      [2, undefined],
      [undefined, undefined],
    ]);
  });
  it('wertet Unlesbares und leere Listen als keine Bestellung', () => {
    expect(parseMailAnswer('nichts').isOrder).toBe(false);
    expect(parseMailAnswer('{kaputt}').isOrder).toBe(false);
    expect(parseMailAnswer('{"is_order": true, "items": []}').isOrder).toBe(false);
  });
});

describe('mailLogLine', () => {
  const base = { at: 0, items: 0, skipped: 0 };
  it('beschreibt jedes Ergebnis freundlich', () => {
    expect(mailLogLine({ ...base, status: 'ok', items: 3, shop: 'Zalando' })).toBe('Zalando · 3 Teile erkannt');
    expect(mailLogLine({ ...base, status: 'ok', items: 1, skipped: 1, shop: 'Zara' })).toBe('Zara · 1 Teil erkannt, 1 ohne Bild');
    expect(mailLogLine({ ...base, status: 'ok', skipped: 2 })).toBe('2 Teile erkannt, aber ohne Bild');
    expect(mailLogLine({ ...base, status: 'ok', shop: 'Zalando' })).toBe('Zalando · keine neuen Teile (schon übernommen)');
    expect(mailLogLine({ ...base, status: 'no_order' })).toBe('Keine Bestellung erkannt');
    expect(mailLogLine({ ...base, status: 'verify', code: '123456' })).toBe('Gmail-Bestätigungscode: 123456');
    expect(mailLogLine({ ...base, status: 'failed' })).toBe('Mail konnte nicht gelesen werden');
  });
});

describe('stripTracking', () => {
  it('entfernt Werbeparameter, lässt Produktparameter stehen', () => {
    expect(stripTracking('https://s.example/p/1?utm_source=mail&utm_medium=email')).toBe('https://s.example/p/1');
    expect(stripTracking('https://s.example/p?id=42&utm_campaign=x&fbclid=y')).toBe('https://s.example/p?id=42');
    expect(stripTracking('kaputt')).toBe('kaputt');
  });
});

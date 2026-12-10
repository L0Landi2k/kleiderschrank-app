import { describe, expect, it } from '@jest/globals';

import { formatPrice } from '../catalog';
import { needsPriceLookup, parsePriceAnswer, priceLookupInput, priceLookupKey, priceLookupRequest } from '../newPrice';
import { estimateResale, newPriceLine, sourceHost } from '../resale';

const shirt = { category: 'tops' as const, wearCount: 0 };

describe('Wertschätzung', () => {
  it('Hilfiger-Hemd für 60 € in sehr gutem Zustand liegt deutlich über 3 €', () => {
    const e = estimateResale({ ...shirt, brand: 'Tommy Hilfiger', condition: 'very_good', price: 60 });
    expect(e.basis).toBe('purchase');
    expect(e.tier).toBe('premium');
    expect(e.mid).toBeGreaterThanOrEqual(18);
    expect(e.mid).toBeLessThanOrEqual(30);
  });

  it('nutzt den gefundenen Neupreis vor der KI-Schätzung', () => {
    const e = estimateResale({ ...shirt, brand: 'Profuomo', condition: 'very_good', estNewPrice: 40, newPriceCheck: { key: 'k', at: 0, price: 80 } });
    expect(e.basis).toBe('web');
    expect(e.newPrice).toBe(80);
    expect(e.mid).toBeGreaterThanOrEqual(25);
  });

  it('der Kaufpreis geht vor der Onlinesuche', () => {
    const e = estimateResale({ ...shirt, brand: 'Profuomo', condition: 'good', price: 50, newPriceCheck: { key: 'k', at: 0, price: 80 } });
    expect(e.basis).toBe('purchase');
    expect(e.newPrice).toBe(50);
  });

  it('unbekannte Marke mit gefundenem Preis bekommt die passende Markenstufe', () => {
    const e = estimateResale({ ...shirt, brand: 'Kleinlabel', condition: 'good', newPriceCheck: { key: 'k', at: 0, price: 120 } });
    expect(e.tier).toBe('premium');
  });

  it('genannte, aber unbekannte Marke zählt nicht als Billigware', () => {
    const known = estimateResale({ ...shirt, brand: 'Kleinlabel', condition: 'good' });
    const none = estimateResale({ ...shirt, condition: 'good' });
    expect(known.newPrice).toBeGreaterThan(none.newPrice);
  });

  it('deckelt Fehltreffer der Suche', () => {
    const e = estimateResale({ ...shirt, brand: 'H&M', condition: 'good', newPriceCheck: { key: 'k', at: 0, price: 5000 } });
    expect(e.newPrice).toBeLessThanOrEqual(20 * 8);
  });
});

describe('Neupreis-Suche', () => {
  const g = { brand: 'Tommy Hilfiger', category: 'tops' as const, subcategory: 'Hemd', gender: 'men' as const, name: 'Hellblaues Hemd' };

  it('Schlüssel aus Marke, Art und Damen/Herren, unabhängig von Schreibweise und Name', () => {
    const a = priceLookupKey(priceLookupInput(g)!);
    const b = priceLookupKey(priceLookupInput({ ...g, brand: ' TOMMY  hilfiger', name: 'Weißes Hemd' })!);
    expect(a).toBe(b);
    expect(a).toBe('v1|tommy hilfiger|hemd|men');
  });

  it('sucht nur bei Marke, ohne Kaufpreis, nicht für Demo-Teile und nur einmal je Schlüssel', () => {
    expect(needsPriceLookup(g)).toBe(true);
    expect(needsPriceLookup({ ...g, brand: undefined })).toBe(false);
    expect(needsPriceLookup({ ...g, price: 40 })).toBe(false);
    expect(needsPriceLookup({ ...g, demo: true })).toBe(false);
    expect(needsPriceLookup({ ...g, newPriceCheck: { key: priceLookupKey(priceLookupInput(g)!), at: 1 } })).toBe(false);
    expect(needsPriceLookup({ ...g, newPriceCheck: { key: 'v1|anderes|hemd|men', at: 1 } })).toBe(true);
  });

  it('Anfrage nutzt Haiku mit begrenzter Websuche', () => {
    const r = priceLookupRequest(priceLookupInput(g)!);
    expect(r.model).toBe('claude-haiku-5-5');
    expect(r.tools[0].max_uses).toBe(2);
    expect(r.messages[0].content).toContain('Tommy Hilfiger');
  });

  it('liest das letzte JSON aus der Antwort', () => {
    const text = 'Gefunden bei Zalando.\n{"price_eur": 79.95, "low_eur": 59, "high_eur": 99, "source_url": "https://www.zalando.de/x"}';
    expect(parsePriceAnswer(text, 'tops')).toEqual({ price: 80, low: 59, high: 99, source: 'https://www.zalando.de/x' });
  });

  it('verwirft fehlende oder unplausible Preise', () => {
    expect(parsePriceAnswer('{"price_eur": null, "source_url": ""}', 'tops')).toEqual({});
    expect(parsePriceAnswer('{"price_eur": 1, "source_url": ""}', 'tops')).toEqual({});
    expect(parsePriceAnswer('kein JSON', 'tops')).toEqual({});
  });
});

describe('Neupreis-Anzeige', () => {
  it('zeigt den gefundenen Neupreis mit Spanne und Quelle', () => {
    const check = { key: 'k', at: 0, price: 80, low: 59, high: 99, source: 'https://www.zalando.de/hemd' };
    const e = estimateResale({ category: 'tops', wearCount: 0, brand: 'Profuomo', condition: 'very_good', newPriceCheck: check });
    expect(newPriceLine(e, check)).toBe('Neupreis laut Onlinesuche: ca. 80 € (59–99 €)');
    expect(sourceHost(check.source)).toBe('zalando.de');
  });

  it('nennt auch Kaufpreis und Schätzungen mit Betrag', () => {
    // Kaufpreis wie in Kachel und Detailkopf mit Cent (formatPrice), kein gerundetes „35 €“.
    expect(newPriceLine({ basis: 'purchase', newPrice: 34.95 })).toBe(`Dein Kaufpreis: ${formatPrice(34.95)}`);
    expect(newPriceLine({ basis: 'purchase', newPrice: 34.95 })).toMatch(/34,95/);
    expect(newPriceLine({ basis: 'table', newPrice: 20 })).toContain('20 €');
  });
});

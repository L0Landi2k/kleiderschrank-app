import { describe, expect, it } from '@jest/globals';

import { planStaleNotification, nextSundayMorning } from '@/services/reminders/plan';

import { allOccasions, isExcluded, matchesOccasion, resolveOccasion } from '../occasions';
import { bagSizeOf, scoreOutfit, suggestOutfits } from '../outfitEngine';
import { brandTierOf, conditionOf, estimateResale, listingText, wardrobeValue } from '../resale';
import { activeGarments, idleDays, staleGarments } from '../rotation';
import { EMPTY_PREFS, type ColorName, type CustomOccasion, type Garment } from '../types';

const TODAY = '2026-11-27'; // Freitag, Herbst
const DAY = 86_400_000;
const at = (iso: string) => new Date(`${iso}T12:00:00`).getTime();

let seq = 0;
function g(partial: Partial<Garment> & Pick<Garment, 'category'>, color: ColorName = 'black'): Garment {
  seq++;
  return {
    id: partial.id ?? `g${seq}`,
    createdAt: at('2026-01-01'),
    imageUri: '',
    aspect: 0.75,
    subcategory: '',
    name: partial.name ?? `Teil ${seq}`,
    colors: [{ name: color, hex: '#000000', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: [],
    occasions: ['business_casual', 'casual'],
    formality: 3,
    styleTags: [],
    favorite: false,
    wearCount: 0,
    ...partial,
  };
}

const BRUNCH: CustomOccasion = {
  id: 'custom_brunch',
  createdAt: 1,
  label: 'Brunch mit der Familie',
  icon: 'restaurant-outline',
  formality: [2, 3],
  includes: ['casual'],
  excludeTerms: ['Jogginghose'],
  preferTerms: ['Jeans', 'Pullover'],
};

function basics(): Garment[] {
  return [
    g({ category: 'tops', subcategory: 'Pullover', name: 'Cremefarbener Strickpullover', formality: 2 }, 'cream'),
    g({ category: 'tops', subcategory: 'T-Shirt', name: 'Weißes T-Shirt', formality: 2 }, 'white'),
    g({ category: 'tops', subcategory: 'Bluse', name: 'Hellblaue Bluse' }, 'lightblue'),
    g({ category: 'bottoms', subcategory: 'Jeans', name: 'Lockere Jeans', formality: 2, fit: 'loose' }, 'denim'),
    g({ category: 'bottoms', subcategory: 'Jogginghose', name: 'Graue Jogginghose', formality: 1, occasions: ['casual', 'lounge'] }, 'grey'),
    g({ category: 'bottoms', subcategory: 'Sweatpants', name: 'Schwarze Sweatpants', formality: 1, occasions: ['casual', 'lounge'] }, 'black'),
    g({ category: 'bottoms', subcategory: 'Chino', name: 'Beige Chino' }, 'beige'),
    g({ category: 'shoes', subcategory: 'Sneaker', name: 'Weiße Sneaker', formality: 2 }, 'white'),
    g({ category: 'outerwear', subcategory: 'Mantel', name: 'Camel Mantel' }, 'camel'),
  ];
}

describe('eigene Anlässe', () => {
  it('haben dieselben Felder wie eingebaute Anlässe', () => {
    const rules = allOccasions([BRUNCH]);
    expect(rules[0].id).toBe('custom_brunch');
    const keys = Object.keys(rules[0]).sort();
    for (const r of rules) expect(Object.keys(r).sort()).toEqual(keys);
  });

  it('übernehmen Teile der eingeschlossenen Anlässe und schließen Begriffe samt Synonymen aus', () => {
    const rule = resolveOccasion('custom_brunch', [BRUNCH]);
    const [pullover, , , jeans, jogger, sweat] = basics();
    expect(matchesOccasion(pullover, rule)).toBe(true);
    expect(isExcluded(jeans, rule)).toBe(false);
    expect(isExcluded(jogger, rule)).toBe(true);
    expect(isExcluded(sweat, rule)).toBe(true);
  });

  it('schlagen nie ein ausgeschlossenes Teil vor und bevorzugen Wünsche', () => {
    const wardrobe = basics();
    const ids = new Set(wardrobe.filter((x) => /jogging|sweatpants/i.test(x.subcategory)).map((x) => x.id));
    for (let seed = 1; seed <= 5; seed++) {
      const list = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'custom_brunch', customOccasions: [BRUNCH], today: TODAY, seed });
      expect(list.length).toBeGreaterThan(0);
      for (const s of list) {
        expect(s.occasion).toBe('custom_brunch');
        expect(s.garmentIds.some((id) => ids.has(id))).toBe(false);
      }
      expect(list[0].reasons.join(' ')).toMatch(/Brunch mit der Familie/);
    }
  });

  it('ohne Ausschluss kann die Jogginghose bei Casual vorkommen (Gegenprobe)', () => {
    const wardrobe = basics().filter((x) => x.category !== 'bottoms' || /jogging/i.test(x.subcategory));
    const list = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY });
    expect(list.length).toBeGreaterThan(0);
  });

  it('unbekannte Kennung fällt auf Casual zurück', () => {
    expect(resolveOccasion('custom_weg', []).id).toBe('casual');
  });

  it('eingebaute Anlässe bringen sinnvolle Ausschlüsse mit', () => {
    const jogger = basics()[4];
    expect(isExcluded(jogger, resolveOccasion('business'))).toBe(true);
    expect(isExcluded(jogger, resolveOccasion('lounge'))).toBe(false);
  });
});

describe('Taschen', () => {
  const clutch = () => g({ category: 'bags', subcategory: 'Clutch', name: 'Schwarze Clutch', occasions: ['evening', 'festive', 'date'], formality: 4 }, 'black');
  const shopper = () => g({ category: 'bags', subcategory: 'Shopper', name: 'Brauner Shopper', occasions: ['casual', 'business_casual'], formality: 3 }, 'brown');

  it('schätzt die Größe aus der Art', () => {
    expect(bagSizeOf(clutch())).toBe('mini');
    expect(bagSizeOf(shopper())).toBe('large');
    expect(bagSizeOf(g({ category: 'bags', subcategory: 'Handtasche' }))).toBe('medium');
    expect(bagSizeOf(g({ category: 'bags', subcategory: 'Shopper', bagSize: 'small' }))).toBe('small');
  });

  it('ergänzen Vorschläge und passen in der Größe zum Anlass', () => {
    const evening = [
      g({ category: 'dresses', name: 'Schwarzes Kleid', occasions: ['evening', 'festive'], formality: 4 }, 'black'),
      g({ category: 'dresses', name: 'Bordeaux Kleid', occasions: ['evening', 'festive'], formality: 4 }, 'burgundy'),
      g({ category: 'shoes', subcategory: 'Pumps', name: 'Schwarze Pumps', occasions: ['evening', 'festive'], formality: 4 }, 'black'),
      clutch(),
      shopper(),
    ];
    const list = suggestOutfits(evening, EMPTY_PREFS, { occasion: 'evening', today: TODAY });
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) {
      const bag = s.garmentIds.map((id) => evening.find((x) => x.id === id)!).find((x) => x.category === 'bags');
      expect(bag?.subcategory).toBe('Clutch');
    }
  });

  it('bewertet die zu den Schuhen passende Tasche besser als eine, die sich beißt', () => {
    const top = g({ category: 'tops' }, 'white');
    const bottom = g({ category: 'bottoms' }, 'navy');
    const shoes = g({ category: 'shoes' }, 'brown');
    const match = g({ category: 'bags', subcategory: 'Handtasche' }, 'brown');
    const clash = g({ category: 'bags', subcategory: 'Handtasche' }, 'pink');
    const a = scoreOutfit([top, bottom, shoes, match], 'casual', EMPTY_PREFS, TODAY);
    const b = scoreOutfit([top, bottom, shoes, clash], 'casual', EMPTY_PREFS, TODAY);
    expect(a.score).toBeGreaterThan(b.score);
    expect(a.reasons).toContain('Tasche passend zu den Schuhen');
  });

  it('bagMode „none“ lässt Taschen weg, „optional“ nimmt nur zum Anlass getaggte', () => {
    const wardrobe = [...basics(), g({ category: 'bags', subcategory: 'Handtasche', occasions: ['evening'] }, 'beige')];
    const none = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, bagMode: 'none' });
    const optional = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, bagMode: 'optional' });
    const preferred = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY });
    const hasBag = (ids: string[]) => ids.some((id) => wardrobe.find((x) => x.id === id)?.category === 'bags');
    expect(none.some((s) => hasBag(s.garmentIds))).toBe(false);
    expect(optional.some((s) => hasBag(s.garmentIds))).toBe(false);
    expect(preferred.some((s) => hasBag(s.garmentIds))).toBe(true);
  });
});

describe('Rotation', () => {
  it('erkennt Ladenhüter nach Tagen, Saison, „Behalten“ und Archiv', () => {
    const fresh = g({ category: 'tops', lastWornAt: '2026-11-20' });
    const old = g({ category: 'tops', lastWornAt: '2026-06-01' });
    const never = g({ category: 'tops' });
    const summer = g({ category: 'tops', lastWornAt: '2026-06-01', seasons: ['summer'] });
    const kept = g({ category: 'tops', lastWornAt: '2026-06-01', keepUntil: '2026-12-31' });
    const archived = g({ category: 'tops', lastWornAt: '2026-06-01', archivedAt: 5 });
    const list = staleGarments([fresh, old, never, summer, kept, archived], { today: TODAY, staleDays: 90 });
    expect(list.map((s) => s.garment.id)).toEqual([never.id, old.id]);
    expect(list[0].neverWorn).toBe(true);
    expect(idleDays(old, TODAY)).toBe(179);
    expect(activeGarments([fresh, archived])).toEqual([fresh]);
  });

  it('neue Teile sind keine Ladenhüter', () => {
    const fresh = g({ category: 'tops', createdAt: at(TODAY) - 10 * DAY });
    expect(staleGarments([fresh], { today: TODAY })).toEqual([]);
  });

  it('aussortierte Teile kommen in keinem Vorschlag vor', () => {
    const wardrobe = basics();
    const out = wardrobe.find((x) => x.subcategory === 'Jeans')!;
    out.archivedAt = 1;
    for (let seed = 1; seed <= 4; seed++) {
      const list = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, seed });
      expect(list.some((s) => s.garmentIds.includes(out.id))).toBe(false);
    }
  });

  it('holt einen Ladenhüter in die Vorschläge zurück', () => {
    const wardrobe = [
      ...basics(),
      g({ category: 'tops', name: 'Top A' }, 'white'),
      g({ category: 'tops', name: 'Top B' }, 'navy'),
      g({ category: 'bottoms', name: 'Hose A' }, 'navy'),
      g({ category: 'bottoms', name: 'Hose B' }, 'grey'),
    ];
    const rescue = wardrobe.find((x) => x.name === 'Hellblaue Bluse')!;
    let hits = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const list = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'business_casual', today: TODAY, seed, rescueIds: [rescue.id] });
      const s = list.find((x) => x.garmentIds.includes(rescue.id));
      if (s) {
        hits++;
        expect(s.reasons[0]).toBe('Holt einen Ladenhüter zurück');
      }
    }
    expect(hits).toBe(6);
  });

  it('„Outfit mit diesem Teil“: jedes Ergebnis enthält das Teil', () => {
    const wardrobe = basics();
    const anchor = wardrobe.find((x) => x.name === 'Beige Chino')!;
    const list = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, anchorGarmentId: anchor.id });
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) expect(s.garmentIds).toContain(anchor.id);
  });

  it('plant die Benachrichtigung für Sonntagvormittag und wechselt die Teile durch', () => {
    const now = new Date(2026, 10, 27, 9, 0); // Freitag
    const sunday = nextSundayMorning(now);
    expect([sunday.getDay(), sunday.getHours(), sunday.getDate()]).toEqual([0, 11, 29]);
    const a = g({ category: 'tops', name: 'Gelbe Jacke', lastWornAt: '2026-05-01' });
    const b = g({ category: 'tops', name: 'Rote Bluse', lastWornAt: '2026-06-01' });
    const first = planStaleNotification([a, b], { now, staleDays: 90, notified: {} })!;
    expect(first.garmentId).toBe(a.id);
    expect(first.body).toContain('Gelbe Jacke');
    expect(first.title).toContain('2 Teile');
    const second = planStaleNotification([a, b], { now, staleDays: 90, notified: { [a.id]: '2026-11-22' } })!;
    expect(second.garmentId).toBe(b.id);
    expect(planStaleNotification([a, b], { now, staleDays: 90, notified: { [a.id]: '2026-11-22', [b.id]: '2026-11-15' } })).toBeNull();
    expect(planStaleNotification([g({ category: 'tops', lastWornAt: '2026-11-26' })], { now, staleDays: 90, notified: {} })).toBeNull();
  });
});

describe('Wertschätzung', () => {
  it('Luxus ist deutlich mehr wert als günstige Ware', () => {
    const lv = estimateResale(g({ category: 'outerwear', brand: 'Louis Vuitton' }));
    const hm = estimateResale(g({ category: 'tops', brand: 'H&M', subcategory: 'T-Shirt' }));
    expect(lv.tier).toBe('luxury');
    expect(hm.tier).toBe('fast_fashion');
    expect(lv.low).toBeGreaterThan(300);
    expect(hm.high).toBeLessThanOrEqual(10);
    expect(hm.low).toBeGreaterThanOrEqual(2);
  });

  it('ohne Marke vorsichtig nahe günstiger Ware, aber unter Mittelklasse', () => {
    const unknown = estimateResale(g({ category: 'tops' }));
    const cheap = estimateResale(g({ category: 'tops', brand: 'Primark' }));
    const mid = estimateResale(g({ category: 'tops', brand: 'Esprit' }));
    expect(unknown.mid).toBeGreaterThanOrEqual(cheap.mid);
    expect(unknown.mid).toBeLessThan(mid.mid);
    expect(brandTierOf({ brand: 'Irgendeine Boutique' })).toBe('unknown');
    expect(brandTierOf({ brand: 'irgendwas', brandTier: 'premium' })).toBe('premium');
  });

  it('Zustand und häufiges Tragen senken den Wert; der Kaufpreis geht vor', () => {
    const base = { category: 'bottoms' as const, brand: 'Zara' };
    const fresh = estimateResale(g({ ...base, condition: 'like_new' }));
    const worn = estimateResale(g({ ...base, condition: 'worn' }));
    expect(fresh.mid).toBeGreaterThan(worn.mid);
    expect(conditionOf({ condition: 'like_new', wearCount: 80 })).toBe('worn');
    expect(conditionOf({ condition: undefined, wearCount: 0 })).toBe('good');
    const paid = estimateResale(g({ ...base, price: 200 }));
    expect(paid.basis).toBe('purchase');
    expect(paid.mid).toBeGreaterThan(estimateResale(g(base)).mid);
    expect(paid.low).toBeLessThanOrEqual(paid.mid);
    expect(paid.mid).toBeLessThanOrEqual(paid.high);
  });

  it('deckelt überzogene KI-Neupreise', () => {
    const e = estimateResale(g({ category: 'tops', brand: 'H&M', estNewPrice: 5000 }));
    expect(e.newPrice).toBe(80);
  });

  it('Schrankwert summiert, Anzeigentext nennt Marke, Größe und Zustand', () => {
    const items = [g({ category: 'tops', brand: 'COS' }), g({ category: 'shoes', brand: 'Nike' })];
    const v = wardrobeValue(items);
    expect(v.count).toBe(2);
    expect(v.mid).toBe(estimateResale(items[0]).mid + estimateResale(items[1]).mid);
    const text = listingText(g({ category: 'outerwear', brand: 'Boss', name: 'Wollmantel', size: '38', conditionNotes: 'leichtes Pilling' }, 'camel'));
    expect(text.title).toBe('Boss Wollmantel Gr. 38');
    expect(text.body).toContain('Größe: 38');
    expect(text.body).toContain('leichtes Pilling');
    expect(text.price).toBeGreaterThan(0);
  });
});

describe('wenige Basen', () => {
  it('ein einzelnes Kleid ergibt mehrere Varianten mit anderen Schuhen und Jacken', () => {
    const wardrobe = [
      g({ category: 'dresses', name: 'Kleid', occasions: ['casual'] }, 'navy'),
      g({ category: 'shoes', name: 'Schuhe A', occasions: ['casual'] }, 'white'),
      g({ category: 'shoes', name: 'Schuhe B', occasions: ['casual'] }, 'black'),
      g({ category: 'shoes', name: 'Schuhe C', occasions: ['casual'] }, 'camel'),
      g({ category: 'outerwear', name: 'Jacke A', occasions: ['casual'] }, 'beige'),
      g({ category: 'outerwear', name: 'Jacke B', occasions: ['casual'] }, 'grey'),
    ];
    const list = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, anchorGarmentId: wardrobe[0].id });
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(new Set(list.map((s) => s.key)).size).toBe(list.length);
  });
});

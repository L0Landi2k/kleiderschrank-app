import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { pairKey } from '../color';
import { resolveOccasion } from '../occasions';
import {
  applyFeedback,
  colorPairScore,
  decayPrefs,
  learnedHints,
  lessOf,
  lessTargets,
  PREF_HALF_LIFE_DAYS,
  missingForOutfits,
  outfitKey,
  scoreOutfit,
  suggestOutfits,
} from '../outfitEngine';
import { COLOR_NAMES, EMPTY_PREFS, type ColorName, type Garment, type StylePrefs } from '../types';

const TODAY = '2026-11-27'; // Freitag, Herbst

function demoWardrobe(): Garment[] {
  return DEMO_ITEMS.map(({ key, ...fields }, i) => ({
    ...fields,
    id: key,
    createdAt: i,
    imageUri: `${key}.png`,
    favorite: false,
    wearCount: 0,
  }));
}

let seq = 0;
function g(partial: Partial<Garment> & Pick<Garment, 'category'>, color: ColorName = 'black'): Garment {
  seq++;
  return {
    id: partial.id ?? `g${seq}`,
    createdAt: seq,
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

describe('colorPairScore', () => {
  it('ist symmetrisch für alle Farbpaare', () => {
    for (const a of COLOR_NAMES) {
      for (const b of COLOR_NAMES) {
        expect(colorPairScore(a, b)).toBe(colorPairScore(b, a));
        expect(colorPairScore(a, b, { formal: true })).toBe(colorPairScore(b, a, { formal: true }));
      }
    }
  });

  it('bewertet Klassiker besser als neutrale Paare und diese besser als Clashes', () => {
    expect(colorPairScore('navy', 'beige')).toBeGreaterThan(colorPairScore('grey', 'khaki'));
    expect(colorPairScore('grey', 'khaki')).toBeGreaterThan(colorPairScore('red', 'pink'));
    expect(colorPairScore('red', 'orange')).toBeLessThan(0);
    expect(colorPairScore('olive', 'cream')).toBe(1);
  });

  it('kennt Braun+Schwarz nur bei formellen Anlässen als unpassend', () => {
    expect(colorPairScore('brown', 'black')).toBeGreaterThan(0);
    expect(colorPairScore('brown', 'black', { formal: true })).toBeLessThan(0);
  });

  it('liegt immer im Bereich −1..1', () => {
    for (const a of COLOR_NAMES)
      for (const b of COLOR_NAMES) {
        const s = colorPairScore(a, b);
        expect(s).toBeGreaterThanOrEqual(-1);
        expect(s).toBeLessThanOrEqual(1);
      }
  });
});

describe('scoreOutfit', () => {
  it('bewertet ein klassisches Outfit höher als ein Farb-Clash', () => {
    const classic = [g({ category: 'tops' }, 'navy'), g({ category: 'bottoms' }, 'beige'), g({ category: 'shoes' }, 'camel')];
    const clash = [g({ category: 'tops' }, 'red'), g({ category: 'bottoms' }, 'pink'), g({ category: 'shoes' }, 'orange')];
    const a = scoreOutfit(classic, 'business_casual', EMPTY_PREFS, TODAY);
    const b = scoreOutfit(clash, 'business_casual', EMPTY_PREFS, TODAY);
    expect(a.score).toBeGreaterThan(b.score + 15);
    expect(a.reasons.length).toBeGreaterThanOrEqual(2);
    expect(a.reasons.length).toBeLessThanOrEqual(3);
    expect(a.score).toBeLessThanOrEqual(100);
  });

  it('straft zwei starke Muster und kürzlich getragene Teile ab', () => {
    const solid = [g({ category: 'tops' }, 'white'), g({ category: 'bottoms' }, 'navy')];
    const patterns = [
      g({ category: 'tops', pattern: 'floral' }, 'white'),
      g({ category: 'bottoms', pattern: 'checked' }, 'navy'),
    ];
    const worn = [g({ category: 'tops', lastWornAt: '2026-11-26' }, 'white'), g({ category: 'bottoms' }, 'navy')];
    const base = scoreOutfit(solid, 'casual', EMPTY_PREFS, TODAY).score;
    expect(scoreOutfit(patterns, 'casual', EMPTY_PREFS, TODAY).score).toBeLessThan(base);
    expect(scoreOutfit(worn, 'casual', EMPTY_PREFS, TODAY).score).toBeLessThan(base);
  });

  it('erkennt Ton in Ton', () => {
    const r = scoreOutfit([g({ category: 'tops' }, 'cream'), g({ category: 'bottoms' }, 'camel')], 'casual', EMPTY_PREFS, TODAY);
    expect(r.title).toBe('Ton in Ton');
  });
});

describe('suggestOutfits', () => {
  const wardrobe = demoWardrobe();

  it('liefert bis zu 6 vollständige, sortierte Vorschläge aus dem Demo-Schrank', () => {
    const res = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'business_casual', today: TODAY, seed: 1 });
    expect(res).toHaveLength(6);
    const byId = new Map(wardrobe.map((x) => [x.id, x]));
    for (const s of res) {
      const cats = s.garmentIds.map((id) => byId.get(id)!.category);
      const hasBase = cats.includes('dresses') || (cats.includes('tops') && cats.includes('bottoms'));
      expect(hasBase).toBe(true);
      expect(cats).toContain('shoes');
      expect(cats.filter((c) => c === 'accessories').length).toBeLessThanOrEqual(1);
      expect(s.key).toBe(outfitKey(s.garmentIds));
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.reasons.length).toBeGreaterThan(0);
    }
    for (let i = 1; i < res.length; i++) expect(res[i - 1].score).toBeGreaterThanOrEqual(res[i].score);
  });

  it('filtert nach Anlass (Business Casual enthält keine reinen Sport-Teile)', () => {
    const res = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'business_casual', today: TODAY, seed: 3 });
    const ids = res.flatMap((s) => s.garmentIds);
    // T-Shirts d27/d28 sind nur casual/lounge/sporty.
    expect(ids).not.toContain('d27');
    expect(ids).not.toContain('d28');
  });

  it('lockert den Anlass-Filter, wenn zu wenige Teile passen', () => {
    const small = [
      g({ category: 'tops', occasions: ['casual'], formality: 4 }, 'white'),
      g({ category: 'bottoms', occasions: ['casual'], formality: 4 }, 'navy'),
    ];
    expect(suggestOutfits(small, EMPTY_PREFS, { occasion: 'business', today: TODAY })).toHaveLength(1);
  });

  it('ist deterministisch je Seed und variiert mit anderem Seed', () => {
    const a = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, seed: 7 });
    const b = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, seed: 7 });
    const c = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, seed: 8 });
    expect(a).toEqual(b);
    expect(c.map((s) => s.key)).not.toEqual(a.map((s) => s.key));
    const avg = (l: typeof a) => l.reduce((x, s) => x + s.score, 0) / l.length;
    expect(avg(c)).toBeGreaterThan(avg(a) - 10);
  });

  it('enthält in jedem Vorschlag das Ankerteil', () => {
    for (const anchor of ['d13', 'd07', 'd02', 'd19']) {
      const res = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, anchorGarmentId: anchor });
      expect(res.length).toBeGreaterThan(0);
      for (const s of res) expect(s.garmentIds).toContain(anchor);
    }
  });

  it('schließt ausgeschlossene Schlüssel aus', () => {
    const first = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, seed: 2 });
    const keys = first.map((s) => s.key);
    const next = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, seed: 2, excludeKeys: keys });
    expect(next.length).toBeGreaterThan(0);
    for (const s of next) expect(keys).not.toContain(s.key);
  });

  it('ist abwechslungsreich: kein Hauptteil in mehr als der Hälfte der Vorschläge', () => {
    const res = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: TODAY, seed: 1 });
    const byId = new Map(wardrobe.map((x) => [x.id, x]));
    const counts = new Map<string, number>();
    for (const s of res)
      for (const id of s.garmentIds)
        if (['tops', 'bottoms', 'dresses'].includes(byId.get(id)!.category)) counts.set(id, (counts.get(id) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(Math.ceil(res.length / 2));
    expect(new Set(res.map((s) => s.key)).size).toBe(res.length);
  });

  it('erzeugt Outfits ohne Schuhe, wenn keine vorhanden sind', () => {
    const noShoes = wardrobe.filter((x) => x.category !== 'shoes');
    const res = suggestOutfits(noShoes, EMPTY_PREFS, { occasion: 'casual', today: TODAY });
    expect(res.length).toBeGreaterThan(0);
  });

  it('kommt mit leeren und unvollständigen Schränken zurecht', () => {
    expect(suggestOutfits([], EMPTY_PREFS, { occasion: 'casual' })).toEqual([]);
    const onlyTops = [g({ category: 'tops' }), g({ category: 'shoes' })];
    expect(suggestOutfits(onlyTops, EMPTY_PREFS, { occasion: 'casual', today: TODAY })).toEqual([]);
    expect(missingForOutfits([])).toMatch(/Kleidungsstücke/);
    expect(missingForOutfits(onlyTops)).toMatch(/Hose/);
    expect(missingForOutfits([g({ category: 'bottoms' })])).toMatch(/Oberteil/);
    expect(missingForOutfits([g({ category: 'dresses' })])).toBeNull();
    expect(missingForOutfits(wardrobe)).toBeNull();
  });

  it('schlägt heute Getragenes nicht gleich wieder vor, obwohl „getragen“ die Vorlieben stärkt', () => {
    const first = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'business_casual', today: TODAY })[0];
    const prefs = applyFeedback(EMPTY_PREFS, { at: 0, garmentIds: first.garmentIds, verdict: 'worn' }, wardrobe);
    const worn = wardrobe.map((x) => (first.garmentIds.includes(x.id) ? { ...x, lastWornAt: TODAY, wearCount: 1 } : x));
    const next = suggestOutfits(worn, prefs, { occasion: 'business_casual', today: TODAY, seed: 2 })[0];
    const byId = new Map(wardrobe.map((x) => [x.id, x]));
    const core = (ids: string[]) => ids.filter((id) => ['tops', 'bottoms', 'dresses'].includes(byId.get(id)!.category));
    expect(core(next.garmentIds).some((id) => core(first.garmentIds).includes(id))).toBe(false);
  });

  it('ist schnell mit 300 Teilen', () => {
    const cats = ['tops', 'tops', 'tops', 'bottoms', 'bottoms', 'dresses', 'outerwear', 'shoes', 'shoes', 'accessories'] as const;
    const occ = ['business', 'business_casual', 'casual', 'evening', 'date'] as const;
    const big: Garment[] = [];
    for (let i = 0; i < 300; i++) {
      big.push(
        g(
          {
            id: `s${i}`,
            category: cats[i % cats.length],
            formality: 1 + (i % 5),
            occasions: [occ[i % 5], occ[(i * 7) % 5]],
            pattern: i % 9 === 0 ? 'floral' : 'solid',
            styleTags: [`tag${i % 6}`],
            colors: [
              { name: COLOR_NAMES[(i * 3) % COLOR_NAMES.length], hex: '#888888', share: 0.8 },
              { name: COLOR_NAMES[(i * 5) % COLOR_NAMES.length], hex: '#888888', share: 0.2 },
            ],
          },
          'black',
        ),
      );
    }
    suggestOutfits(big, EMPTY_PREFS, { occasion: 'business_casual', today: TODAY }); // Aufwärmen
    const t0 = Date.now();
    const res = suggestOutfits(big, EMPTY_PREFS, { occasion: 'business_casual', today: TODAY, seed: 5 });
    const ms = Date.now() - t0;
    expect(res).toHaveLength(6);
    expect(ms).toBeLessThan(250); // Ziel < 100 ms; Puffer für langsame CI
  });
});

describe('suggestOutfits mit Wetter', () => {
  const WINTER_DAY = '2026-12-01';
  const SUMMER_DAY = '2026-07-10';
  /** Ganzjahres-Schrank: drei Oberteile, drei Hosen, zwei Jacken, zwei Paar Schuhe. */
  function allYear(): Garment[] {
    return [
      g({ id: 'top1', category: 'tops' }, 'white'),
      g({ id: 'top2', category: 'tops' }, 'cream'),
      g({ id: 'top3', category: 'tops' }, 'lightblue'),
      g({ id: 'bot1', category: 'bottoms' }, 'navy'),
      g({ id: 'bot2', category: 'bottoms' }, 'beige'),
      g({ id: 'bot3', category: 'bottoms' }, 'denim'),
      g({ id: 'coat1', category: 'outerwear' }, 'camel'),
      g({ id: 'coat2', category: 'outerwear' }, 'navy'),
      g({ id: 'boots', category: 'shoes', subcategory: 'Stiefeletten' }, 'brown'),
      g({ id: 'sneak', category: 'shoes', subcategory: 'Sneaker' }, 'white'),
    ];
  }
  const hasCoat = (ids: string[]) => ids.some((id) => id.startsWith('coat'));

  it('warmer Wintertag: keine Pflicht-Jacke', () => {
    const wardrobe = allYear();
    const plain = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'business_casual', today: WINTER_DAY });
    expect(plain.length).toBeGreaterThan(0);
    expect(plain.every((s) => hasCoat(s.garmentIds))).toBe(true);
    const warm = suggestOutfits(wardrobe, EMPTY_PREFS, {
      occasion: 'business_casual',
      today: WINTER_DAY,
      weather: { season: 'summer', outer: 'none' },
    });
    expect(warm).toHaveLength(plain.length);
    expect(warm.some((s) => hasCoat(s.garmentIds))).toBe(false);
  });

  it('kalter Sommertag: Jacke Pflicht, wenn vorhanden', () => {
    const wardrobe = allYear();
    const plain = suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: 'casual', today: SUMMER_DAY });
    expect(plain.some((s) => hasCoat(s.garmentIds))).toBe(false);
    const cold = suggestOutfits(wardrobe, EMPTY_PREFS, {
      occasion: 'casual',
      today: SUMMER_DAY,
      weather: { season: 'winter', outer: 'required' },
    });
    expect(cold.length).toBeGreaterThan(0);
    expect(cold.every((s) => hasCoat(s.garmentIds))).toBe(true);
  });

  it('ein Anker-Teil aus „Jacken“ bleibt Pflicht, auch wenn das Wetter keine Jacke braucht', () => {
    const res = suggestOutfits(allYear(), EMPTY_PREFS, {
      occasion: 'casual',
      today: SUMMER_DAY,
      anchorGarmentId: 'coat1',
      weather: { season: 'summer', outer: 'none' },
    });
    expect(res.length).toBeGreaterThan(0);
    for (const s of res) expect(s.garmentIds).toContain('coat1');
  });

  it('nutzt die Wetter-Jahreszeit statt der Kalender-Jahreszeit', () => {
    const wardrobe = [
      ...allYear(),
      g({ id: 'linen', category: 'tops', seasons: ['summer'] }, 'white'),
      g({ id: 'knit', category: 'tops', seasons: ['winter'] }, 'grey'),
    ];
    const warm = suggestOutfits(wardrobe, EMPTY_PREFS, {
      occasion: 'casual',
      today: WINTER_DAY,
      count: 12,
      weather: { season: 'summer', outer: 'none' },
    });
    const ids = warm.flatMap((s) => s.garmentIds);
    expect(ids).toContain('linen');
    expect(ids).not.toContain('knit');
  });

  it('Rückfall: passt kaum etwas zum Wetter, nie weniger Vorschläge als ohne Wetter', () => {
    const summerOnly = (x: Garment): Garment => ({ ...x, seasons: ['summer'] });
    const wardrobe = [
      ...allYear().map(summerOnly),
      g({ id: 'wtop', category: 'tops', seasons: ['winter'] }, 'grey'),
      g({ id: 'wbot', category: 'bottoms', seasons: ['winter'] }, 'black'),
    ];
    const opts = { occasion: 'casual' as const, today: SUMMER_DAY };
    const plain = suggestOutfits(wardrobe, EMPTY_PREFS, opts);
    const cold = suggestOutfits(wardrobe, EMPTY_PREFS, { ...opts, weather: { season: 'winter', outer: 'required' } });
    expect(plain).toHaveLength(6);
    expect(cold.length).toBeGreaterThanOrEqual(plain.length);
    expect(new Set(cold.map((s) => s.key)).size).toBe(cold.length);
    // Das, was zum Wetter passt, steht vorn.
    expect(cold[0].garmentIds).toEqual(expect.arrayContaining(['wtop', 'wbot']));
  });

  it('Regen: offene Schuhe nur, wenn nichts anderes da ist', () => {
    const wardrobe = [...allYear().filter((x) => x.id !== 'sneak'), g({ id: 'sandal', category: 'shoes', subcategory: 'Sandalen', favorite: true }, 'white')];
    const opts = { occasion: 'casual' as const, today: SUMMER_DAY, seed: 4 };
    const dry = suggestOutfits(wardrobe, EMPTY_PREFS, { ...opts, weather: { season: 'summer', outer: 'none' } });
    expect(dry.some((s) => s.garmentIds.includes('sandal'))).toBe(true);
    const wet = suggestOutfits(wardrobe, EMPTY_PREFS, { ...opts, weather: { season: 'summer', outer: 'none', rain: true } });
    expect(wet.length).toBe(dry.length);
    expect(wet.some((s) => s.garmentIds.includes('sandal'))).toBe(false);
    // Nur Sandalen im Schrank: trotzdem Vorschläge (weicher Abzug, kein Filter).
    const onlySandals = wardrobe.filter((x) => x.id !== 'boots');
    const res = suggestOutfits(onlySandals, EMPTY_PREFS, { ...opts, weather: { season: 'summer', outer: 'none', rain: true } });
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((s) => s.garmentIds.includes('sandal'))).toBe(true);
  });
});

describe('applyFeedback', () => {
  const wardrobe = demoWardrobe();
  const byId = new Map(wardrobe.map((x) => [x.id, x]));

  it('verändert das Eingangsprofil nicht (immutabel)', () => {
    const prefs: StylePrefs = { ...EMPTY_PREFS, garment: { d05: 1 } };
    const frozen = JSON.stringify(prefs);
    const next = applyFeedback(prefs, { at: 0, garmentIds: ['d05', 'd12'], verdict: 'like' }, wardrobe);
    expect(JSON.stringify(prefs)).toBe(frozen);
    expect(next).not.toBe(prefs);
    expect(next.garment.d05).toBeGreaterThan(1);
    expect(next.feedbackCount).toBe(1);
  });

  it('nimmt eine Bewertung mit sign −1 wieder zurück', () => {
    const fb = { at: 0, garmentIds: ['d05', 'd12'], verdict: 'worn' as const };
    const start: StylePrefs = { ...EMPTY_PREFS, garment: { d05: 0.5 }, feedbackCount: 3 };
    const back = applyFeedback(applyFeedback(start, { ...fb, occasion: 'casual', temp: 12 }, wardrobe), { ...fb, occasion: 'casual', temp: 12 }, wardrobe, [], -1);
    expect(back.garment).toEqual(start.garment);
    expect(back.colorPair).toEqual({});
    expect(back.styleTag).toEqual({});
    expect(back.color).toEqual({});
    expect(back.occasionGarment?.casual).toEqual({});
    expect(back.tempWorn).toEqual({});
    expect(back.feedbackCount).toBe(3);
  });

  it('lernt je Anlass, Lieblingsfarben und Temperatur', () => {
    let p = EMPTY_PREFS;
    for (let i = 0; i < 3; i++)
      p = applyFeedback(p, { at: i, garmentIds: ['d05', 'd12'], verdict: 'worn', occasion: 'business', temp: 8 + i * 2 }, wardrobe);
    expect(p.occasionGarment?.business?.d05).toBeCloseTo(1.8);
    expect(p.occasionGarment?.casual).toBeUndefined();
    expect(p.color?.[byId.get('d05')!.colors[0].name]).toBeGreaterThan(0);
    expect(p.tempWorn?.d05).toEqual({ n: 3, mean: 10 });
  });

  it('bevorzugt Teile, die sie zum Anlass und bei diesem Wetter trägt', () => {
    let p = EMPTY_PREFS;
    for (let i = 0; i < 4; i++)
      p = applyFeedback(p, { at: i, garmentIds: ['d05', 'd12'], verdict: 'worn', occasion: 'business', temp: 10 }, wardrobe);
    const items = ['d05', 'd12'].map((id) => byId.get(id)!);
    const plain = scoreOutfit(items, 'business', { ...p, occasionGarment: {}, tempWorn: {} }).score;
    const learned = scoreOutfit(items, 'business', p, undefined, { temp: 11 });
    expect(learned.score).toBeGreaterThan(plain);
    expect(learned.why.join(' ')).toMatch(/Business/);
    // Bei 28 °C passt der Mantel-/Winterlook nicht mehr.
    expect(scoreOutfit(items, 'business', p, undefined, { temp: 28 }).score).toBeLessThan(learned.score);
    const hints = learnedHints(items, resolveOccasion('business'), p, 11);
    expect(hints.length).toBeGreaterThan(0);
    expect(hints.length).toBeLessThanOrEqual(4);
  });

  it('vergisst langsam: nach einer Halbwertszeit zählt Gelerntes halb', () => {
    const day = 86_400_000;
    const p: StylePrefs = { ...EMPTY_PREFS, garment: { d05: 2 }, styleTag: { klassisch: 1 }, updatedAt: 0, feedbackCount: 1 };
    const later = decayPrefs(p, PREF_HALF_LIFE_DAYS * day);
    expect(later.garment.d05).toBeCloseTo(1);
    expect(later.styleTag.klassisch).toBeCloseTo(0.5);
    // Innerhalb eines Tages bleibt alles, wie es ist (Rundung frisst sonst das Vergessen).
    expect(decayPrefs(p, day / 2)).toBe(p);
  });

  it('merkt sich etwa monatlich einen Stand für „Was sich verändert hat“', () => {
    const day = 86_400_000;
    let p: StylePrefs = { ...EMPTY_PREFS, feedbackCount: 1, updatedAt: 0 };
    for (let d = 0; d <= 100; d += 10) p = applyFeedback(p, { at: d * day, garmentIds: ['d05'], verdict: 'like' }, wardrobe);
    expect(p.history?.length).toBe(3);
    const ats = p.history!.map((h) => h.at / day);
    expect(ats[1] - ats[0]).toBeGreaterThanOrEqual(30);
  });

  it('„Weniger davon“ zieht gezielt ab und bietet passende Ziele an', () => {
    const items = ['d05', 'd12'].map((id) => byId.get(id)!);
    const targets = lessTargets(items);
    expect(targets.filter((x) => x.kind === 'garment')).toHaveLength(2);
    expect(targets.every((x) => x.label && x.a11y.length > x.label.length)).toBe(true);
    const next = lessOf(EMPTY_PREFS, { kind: 'garment', key: 'd05' }, 0);
    expect(next.garment.d05).toBe(-1);
    expect(next.feedbackCount).toBe(1);
  });

  it('gewichtet „getragen“ stärker als „gefällt mir“', () => {
    const fb = { at: 0, garmentIds: ['d05', 'd12'] };
    const liked = applyFeedback(EMPTY_PREFS, { ...fb, verdict: 'like' }, wardrobe);
    const worn = applyFeedback(EMPTY_PREFS, { ...fb, verdict: 'worn' }, wardrobe);
    expect(worn.garment.d05).toBeGreaterThan(liked.garment.d05);
    expect(worn.colorPair[pairKey('black', 'beige')]).toBeGreaterThan(liked.colorPair[pairKey('black', 'beige')]);
  });

  it('begrenzt Gewichte', () => {
    let p = EMPTY_PREFS;
    for (let i = 0; i < 50; i++) p = applyFeedback(p, { at: 0, garmentIds: ['d05', 'd12'], verdict: 'worn' }, wardrobe);
    expect(p.garment.d05).toBeLessThanOrEqual(3);
    for (let i = 0; i < 50; i++)
      p = applyFeedback(p, { at: 0, garmentIds: ['d05', 'd12'], verdict: 'dislike', reason: 'colors' }, wardrobe);
    expect(p.colorPair[pairKey('black', 'beige')]).toBeGreaterThanOrEqual(-3);
  });

  it('ein abgelehntes Farbpaar rutscht danach nach unten', () => {
    const outfit = [byId.get('d05')!, byId.get('d12')!, byId.get('d19')!]; // Schwarz, Beige, Camel
    const other = [byId.get('d17')!, byId.get('d14')!, byId.get('d19')!]; // Hellblau, Grau, Camel
    const before = scoreOutfit(outfit, 'business_casual', EMPTY_PREFS, TODAY).score;
    const otherBefore = scoreOutfit(other, 'business_casual', EMPTY_PREFS, TODAY).score;
    const prefs = applyFeedback(
      EMPTY_PREFS,
      { at: 0, garmentIds: outfit.map((x) => x.id), verdict: 'dislike', reason: 'colors' },
      wardrobe,
    );
    expect(prefs.colorPair[pairKey('black', 'beige')]).toBeLessThan(0);
    expect(scoreOutfit(outfit, 'business_casual', prefs, TODAY).score).toBeLessThan(before);
    // Ein Outfit ohne diese Farbpaare bleibt unverändert.
    expect(scoreOutfit(other, 'business_casual', prefs, TODAY).score).toBe(otherBefore);
  });

  it('„Nicht mein Stil“ senkt Stil-Tags, „Anlass“ verschiebt die Formalität', () => {
    const style = applyFeedback(
      EMPTY_PREFS,
      { at: 0, garmentIds: ['d27', 'd13'], verdict: 'dislike', reason: 'style' },
      wardrobe,
    );
    expect(Object.values(style.styleTag).every((v) => v < 0)).toBe(true);
    expect(Object.keys(style.styleTag).length).toBeGreaterThan(0);

    // Sehr lässiges Outfit für Business → schicker gewünscht.
    const occ = applyFeedback(
      EMPTY_PREFS,
      { at: 0, garmentIds: ['d27', 'd13', 'd20'], verdict: 'dislike', reason: 'occasion', occasion: 'business' },
      wardrobe,
    );
    expect(occ.formalityBias.business).toBeGreaterThan(0);
    // Sehr formelles Outfit für Casual → lässiger gewünscht.
    const occ2 = applyFeedback(
      EMPTY_PREFS,
      { at: 0, garmentIds: ['d16', 'd10'], verdict: 'dislike', reason: 'occasion', occasion: 'casual' },
      wardrobe,
    );
    expect(occ2.formalityBias.casual).toBeLessThan(0);
  });
});

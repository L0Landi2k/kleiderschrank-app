import { describe, expect, it } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { dayAccessories, fillTrip, isCompleteOutfit, packGroups, planTripDays, tripDates, tripPieces } from '../trip';
import { accessoryKind } from '../tripAccessories';
import { addPiece, planPiece, removePiece, swapPiece, undoEdit, withAccessories, type TripEditContext } from '../tripEdit';
import { EMPTY_PREFS, type Garment, type Trip } from '../types';
import type { DayWeather } from '../weather';

const MUNICH = { name: 'München', country: 'Deutschland', lat: 48.14, lon: 11.58 };
const TODAY = '2026-12-20';
const DATES = tripDates('2026-12-28', '2026-12-30');
const cold = (date: string): DayWeather => ({ date, tempMax: 1, tempMin: -3, rainProbability: 10, code: 2 });

function extra(id: string, subcategory: string, color: Garment['colors'][number]['name'], hex = '#888888'): Garment {
  return {
    id,
    createdAt: 0,
    imageUri: `${id}.png`,
    aspect: 1,
    category: 'accessories',
    subcategory,
    name: `${subcategory} ${id}`,
    colors: [{ name: color, hex, share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: ['winter'],
    occasions: ['casual'],
    formality: 2,
    styleTags: [],
    favorite: false,
    wearCount: 0,
  };
}

const demo: Garment[] = DEMO_ITEMS.map(({ key, ...f }, i) => ({ ...f, id: key, createdAt: i, imageUri: `${key}.png`, favorite: false, wearCount: 0 }));
const garments = [...demo, extra('schalC', 'Wollschal', 'camel'), extra('schalP', 'Schal', 'pink'), extra('muetze', 'Strickmütze', 'cream')];
const byId = new Map(garments.map((g) => [g.id, g]));
const ctx: TripEditContext = { garments, prefs: EMPTY_PREFS, today: TODAY };

function newTrip(partial: Partial<Trip> = {}): Trip {
  const base: Trip = {
    id: 't1',
    createdAt: 0,
    city: MUNICH,
    start: DATES[0],
    end: DATES[2],
    occasions: ['casual'],
    days: planTripDays(DATES, ['casual'], DATES.map(cold)),
    packed: [],
    extras: [],
    seed: 1,
    luggage: { size: 'medium', other: 'normal', flight: false },
    ...partial,
  };
  return fillTrip(base, garments, EMPTY_PREFS);
}
const firstOf = (t: Trip, category: Garment['category'], day = 0) => t.days[day].garmentIds.find((id) => byId.get(id)!.category === category)!;
const unused = (t: Trip, category: Garment['category']) => {
  const free = garments.filter((g) => g.category === category && !tripPieces(t).includes(g.id));
  return (free.find((g) => g.seasons.includes('winter')) ?? free[0]).id;
};

describe('swapPiece', () => {
  it('ersetzt das Teil an allen Tagen, das alte bleibt zu Hause', () => {
    const t = newTrip();
    const old = firstOf(t, 'shoes');
    const neu = unused(t, 'shoes');
    const days = t.days.filter((d) => d.garmentIds.includes(old)).map((d) => d.date);
    const next = swapPiece({ ...t, packed: [old] }, old, neu, ctx);
    expect(tripPieces(next)).not.toContain(old);
    for (const d of next.days) if (days.includes(d.date)) expect(d.garmentIds).toContain(neu);
    expect(next.packed).toEqual([]);
    expect(next.days.every((d) => isCompleteOutfit(d.garmentIds, byId))).toBe(true);
  });
  it('die eigene Wahl übersteht Neu mischen und anderes Gepäck, das alte Teil kommt nicht zurück', () => {
    const t = newTrip();
    const old = firstOf(t, 'tops');
    // Sommerteil im Winter: gerade dann darf die Automatik es nicht wieder wegplanen.
    const neu = garments.find((g) => g.category === 'tops' && !g.seasons.includes('winter'))?.id ?? unused(t, 'tops');
    const next = swapPiece(t, old, neu, ctx);
    const date = next.days.find((d) => d.garmentIds.includes(neu))!.date;
    for (let seed = 2; seed < 8; seed++) {
      const again = fillTrip({ ...next, seed, luggage: { size: seed % 2 ? 'backpack' : 'large', other: 'normal', flight: false } }, garments, EMPTY_PREFS);
      const day = again.days.find((d) => d.date === date)!;
      expect(day.garmentIds).toContain(neu);
      expect(isCompleteOutfit(day.garmentIds, byId)).toBe(true);
      expect(day.garmentIds.filter((id) => byId.get(id)!.category === 'tops')).toHaveLength(1);
      expect(tripPieces(again)).not.toContain(old);
    }
  });
  it('nur an einem Tag: andere Tage unverändert, nichts gesperrt', () => {
    const t = newTrip();
    const old = firstOf(t, 'shoes');
    const next = swapPiece(t, old, unused(t, 'shoes'), ctx, DATES[0]);
    expect(next.days.slice(1)).toEqual(t.days.slice(1));
    expect(next.excludedIds ?? []).toEqual([]);
  });
  it('Kleid statt Oberteil lässt die Hose weg, Oberteil statt Kleid ergänzt eine', () => {
    const t = newTrip();
    const dress = garments.find((g) => g.category === 'dresses')!.id;
    const a = swapPiece(t, firstOf(t, 'tops'), dress, ctx, DATES[0]);
    expect(a.days[0].garmentIds.map((id) => byId.get(id)!.category)).not.toContain('bottoms');
    const b = swapPiece(a, dress, unused(a, 'tops'), ctx, DATES[0]);
    expect(isCompleteOutfit(b.days[0].garmentIds, byId)).toBe(true);
    expect(b.days[0].garmentIds).not.toContain(dress);
  });
  it('unterwegs bleiben vergangene Tage stehen', () => {
    const t = newTrip();
    const old = firstOf(t, 'shoes');
    const worn = { ...t, days: t.days.map((d) => (d.garmentIds.includes(old) ? d : { ...d, garmentIds: [...d.garmentIds.filter((x) => byId.get(x)!.category !== 'shoes'), old] })) };
    const next = swapPiece(worn, old, unused(t, 'shoes'), { ...ctx, today: DATES[1] });
    expect(next.days[0].garmentIds).toContain(old);
    expect(next.days[1].garmentIds).not.toContain(old);
  });
});

describe('removePiece', () => {
  it('findet Ersatz, lässt den Rest des Outfits stehen und schlägt das Teil nicht mehr vor', () => {
    const t = newTrip();
    const old = firstOf(t, 'tops');
    const next = removePiece(t, old, ctx);
    expect(tripPieces(next)).not.toContain(old);
    next.days.forEach((d, i) => {
      expect(isCompleteOutfit(d.garmentIds, byId)).toBe(true);
      const rest = t.days[i].garmentIds.filter((id) => id !== old);
      expect(d.garmentIds).toEqual(expect.arrayContaining(rest));
    });
    expect(tripPieces(fillTrip({ ...next, seed: 5 }, garments, EMPTY_PREFS))).not.toContain(old);
  });
  it('nimmt auch in fest gewählten Tagen heraus', () => {
    const t = newTrip();
    const locked = { ...t, days: t.days.map((d) => ({ ...d, locked: true })) };
    const old = firstOf(t, 'shoes');
    expect(tripPieces(removePiece(locked, old, ctx))).not.toContain(old);
  });
  it('ohne Ersatz im Schrank: Lücke statt halbem Outfit', () => {
    const t = newTrip();
    const small = garments.filter((g) => t.days[0].garmentIds.includes(g.id));
    const one = { ...t, days: [t.days[0]], accessoryIds: [], layerIds: [] };
    const next = removePiece(one, firstOf(t, 'bottoms'), { ...ctx, garments: small });
    expect(next.days[0].garmentIds).toEqual([]);
  });
});

describe('addPiece / planPiece / undoEdit', () => {
  it('Zusätzliches bleibt immer im Koffer und verdrängt nichts', () => {
    const t = newTrip();
    const id = unused(t, 'tops');
    const { trip: next } = addPiece(t, id, ctx);
    expect(tripPieces(next)).toEqual(expect.arrayContaining([...tripPieces(t), id]));
    expect(tripPieces(fillTrip({ ...next, seed: 9 }, garments, EMPTY_PREFS))).toContain(id);
  });
  it('an einem Tag einplanen', () => {
    const t = newTrip();
    const id = unused(t, 'bottoms');
    const next = planPiece(t, id, DATES[2], ctx);
    expect(next.days[2].garmentIds).toContain(id);
    expect(next.days[2].garmentIds.filter((x) => byId.get(x)!.category === 'bottoms')).toEqual([id]);
  });
  it('Rückgängig stellt den Koffer her und behält neue Haken', () => {
    const t = newTrip();
    const old = firstOf(t, 'shoes');
    const next = swapPiece(t, old, unused(t, 'shoes'), ctx);
    const kept = tripPieces(next).find((id) => tripPieces(t).includes(id))!;
    const back = undoEdit(t, { ...next, packed: [kept] });
    expect(back.days).toEqual(t.days);
    expect(back.packed).toEqual([kept]);
  });
});

describe('Accessoires', () => {
  it.each([
    ['Strickmütze', 'beanie'],
    ['Baskenmütze', 'beanie'],
    ['Baseballcap', 'sunhat'],
    ['Fischerhut', 'sunhat'],
    ['Handschuhe', 'gloves'],
    ['Seidentuch', 'scarf'],
    ['Sonnenbrille', 'sunglasses'],
    ['Regenschirm', 'umbrella'],
    ['Woolly scarf', 'scarf'],
    ['Czapka zimowa', 'beanie'],
    ['Gants en cuir', 'gloves'],
    ['Gürtel', undefined],
    ['Elegante Krawatte', undefined],
    ['Einstecktuch', undefined],
  ])('%s → %s', (name, kind) => {
    expect(accessoryKind({ category: 'accessories', subcategory: name, name })).toBe(kind);
  });
  it('bei Kälte kommen Schal und Mütze als Teile mit, auf der Liste bleibt nur, was fehlt', () => {
    const t = newTrip();
    const kinds = t.accessoryIds!.map((id) => accessoryKind(byId.get(id)!));
    expect(kinds).toEqual(expect.arrayContaining(['scarf', 'beanie']));
    expect(t.accessoryIds).toContain('schalC');
    const ids = t.extras.map((e) => e.id);
    expect(ids).toContain('x_gloves');
    expect(ids).not.toContain('x_warm');
    expect(ids).not.toContain('x_scarf');
    expect(dayAccessories(t, t.days[0], garments).map((g) => g.id)).toContain('schalC');
    expect(packGroups(t, garments).find((g) => g.category === 'accessories')?.items.find((i) => i.garment.id === 'schalC')?.days).toBe(3);
  });
  it('Schal tauschen bleibt, Schal weglassen legt keinen nach', () => {
    const t = newTrip();
    const swapped = swapPiece(t, 'schalC', 'schalP', ctx);
    expect(tripPieces(fillTrip({ ...swapped, seed: 4 }, garments, EMPTY_PREFS))).toContain('schalP');
    expect(tripPieces(swapped)).not.toContain('schalC');
    const gone = removePiece(t, 'schalC', ctx);
    expect(tripPieces(gone)).not.toContain('schalP');
    expect(gone.extras.map((e) => e.id)).not.toContain('x_scarf');
  });
  it('ältere Reisen bekommen Accessoires nachgetragen, gelöschte Listenpunkte bleiben gelöscht', () => {
    const t = newTrip();
    const old: Trip = { ...t, accessoryIds: undefined, extras: [{ id: 'x_warm', label: 'Mütze, Schal und Handschuhe', packed: false, group: 'basics' }] };
    const next = withAccessories(old, ctx);
    expect(next.days).toEqual(old.days);
    expect(next.accessoryIds).toContain('schalC');
    expect(next.extras.map((e) => e.id)).toEqual(['x_gloves']);
  });
});

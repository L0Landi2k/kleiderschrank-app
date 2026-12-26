import { describe, expect, test } from '@jest/globals';

import { DEMO_ITEMS } from '@/services/demo/demoData';

import { guessOccasion, looksOneOff, nameFromText, sanitizeOccasionRead, shiftFormality } from '../occasionRead';
import { currentOccasions, isDarkShoe, isMuted, resolveOccasion } from '../occasions';
import { suggestOutfits } from '../outfitEngine';
import { EMPTY_PREFS, type CustomOccasion, type Garment } from '../types';

const wardrobe = DEMO_ITEMS.map(({ key, ...f }, i) => ({ ...f, id: key, createdAt: i, imageUri: 'x', favorite: false, wearCount: 0 })) as Garment[];
const looks = (text: string, season: 'winter' | 'summer') => {
  const c: CustomOccasion = { id: 'custom_a', createdAt: 0, ...guessOccasion(text).rules };
  return suggestOutfits(wardrobe, EMPTY_PREFS, { occasion: resolveOccasion(c.id, [c]), season, today: '2026-12-27', count: 4 });
};

describe('Anlass ohne KI verstehen', () => {
  test('der Name bestimmt die Outfits', () => {
    const keys = ['Brunch', 'Beerdigung', 'Vorstellungsgespräch', 'Wandern'].map((n) => looks(n, 'summer').map((s) => s.key).join());
    expect(new Set(keys).size).toBe(4);
  });

  test('Beerdigung: förmlich, gedeckt, keine Jeans', () => {
    const { rules, known } = guessOccasion('Beerdigung von Onkel Karl');
    expect(known).toBe(true);
    expect(rules).toMatchObject({ formality: [4, 5], muted: true });
    const byId = new Map(wardrobe.map((g) => [g.id, g]));
    const winter = looks('Beerdigung', 'winter');
    expect(winter.length).toBeGreaterThan(0);
    for (const s of winter) for (const id of s.garmentIds) {
      const g = byId.get(id)!;
      expect([g.name, isMuted(g)]).toEqual([g.name, true]);
      expect(g.name).not.toMatch(/Jeans/);
    }
  });

  test('Stimmung verschiebt die Stufe', () => {
    expect(guessOccasion('Dinner, schick').rules.formality).toEqual([4, 5]);
    expect(guessOccasion('Dinner, aber nicht zu schick').rules.formality).toEqual([2, 4]);
    expect(guessOccasion('Gartenparty bei den Schwiegereltern, nett, aber nicht steif').rules).toMatchObject({ label: 'Gartenparty', includes: ['casual', 'date'], formality: [3, 3] });
  });

  test('Unbekanntes startet als Casual und sagt es', () => {
    expect(guessOccasion('Zeppelinflug')).toMatchObject({ known: false, rules: { label: 'Zeppelinflug', includes: ['casual'], formality: [2, 3] } });
  });
});

describe('Antwort der KI', () => {
  const raw = { name: 'Gartenparty', formality_min: 4, formality_max: 3, includes: ['casual', 'quatsch', 'date'], exclude: ['Jogginghose', 'jogginghose', 'x'], prefer: ['Kleid', 'Jogginghose'], muted: false, strict_colors: false, bag_sizes: ['small', 'riesig'], icon: 'gibt-es-nicht' };
  test('wird geprüft und geordnet', () => {
    expect(sanitizeOccasionRead(raw, 'Gartenparty')).toEqual({
      label: 'Gartenparty', icon: 'star-outline', formality: [3, 4], formal: false, includes: ['casual', 'date'], excludeTerms: ['Jogginghose'], preferTerms: ['Kleid'], bagSizes: ['small'], muted: false,
    });
  });
  test('Unbrauchbares ergibt null', () => {
    expect(sanitizeOccasionRead(null, 'x')).toBeNull();
    expect(sanitizeOccasionRead({ name: 'x' }, 'x')).toBeNull();
    expect(sanitizeOccasionRead({ formality_min: 99 }, 'Ball')).toMatchObject({ label: 'Ball', formality: [5, 5], includes: ['casual'] });
  });
});

test('Name aus dem Text, Stufen verschieben', () => {
  expect(nameFromText('Gartenparty bei den Schwiegereltern, nett')).toBe('Gartenparty');
  expect(nameFromText('Brunch, locker')).toBe('Brunch');
  expect(shiftFormality([2, 3], 1)).toEqual([3, 4]);
  expect(shiftFormality([4, 5], 1)).toEqual([5, 5]);
  expect(shiftFormality([5, 5], 1)).toBeNull();
});

test('Gartenparty und Unbekanntes führen zu verschiedenen Outfits', () => {
  const keys = (text: string) => looks(text, 'winter').slice(0, 3).map((s) => s.key).join();
  expect(keys('Gartenparty bei den Schwiegereltern, nett, aber nicht steif')).not.toBe(keys('Zeppelinflug'));
});

test('ernste Anlässe: dunkle Schuhe, wenn es welche gibt, und ein ruhiger Titel', () => {
  const byId = new Map(wardrobe.map((g) => [g.id, g]));
  for (const s of looks('Beerdigung', 'winter')) {
    expect(s.title).toBe('Ruhig & schlicht');
    expect(s.garmentIds.some((id) => isDarkShoe(byId.get(id)!))).toBe(true);
  }
});

describe('Nur für dieses Mal', () => {
  const now = new Date('2026-12-26T12:00');
  const once: CustomOccasion = { id: 'custom_o', createdAt: now.getTime(), ...guessOccasion('Beerdigung').rules, once: true };
  const shown = (wear: string[], plan: string[], at = now) => currentOccasions([once], wear.map((date) => ({ date, occasion: once.id })), plan.map((date) => ({ date, occasion: once.id })), at).length === 1;
  test('vorgewählt bei einmaligen Anlässen', () => {
    expect([looksOneOff('Beerdigung von Onkel Karl'), looksOneOff('Hochzeit Lena'), looksOneOff('Brunch')]).toEqual([true, true, false]);
  });
  test('verschwindet nach dem Tragen oder nach 30 Tagen, ein Plan hält es', () => {
    expect(shown([], [])).toBe(true);
    expect(shown(['2026-12-26'], [])).toBe(true);
    expect(shown(['2026-12-25'], [])).toBe(false);
    expect(shown([], [], new Date('2027-01-26T12:00'))).toBe(false);
    expect(shown([], ['2027-02-01'], new Date('2027-01-26T12:00'))).toBe(true);
    expect(currentOccasions([{ ...once, once: false }], [], [], new Date('2028-01-01'))).toHaveLength(1);
  });
});

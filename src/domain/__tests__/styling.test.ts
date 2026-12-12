import { describe, expect, it } from '@jest/globals';

import { outfitFormality, stylingKey, stylingPlan, stylingPrompt, tuckFor, tuckStyleOf } from '../styling';
import type { Category, Fit, Garment } from '../types';

type G = Pick<Garment, 'category' | 'subcategory' | 'name' | 'formality' | 'fit'> & Partial<Pick<Garment, 'tuck' | 'material'>>;
const item = (category: Category, subcategory: string, formality = 3, extra: Partial<G> = {}): G => ({
  category,
  subcategory,
  name: subcategory,
  formality,
  fit: 'regular' as Fit,
  ...extra,
});

const shirt = item('tops', 'Hemd', 3, { tuck: 'either' });
const chino = item('bottoms', 'Chino', 3);
const BUSINESS_CASUAL: [number, number] = [3, 4];
const CASUAL: [number, number] = [2, 3];

describe('Hemd rein oder raus', () => {
  it('steckt das Hemd bei Business Casual rein, bei Casual nicht', () => {
    expect(tuckFor(shirt, chino, outfitFormality([shirt, chino], BUSINESS_CASUAL))).toBe('in');
    expect(tuckFor(shirt, chino, outfitFormality([shirt, chino], CASUAL))).toBe('out');
  });

  it('lässt ohne Anlass Hemd mit Chino locker draußen, fürs Reinstecken gemachte Hemden aber drin', () => {
    expect(tuckFor(shirt, chino, outfitFormality([shirt, chino]))).toBe('out');
    const dress = { ...shirt, tuck: 'in' as const };
    expect(tuckFor(dress, chino, outfitFormality([dress, chino]))).toBe('in');
  });

  it('lässt Strick, Overshirt und gerade Säume immer draußen', () => {
    expect(tuckFor(item('tops', 'Pullover', 4), chino, 4.5)).toBe('out');
    expect(tuckFor(item('tops', 'Overshirt', 3), chino, 4.5)).toBe('out');
    expect(tuckFor({ ...shirt, tuck: 'out' }, chino, 4.5)).toBe('out');
  });

  it('steckt nicht in Shorts oder Jogginghosen (außer sehr förmlich)', () => {
    expect(tuckFor(shirt, item('bottoms', 'Bermuda-Shorts', 2), 3.5)).toBe('out');
    expect(tuckFor(shirt, item('bottoms', 'Jogginghose', 1), 3.5)).toBe('out');
  });

  it('steckt T-Shirts erst bei Business/Festlich rein', () => {
    const tee = item('tops', 'T-Shirt', 2, { tuck: 'either' });
    expect(tuckFor(tee, chino, 3.5)).toBe('out');
    expect(tuckFor(tee, chino, 4.5)).toBe('in');
  });

  it('gilt nur für Oberteil plus Hose/Rock', () => {
    expect(tuckFor(shirt, undefined, 4)).toBeNull();
    expect(tuckFor(item('dresses', 'Kleid'), chino, 4)).toBeNull();
  });

  it('schätzt die Machart ohne KI-Angabe aus der Art', () => {
    expect(tuckStyleOf(item('tops', 'Bluse'))).toBe('either');
    expect(tuckStyleOf(item('tops', 'Strickpullover'))).toBe('out');
    expect(tuckStyleOf(item('tops', 'Cropped Top'))).toBe('out');
    expect(tuckStyleOf(item('tops', 'Hemd', 3, { fit: 'oversized' }))).toBe('out');
  });
});

describe('Tragweise des Outfits', () => {
  it('legt Gürtel nur zu gesteckter Hose mit Schlaufen dazu', () => {
    expect(stylingPlan([shirt, chino], { occasionRange: BUSINESS_CASUAL }).belt).toBe(true);
    expect(stylingPlan([shirt, item('bottoms', 'Leinenhose mit Kordelzug')], { occasionRange: BUSINESS_CASUAL }).belt).toBe(false);
    expect(stylingPlan([shirt, item('bottoms', 'Bleistiftrock')], { occasionRange: BUSINESS_CASUAL }).belt).toBe(false);
    expect(stylingPlan([shirt, chino, item('accessories', 'Ledergürtel')], { occasionRange: BUSINESS_CASUAL }).belt).toBe(false);
  });

  it('schließt das Sakko nur förmlich, Jacken bleiben offen', () => {
    expect(stylingPlan([shirt, chino, item('outerwear', 'Sakko', 4)], { occasionRange: [4, 5] }).outerwear).toBe('closed');
    expect(stylingPlan([shirt, chino, item('outerwear', 'Sakko', 4)], { occasionRange: CASUAL }).outerwear).toBe('open');
    expect(stylingPlan([shirt, chino, item('outerwear', 'Steppjacke', 2)], { occasionRange: [4, 5] }).outerwear).toBe('open');
  });

  it('krempelt Langarm-Leinenhemden im lockeren Look', () => {
    const linen = item('tops', 'Leinenhemd', 3, { tuck: 'either', material: 'Leinen' });
    expect(stylingPlan([linen, chino], { occasionRange: CASUAL }).rollSleeves).toBe(true);
    expect(stylingPlan([linen, chino], { occasionRange: BUSINESS_CASUAL }).rollSleeves).toBe(false);
    expect(stylingPlan([item('tops', 'Kurzarmhemd', 2, { material: 'Leinen' }), chino], { occasionRange: CASUAL }).rollSleeves).toBe(false);
  });

  it('nimmt die eigene Wahl im Studio vor der Regel', () => {
    expect(stylingPlan([shirt, chino], { occasionRange: CASUAL, tuck: 'in' }).tuck).toBe('in');
  });

  it('beschreibt die Tragweise im Prompt und im Zwischenspeicher-Schlüssel', () => {
    const tucked = stylingPlan([shirt, chino], { occasionRange: BUSINESS_CASUAL });
    expect(stylingPrompt(tucked)).toMatch(/tucked into the waistband/);
    expect(stylingPrompt(tucked)).toMatch(/belt/);
    expect(stylingKey(tucked)).toBe('tuck-in');
    const loose = stylingPlan([shirt, chino], { occasionRange: CASUAL });
    expect(stylingPrompt(loose)).toMatch(/NOT tucked/);
    expect(stylingKey(loose)).toBe('');
  });
});

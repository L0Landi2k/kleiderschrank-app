import { describe, expect, it } from '@jest/globals';

import { generateWithQuality } from '../autoQuality';
import { pickModel } from '../models';
import { bagStyle, buildFitPrompt, buildMattePrompt, buildStudioPrompt, buildTryOnPrompt } from '../prompt';

describe('pickModel', () => {
  const models = ['gemini-2.5-flash-image', 'gemini-4-pro-image-preview', 'gemini-4-pro-image', 'gemini-4.1-flash-image', 'gemini-4.1-flash-lite-image'];

  it('wählt bei unbekannten Namen das neueste stabile Pro-Modell', () => {
    expect(pickModel(models, 'best')).toBe('gemini-4-pro-image');
  });

  it('wählt für schnell das neueste Flash-Modell (ohne Lite)', () => {
    expect(pickModel(models, 'fast')).toBe('gemini-4.1-flash-image');
  });

  it('nimmt bei der echten Modellliste die bevorzugten Modelle', () => {
    const real = [
      'gemini-2.5-flash-image',
      'gemini-3-pro-image-preview',
      'gemini-3-pro-image',
      'nano-banana-pro-preview',
      'gemini-3.1-flash-image-preview',
      'gemini-3.1-flash-image',
      'gemini-3.1-flash-lite-image',
      'gemini-nano-banana-2.1',
    ];
    expect(pickModel(real, 'best')).toBe('gemini-3-pro-image');
    expect(pickModel(real, 'fast')).toBe('gemini-nano-banana-2.1');
    expect(pickModel(real, 'lite')).toBe('gemini-3.1-flash-lite-image');
    expect(pickModel(['gemini-nano-banana-2.1'], 'lite')).toBe('gemini-nano-banana-2.1');
  });

  it('weicht aus, wenn nur eine Sorte verfügbar ist', () => {
    expect(pickModel(['gemini-2.5-flash-image'], 'best')).toBe('gemini-2.5-flash-image');
    expect(pickModel([], 'fast')).toBeUndefined();
  });
});

describe('buildStudioPrompt', () => {
  it('verlangt Detailtreue und unsichtbare Puppe bei Oberteilen', () => {
    const p = buildStudioPrompt('tops', 'Pullover');
    expect(p).toContain('garment (Pullover)');
    expect(p).toContain('ghost mannequin');
    expect(p).toContain('Do not add, remove or redesign anything');
  });

  it('übernimmt bekannte Farben und Muster, damit Farbton und Streifen bleiben', () => {
    const p = buildStudioPrompt('tops', 'Hemd', { colors: [{ name: 'grey', hex: '#D9D9DE' }], pattern: 'striped' });
    expect(p).toContain('grey (#D9D9DE)');
    expect(p).toContain('every stripe must stay clearly visible');
    expect(p).toContain('never the hue');
  });

  it('zeigt Schuhe als Paar ohne Puppe', () => {
    const p = buildStudioPrompt('shoes', '');
    expect(p).toContain('pair of shoes');
    expect(p).not.toContain('ghost mannequin');
  });
});

describe('generateWithQuality', () => {
  const gen = (scores: Record<string, number>) => {
    const calls: string[] = [];
    return {
      calls,
      generate: async (q: 'fast' | 'best') => {
        calls.push(q);
        return { dataUri: q, model: q };
      },
      check: async (c: { model: string }) => ({ score: scores[c.model], passed: scores[c.model] >= 7 }),
    };
  };

  it('bleibt beim Standardmodell, wenn die Prüfung besteht', async () => {
    const f = gen({ fast: 9, best: 10 });
    const r = await generateWithQuality('auto', f.generate, f.check);
    expect(r.model).toBe('fast');
    expect(f.calls).toEqual(['fast']);
  });

  it('erzeugt bei Mängeln neu mit Pro und nimmt das bessere Bild', async () => {
    const f = gen({ fast: 4, best: 9 });
    const r = await generateWithQuality('auto', f.generate, f.check);
    expect(f.calls).toEqual(['fast', 'best']);
    expect(r.model).toBe('best');
    expect(r.check?.score).toBe(9);
  });

  it('behält das Standardbild, wenn Pro schlechter ist', async () => {
    const f = gen({ fast: 5, best: 3 });
    expect((await generateWithQuality('auto', f.generate, f.check)).model).toBe('fast');
  });

  it('ohne Prüfung (kein Claude-Zugang) nur ein Aufruf', async () => {
    const f = gen({});
    const r = await generateWithQuality('auto', f.generate, undefined);
    expect(r.model).toBe('fast');
    expect(f.calls).toEqual(['fast']);
  });

  it('„Immer Pro“ nutzt direkt Pro ohne Prüfung', async () => {
    const f = gen({ best: 2 });
    expect((await generateWithQuality('best', f.generate, f.check)).model).toBe('best');
    expect(f.calls).toEqual(['best']);
  });
});

describe('buildTryOnPrompt', () => {
  it('nutzt das Foto der Person und nummeriert die Teile danach', () => {
    const p = buildTryOnPrompt(['top: Bluse (cream)', 'bottom: Stoffhose (rose)'], true);
    expect(p).toContain('Image 1 shows the person');
    expect(p).toContain('image 2: top: Bluse (cream); image 3: bottom: Stoffhose (rose)');
    expect(p).toContain('Keep the face');
  });

  it('nimmt ohne Foto ein Modell passend zum Schranktyp', () => {
    const p = buildTryOnPrompt(['dress: Kleid (red)'], false, 'men');
    expect(p).toContain('image 1: dress');
    expect(p).toContain('male model');
    expect(p).not.toContain('Image 1 shows the person');
  });
});

describe('Taschen, Schmuck und Rückansicht', () => {
  it('erkennt die Trageweise der Tasche', () => {
    expect(bagStyle('Umhängetasche')).toBe('crossbody');
    expect(bagStyle('Rucksack')).toBe('backpack');
    expect(bagStyle('Clutch')).toBe('clutch');
    expect(bagStyle('Shopper')).toBe('shoulder');
    expect(bagStyle('Handtasche')).toBe('handheld');
  });

  it('Handtasche: Maske enthält die greifenden Finger', () => {
    expect(buildMattePrompt('bags', 'Handtasche (black)', 'Handtasche')).toContain('fingers of the hand');
    expect(buildMattePrompt('bags', 'Rucksack (black)', 'Rucksack')).not.toContain('fingers');
  });

  it('Schmuck sitzt an der richtigen Stelle', () => {
    expect(buildFitPrompt('jewelry', 'Creolen (gold)', 'Ohrringe Creolen')).toContain('one in each ear');
    expect(buildFitPrompt('jewelry', 'Armbanduhr (silver)', 'Armbanduhr')).toContain('wrist');
    expect(buildFitPrompt('jewelry', 'Halskette (gold)', 'Halskette')).toContain('around the neck');
  });

  it('Rückansicht: mit Foto der Rückseite wird genau diese angezogen, sonst erschlossen', () => {
    const own = buildFitPrompt('tops', 'Hoodie (black)', 'Hoodie', { view: 'back', itemBack: true });
    expect(own).toContain('from behind');
    expect(own).toContain('BACK of this item');
    const guessed = buildFitPrompt('tops', 'Hoodie (black)', 'Hoodie', { view: 'back' });
    expect(guessed).toContain('FRONT of this item');
    expect(guessed).toContain('Do not copy front prints');
    expect(buildFitPrompt('tops', 'Hoodie (black)')).not.toContain('from behind');
  });
});

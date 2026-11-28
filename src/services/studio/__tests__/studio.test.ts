import { describe, expect, it } from '@jest/globals';

import { pickModel } from '../models';
import { buildStudioPrompt } from '../prompt';

describe('pickModel', () => {
  const models = ['gemini-2.5-flash-image', 'gemini-3-pro-image-preview', 'gemini-3-pro-image', 'gemini-3.1-flash-image'];

  it('wählt für beste Qualität das neueste stabile Pro-Modell', () => {
    expect(pickModel(models, 'best')).toBe('gemini-3-pro-image');
  });

  it('wählt für schnell das neueste Flash-Modell', () => {
    expect(pickModel(models, 'fast')).toBe('gemini-3.1-flash-image');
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

  it('zeigt Schuhe als Paar ohne Puppe', () => {
    const p = buildStudioPrompt('shoes', '');
    expect(p).toContain('pair of shoes');
    expect(p).not.toContain('ghost mannequin');
  });
});

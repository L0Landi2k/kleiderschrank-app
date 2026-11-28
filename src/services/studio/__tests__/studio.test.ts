import { describe, expect, it } from '@jest/globals';

import { pickModel } from '../models';
import { buildStudioPrompt } from '../prompt';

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

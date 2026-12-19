import { describe, expect, it } from '@jest/globals';

import { shouldAutoStartTour, tourSteps } from '../tour';

describe('Tour beim ersten Start', () => {
  const base = { hydrated: true, consentOpen: false, wardrobeType: 'women', tourSeen: false, garmentCount: 0 };

  it('hat genau einen Schritt je Reiter in der Reihenfolge der Leiste', () => {
    expect(tourSteps().map((s) => s.tab)).toEqual(['index', 'today', 'studio', 'diary', 'profile']);
  });

  it('startet erst nach Einwilligung und Wahl des Schranktyps', () => {
    expect(shouldAutoStartTour(base)).toBe(true);
    expect(shouldAutoStartTour({ ...base, consentOpen: true })).toBe(false);
    expect(shouldAutoStartTour({ ...base, wardrobeType: undefined })).toBe(false);
    expect(shouldAutoStartTour({ ...base, hydrated: false })).toBe(false);
  });

  it('kommt nicht noch einmal und nicht bei vorhandenem Schrank', () => {
    expect(shouldAutoStartTour({ ...base, tourSeen: true })).toBe(false);
    expect(shouldAutoStartTour({ ...base, garmentCount: 3 })).toBe(false);
  });
});

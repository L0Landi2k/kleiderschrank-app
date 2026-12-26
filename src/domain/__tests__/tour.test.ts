import { describe, expect, it } from '@jest/globals';

import { needsNavHint, shouldAutoStartTour, tourSteps } from '../tour';

describe('Tour beim ersten Start', () => {
  const base = { hydrated: true, consentOpen: false, wardrobeType: 'women', tourSeen: false, garmentCount: 0 };

  it('hat genau einen Schritt je Reiter in der Reihenfolge der Leiste', () => {
    expect(tourSteps().map((s) => s.tab)).toEqual(['index', 'today', 'studio', 'planner', 'profile']);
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

  it('zeigt den Umzugs-Hinweis nur Bestandsnutzerinnen und nur einmal', () => {
    const old = [{ createdAt: Date.parse('2026-12-20T10:00:00Z') }];
    expect(needsNavHint(old, undefined)).toBe(true);
    expect(needsNavHint(old, true)).toBe(false);
    expect(needsNavHint([{ createdAt: Date.parse('2027-01-05T10:00:00Z') }], undefined)).toBe(false);
  });
});

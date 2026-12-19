import { describe, expect, it } from '@jest/globals';

import { tasterState, tripCoveredByTaster } from '../tasters';

describe('tasters', () => {
  it('Vorschläge und Wochenplan gelten den einen Tag', () => {
    expect(tasterState('weekPlan', undefined, '2027-01-05')).toBe('available');
    expect(tasterState('weekPlan', { weekPlan: { date: '2027-01-05' } }, '2027-01-05')).toBe('active');
    expect(tasterState('weekPlan', { weekPlan: { date: '2027-01-05' } }, '2027-01-06')).toBe('used');
    expect(tasterState('moreSuggestions', { weekPlan: { date: '2027-01-05' } }, '2027-01-06')).toBe('available');
  });

  it('der Koffer gilt für die eine Reise, solange es sie gibt', () => {
    expect(tasterState('trip', { trip: { date: '2027-01-05' } }, '2027-02-01')).toBe('active');
    expect(tasterState('trip', { trip: { date: '2027-01-05', tripId: 'r1' } }, '2027-02-01', ['r1'])).toBe('active');
    expect(tasterState('trip', { trip: { date: '2027-01-05', tripId: 'r1' } }, '2027-02-01', [])).toBe('used');
  });

  it('nur die Kostproben-Reise ist offen', () => {
    const log = { trip: { date: '2027-01-05', tripId: 'r1' } };
    expect(tripCoveredByTaster(log, 'r1', ['r1'])).toBe(true);
    expect(tripCoveredByTaster(log, 'r2', ['r1', 'r2'])).toBe(false);
    expect(tripCoveredByTaster(undefined, 'r1', ['r1'])).toBe(false);
    // Gestartet, aber noch keine Reise angelegt: Anlegen ist offen.
    expect(tripCoveredByTaster({ trip: { date: '2027-01-05' } }, undefined, [])).toBe(true);
  });
});

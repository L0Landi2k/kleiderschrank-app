import { describe, expect, it } from '@jest/globals';

import { tasterAllowsNewTrip, tasterState, tasterTripId } from '../tasters';

const at = (iso: string) => new Date(`${iso}T12:00:00`).getTime();

describe('tasters', () => {
  it('Vorschläge und Wochenplan gelten den einen Tag', () => {
    expect(tasterState('weekPlan', undefined, '2027-01-05')).toBe('available');
    expect(tasterState('weekPlan', { weekPlan: { date: '2027-01-05' } }, '2027-01-05')).toBe('active');
    expect(tasterState('weekPlan', { weekPlan: { date: '2027-01-05' } }, '2027-01-06')).toBe('used');
    expect(tasterState('moreSuggestions', { weekPlan: { date: '2027-01-05' } }, '2027-01-06')).toBe('available');
  });

  it('der Koffer gilt für die erste Reise danach, solange es sie gibt', () => {
    const log = { trip: { date: '2027-01-05' } };
    const old = { id: 'alt', createdAt: at('2027-01-01') };
    const first = { id: 'r1', createdAt: at('2027-01-05') };
    const second = { id: 'r2', createdAt: at('2027-01-07') };
    expect(tasterState('trip', log, '2027-02-01', [old])).toBe('active');
    expect(tasterAllowsNewTrip(log, [old])).toBe(true);
    expect(tasterTripId(log, [old, second, first])).toBe('r1');
    expect(tasterAllowsNewTrip(log, [first])).toBe(false);
    expect(tasterState('trip', log, '2027-02-01', [first, second])).toBe('active');
    expect(tasterState('trip', { trip: { date: '2027-01-05', tripId: 'r1' } }, '2027-02-01', [second])).toBe('used');
    expect(tasterAllowsNewTrip(undefined, [])).toBe(false);
  });
});

import { describe, expect, it } from '@jest/globals';

import { dropGarmentsFromPlans, eveningReminderTimes, isPlanValid, nextPlan, planFor, upsertPlan, validPlanFor } from '../planning';
import type { PlannedOutfit } from '../types';

const TODAY = '2026-12-01';
const plan = (date: string, garmentIds: string[], id = `p_${date}`): PlannedOutfit => ({ id, date, garmentIds, createdAt: 0 });
const garments = [{ id: 'a' }, { id: 'b' }, { id: 'c', archivedAt: 1 }];

describe('planning', () => {
  it('findet den Plan eines Tages', () => {
    const planned = [plan('2026-12-01', ['a']), plan('2026-12-02', ['b'])];
    expect(planFor(planned, '2026-12-02')?.garmentIds).toEqual(['b']);
    expect(planFor(planned, '2026-12-03')).toBeUndefined();
  });

  it('gültig nur, wenn alle Teile da und nicht aussortiert sind', () => {
    expect(isPlanValid(plan(TODAY, ['a', 'b']), garments)).toBe(true);
    expect(isPlanValid(plan(TODAY, ['a', 'x']), garments)).toBe(false);
    expect(isPlanValid(plan(TODAY, ['a', 'c']), garments)).toBe(false);
    expect(isPlanValid(plan(TODAY, []), garments)).toBe(false);
    expect(validPlanFor([plan(TODAY, ['c'])], TODAY, garments)).toBeUndefined();
  });

  it('nächster Plan: ab heute, gültig, frühester zuerst', () => {
    const planned = [plan('2026-12-05', ['a']), plan('2026-11-30', ['a']), plan('2026-12-02', ['c']), plan('2026-12-03', ['b'])];
    expect(nextPlan(planned, TODAY, garments)?.date).toBe('2026-12-03');
    expect(nextPlan([], TODAY, garments)).toBeUndefined();
  });

  it('ein Plan je Tag; alte Pläne werden aufgeräumt', () => {
    const planned = [plan('2026-10-01', ['a']), plan('2026-11-20', ['a']), plan('2026-12-02', ['a'], 'old')];
    const next = upsertPlan(planned, plan('2026-12-02', ['b'], 'new'), TODAY);
    expect(next.map((p) => p.id)).toEqual(['p_2026-11-20', 'new']);
  });

  it('entfernt gelöschte Teile und leere Pläne', () => {
    const planned = [plan('2026-12-02', ['a', 'b']), plan('2026-12-03', ['b'])];
    const next = dropGarmentsFromPlans(planned, new Set(['b']));
    expect(next).toEqual([plan('2026-12-02', ['a'])]);
    // Unveränderte Pläne bleiben dieselben Objekte.
    expect(dropGarmentsFromPlans(planned, new Set(['x']))[0]).toBe(planned[0]);
  });

  describe('Abend-Erinnerung', () => {
    const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h, 0, 0, 0);

    it('plant die nächsten Abende ab heute, wenn es noch vor der Uhrzeit ist', () => {
      const times = eveningReminderTimes(at(2026, 12, 1, 9), 20, [], garments, 3);
      expect(times).toEqual([at(2026, 12, 1, 20), at(2026, 12, 2, 20), at(2026, 12, 3, 20)]);
    });

    it('beginnt morgen, wenn die Uhrzeit heute vorbei ist', () => {
      const times = eveningReminderTimes(at(2026, 12, 1, 21), 20, [], garments, 2);
      expect(times).toEqual([at(2026, 12, 2, 20), at(2026, 12, 3, 20)]);
    });

    it('überspringt Abende, deren Folgetag schon gültig geplant ist', () => {
      const planned = [plan('2026-12-02', ['a']), plan('2026-12-03', ['c'])];
      const times = eveningReminderTimes(at(2026, 12, 1, 9), 20, planned, garments, 3);
      // 1.12. fällt weg (2.12. geplant), 2.12. bleibt (Plan für 3.12. ist ungültig: Teil aussortiert)
      expect(times[0]).toEqual(at(2026, 12, 2, 20));
      expect(times).toHaveLength(2);
    });

    it('funktioniert über den Monatswechsel', () => {
      const times = eveningReminderTimes(at(2026, 12, 31, 8), 21, [plan('2027-01-01', ['a'])], garments, 2);
      expect(times).toEqual([at(2027, 1, 1, 21)]);
    });
  });
});

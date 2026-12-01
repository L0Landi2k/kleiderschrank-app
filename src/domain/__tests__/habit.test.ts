import { describe, expect, it } from '@jest/globals';

import { recentCombos, streakMessage, wardrobeInsights, wearStreak } from '../habit';

const log = (...dates: string[]) => dates.map((date) => ({ date }));

describe('wearStreak', () => {
  it('zählt Tage in Folge bis heute', () => {
    const s = wearStreak(log('2026-12-01', '2026-11-30', '2026-11-29', '2026-11-27'), '2026-12-01');
    expect(s.current).toBe(3);
    expect(s.loggedToday).toBe(true);
    expect(s.atRisk).toBe(false);
    expect(s.nextGoal).toBe(7);
    expect(s.toGoal).toBe(4);
  });

  it('hält die Serie, solange heute noch offen ist', () => {
    const s = wearStreak(log('2026-11-30', '2026-11-29'), '2026-12-01');
    expect(s.current).toBe(2);
    expect(s.atRisk).toBe(true);
  });

  it('bricht nach einem ausgelassenen Tag ab und merkt den Rekord', () => {
    const s = wearStreak(log('2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-29'), '2026-12-01');
    expect(s.current).toBe(0);
    expect(s.longest).toBe(4);
    expect(s.daysLogged).toBe(5);
    expect(streakMessage(s)).toContain('4 Tagen');
  });

  it('zählt mehrere Outfits am selben Tag einmal und geht über Monatsgrenzen', () => {
    const s = wearStreak(log('2026-12-01', '2026-12-01', '2026-11-30'), '2026-12-01');
    expect(s.current).toBe(2);
  });

  it('liefert die laufende Woche von Montag bis Sonntag', () => {
    // 1. Dezember 2026 ist ein Dienstag.
    const s = wearStreak(log('2026-11-30'), '2026-12-01');
    expect(s.week.map((d) => d.date)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(s.week[0].logged).toBe(true);
    expect(s.week[1].today).toBe(true);
    expect(s.week[2].future).toBe(true);
  });

  it('ignoriert Einträge in der Zukunft', () => {
    expect(wearStreak(log('2026-12-05'), '2026-12-01').daysLogged).toBe(0);
  });
});

describe('wardrobeInsights', () => {
  const g = (over: Partial<Parameters<typeof wardrobeInsights>[0][number]>) => ({ wearCount: 0, colors: [{ name: 'black', hex: '#000000', share: 1 }], ...over }) as Parameters<typeof wardrobeInsights>[0][number];

  it('rechnet Nutzung, Kosten pro Tragen und Lieblingsfarbe', () => {
    const i = wardrobeInsights(
      [
        g({ wearCount: 4, lastWornAt: '2026-11-28', price: 80 }),
        g({ wearCount: 1, lastWornAt: '2026-09-01', price: 20, colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }] }),
        g({}),
        g({ archivedAt: 1, wearCount: 5, lastWornAt: '2026-11-30' }),
      ],
      log('2026-11-28'),
      '2026-12-01',
    );
    expect(i.total).toBe(3);
    expect(i.usedRecently).toBe(1);
    expect(i.usage).toBeCloseTo(1 / 3);
    expect(i.neverWorn).toBe(1);
    expect(i.costPerWear).toBe(20);
    expect(i.topColor?.name).toBe('black');
    expect(i.sizeGoal).toBe(10);
  });

  it('kommt mit leerem Schrank zurecht', () => {
    const i = wardrobeInsights([], [], '2026-12-01');
    expect(i.usage).toBe(0);
    expect(i.costPerWear).toBeUndefined();
    expect(i.topColor).toBeUndefined();
  });
});

describe('recentCombos', () => {
  it('liefert unterschiedliche Kombinationen, neueste zuerst', () => {
    const list = recentCombos([
      { date: '2026-11-01', garmentIds: ['a', 'b'] },
      { date: '2026-11-03', garmentIds: ['b', 'a'] },
      { date: '2026-11-02', garmentIds: ['c'] },
      { date: '2026-11-04', garmentIds: [] },
    ]);
    expect(list.map((c) => c.garmentIds.join(''))).toEqual(['ba', 'c']);
  });
});

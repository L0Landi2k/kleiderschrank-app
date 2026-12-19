import { describe, expect, it } from '@jest/globals';

import {
  awake,
  calendarNudge,
  isSlowed,
  planNudges,
  recapNudge,
  streakNudge,
  tasterNudge,
  trialEndNudge,
  tripNudges,
  weatherNudge,
  yearlyOfferNudge,
  type Nudge,
  type NudgeHistory,
  type NudgeKind,
} from '../nudges';

// Dienstag, 5. Januar 2027, 9 Uhr Ortszeit
const NOW = new Date(2027, 0, 5, 9, 0);
const DAY = 86_400_000;

const nudge = (id: string, kind: NudgeKind, at: Date): Nudge => ({ id, kind, at, title: id, body: '', target: { to: 'today' } });
const day = (offset: number, hour = 18) => new Date(2027, 0, 5 + offset, hour, 0);

describe('planNudges', () => {
  it('höchstens eine am Tag, die wichtigere zuerst', () => {
    const out = planNudges([nudge('s', 'streak', day(0, 19)), nudge('t', 'trip', day(0, 18))], { now: NOW, history: [] });
    expect(out.map((n) => n.id)).toEqual(['t']);
  });

  it('höchstens vier in sieben Tagen, auch mit schon zugestellten', () => {
    const history: NudgeHistory[] = [1, 2].map((d) => ({ id: `h${d}`, kind: 'recap', at: NOW.getTime() - d * DAY, opened: true }));
    const out = planNudges(
      [1, 2, 3, 4].map((d) => nudge(`n${d}`, 'taster', day(d))),
      { now: NOW, history },
    );
    expect(out.length).toBe(2);
  });

  it('Ruhezeit: nachts geplante kommen in die Wachzeit', () => {
    expect(awake(new Date(2027, 0, 6, 22, 30)).getHours()).toBe(20);
    expect(awake(new Date(2027, 0, 6, 5, 0)).getHours()).toBe(7);
    expect(awake(new Date(2027, 0, 6, 12, 0)).getHours()).toBe(12);
    const out = planNudges([nudge('late', 'recap', day(1, 23))], { now: NOW, history: [] });
    expect(out[0].at.getHours()).toBeLessThan(21);
  });

  it('nichts Abgeschaltetes, nichts doppelt, nichts Vergangenes', () => {
    const history: NudgeHistory[] = [{ id: 'done', kind: 'recap', at: NOW.getTime() - 20 * DAY, opened: false }];
    const out = planNudges([nudge('done', 'recap', day(2)), nudge('off', 'taster', day(3)), nudge('past', 'trip', day(-1))], {
      now: NOW,
      history,
      disabled: ['taster'],
    });
    expect(out).toEqual([]);
  });

  it('drei ungeöffnete in Folge machen eine Art seltener', () => {
    const history: NudgeHistory[] = [30, 20, 10].map((d) => ({ id: `s${d}`, kind: 'streak', at: NOW.getTime() - d * DAY, opened: false }));
    expect(isSlowed('streak', history)).toBe(true);
    expect(isSlowed('streak', [...history.slice(1), { id: 'x', kind: 'streak', at: NOW.getTime() - DAY, opened: true }])).toBe(false);
    expect(planNudges([nudge('s', 'streak', day(0, 19))], { now: NOW, history })).toEqual([]);
    expect(planNudges([nudge('s', 'streak', day(5, 19))], { now: NOW, history }).length).toBe(1);
  });
});

describe('Anlässe', () => {
  it('Serie: abends, wenn heute noch nichts eingetragen ist', () => {
    const log = [{ date: '2027-01-04' }, { date: '2027-01-03' }];
    expect(streakNudge(log, NOW)?.title).toContain('Serie');
    expect(streakNudge([...log, { date: '2027-01-05' }], NOW)).toBeNull();
    expect(streakNudge([{ date: '2027-01-04' }], NOW)).toBeNull();
    const sixDays = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'].map((date) => ({ date }));
    expect(streakNudge(sixDays, NOW)?.title).toContain('7');
  });

  it('Rückblick am Ersten, nur mit Einträgen', () => {
    expect(recapNudge([], NOW)).toBeNull();
    const n = recapNudge([{ date: '2027-01-02' }], NOW)!;
    expect(n.at.getDate()).toBe(1);
    expect(n.at.getMonth()).toBe(1);
    expect(n.target).toEqual({ to: 'recap', param: '2027-01' });
  });

  it('Reise: drei Tage vorher (nur ungepackt) und am Vortag', () => {
    const trip = { id: 'r1', start: '2027-01-12', city: { name: 'Rom' }, packed: [] as string[] };
    const list = tripNudges([trip] as never, NOW);
    expect(list.map((n) => n.id)).toEqual(['trip3-r1', 'trip1-r1']);
    expect(list[0].at.getDate()).toBe(9);
    expect(tripNudges([{ ...trip, packed: ['g'] }] as never, NOW).map((n) => n.id)).toEqual(['trip1-r1']);
    expect(tripNudges([{ ...trip, start: '2027-01-05' }] as never, NOW)).toEqual([]);
  });

  it('Wetterumschwung nur bei deutlichem Unterschied oder neuem Regen', () => {
    const today = { date: '2027-01-05', tempMax: 12, tempMin: 4, rainProbability: 10, code: 1 };
    expect(weatherNudge(today, { ...today, date: '2027-01-06', tempMax: 10 }, NOW)).toBeNull();
    expect(weatherNudge(today, { ...today, date: '2027-01-06', tempMax: 3 }, NOW)?.title).toContain('9');
    expect(weatherNudge(today, { ...today, date: '2027-01-06', rainProbability: 90, code: 63 }, NOW)?.title).toBeTruthy();
    expect(weatherNudge({ ...today, date: '2027-01-04' }, { ...today, date: '2027-01-05', tempMax: 0 }, NOW)).toBeNull();
  });

  it('Termin am Vorabend', () => {
    const n = calendarNudge({ keyword: 'Date', start: new Date(2027, 0, 6, 19, 0) }, '2027-01-06', NOW)!;
    expect(n.title).toContain('Date');
    expect(n.at.getDate()).toBe(5);
    expect(calendarNudge(null, '2027-01-06', NOW)).toBeNull();
  });

  it('Probezeit: zwei Tage vorher, ehrlich je nachdem, ob ein Abo folgt', () => {
    const ends = new Date(2027, 0, 12, 9).getTime();
    const paid = trialEndNudge({ storeTrial: true, planExpiresAt: ends }, NOW)!;
    expect(paid.title).toContain('Abo');
    expect(paid.at.getDate()).toBe(10);
    const free = trialEndNudge({ storeTrial: true, introTrial: true, planExpiresAt: ends }, NOW)!;
    expect(free.title).toContain('Probezeit');
    expect(trialEndNudge({ planExpiresAt: ends }, NOW)).toBeNull();
    expect(trialEndNudge({ giftUntil: ends, planExpiresAt: null }, NOW)?.title).toContain('Probezeit');
  });

  it('Jahresabo-Angebot nur mit Store-Angebot', () => {
    const paidSince = NOW.getTime() - 20 * DAY;
    expect(yearlyOfferNudge(paidSince, NOW, [], null)).toBeNull();
    const n = yearlyOfferNudge(paidSince, NOW, [], { price: '49,99 €', saving: '26,90 €' })!;
    expect(n.body).toContain('49,99 €');
    expect(n.at.getDate()).toBe(10);
  });

  it('Kostprobe: erst Koffer, dann Wochenplan, dann nichts', () => {
    expect(tasterNudge(undefined, NOW)?.target.to).toBe('trip');
    expect(tasterNudge({ trip: { date: '2027-01-01' } }, NOW)?.target.to).toBe('week');
    expect(tasterNudge({ trip: { date: '2027-01-01' }, weekPlan: { date: '2027-01-01' } }, NOW)).toBeNull();
    expect(tasterNudge(undefined, NOW)!.at.getDay()).toBe(6);
  });
});

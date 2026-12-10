import { describe, expect, it } from '@jest/globals';

import { layoutCollage } from '../collage';
import {
  DEFAULT_POLL_QUESTION,
  POLL,
  REFERRAL,
  cleanText,
  isReferralCodeShape,
  normalizeReferralCode,
  pollResults,
  pollShareText,
  pollTimeLeft,
  publicPollTitles,
  referralDenial,
  referralDue,
  validatePollInput,
} from '../polls';

const slot = (img: number) => ({ img, left: 10, top: 5, width: 50, height: 40 });

describe('validatePollInput', () => {
  const base = {
    question: '  Welches\nzur Hochzeit?  ',
    imageCount: 3,
    options: [
      { title: 'Blau', garmentIds: ['g1', 'g2'], slots: [slot(0), slot(1)] },
      { title: '', garmentIds: ['g1', 'bad id!'], slots: [slot(0), slot(2)] },
    ],
  };

  it('bereinigt Frage und Titel, füllt leere Titel', () => {
    const res = validatePollInput(base);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.question).toBe('Welches zur Hochzeit?');
    expect(res.value.options[1].title).toBe('Outfit B');
    expect(res.value.options[1].garmentIds).toEqual(['g1']);
  });

  it('doppelte Titel: alle heißen Outfit A/B/C', () => {
    expect(publicPollTitles(['Blau', 'Blau', 'Rot'])).toEqual(['Outfit A', 'Outfit B', 'Outfit C']);
    expect(publicPollTitles(['Blau', 'blau '])).toEqual(['Outfit A', 'Outfit B']);
    expect(publicPollTitles(['Blau', '', 'Rot'])).toEqual(['Blau', 'Outfit B', 'Rot']);
    expect(publicPollTitles(['Outfit B', ''])).toEqual(['Outfit A', 'Outfit B']);
    const dup = validatePollInput({ ...base, options: [{ ...base.options[0], title: 'X' }, { ...base.options[1], title: 'x' }] });
    expect(dup.ok && dup.value.options.map((o) => o.title)).toEqual(['Outfit A', 'Outfit B']);
  });

  it('leere Frage = Standardfrage, lange Frage wird gekürzt', () => {
    const empty = validatePollInput({ ...base, question: '   ' });
    expect(empty.ok && empty.value.question).toBe(DEFAULT_POLL_QUESTION);
    const long = validatePollInput({ ...base, question: 'x'.repeat(200) });
    expect(long.ok && long.value.question.length).toBe(POLL.maxQuestion);
  });

  it('2 bis 4 Optionen', () => {
    expect(validatePollInput({ ...base, options: [base.options[0]] })).toEqual({ ok: false, error: 'options_count' });
    const five = Array.from({ length: 5 }, (_, i) => ({ title: '', garmentIds: [], slots: [slot(i % 3)] }));
    expect(validatePollInput({ ...base, options: five })).toEqual({ ok: false, error: 'options_count' });
  });

  it('Bilder müssen passen und alle benutzt sein', () => {
    expect(validatePollInput({ ...base, imageCount: 4 })).toEqual({ ok: false, error: 'images' });
    expect(validatePollInput({ ...base, options: [base.options[0], { title: '', garmentIds: [], slots: [slot(7)] }] })).toEqual({ ok: false, error: 'images' });
    expect(validatePollInput({ ...base, imageCount: 0 })).toEqual({ ok: false, error: 'images' });
  });

  it('leere, zu große, kaputte und doppelte Outfits', () => {
    expect(validatePollInput({ ...base, options: [base.options[0], { title: '', slots: [] }] })).toEqual({ ok: false, error: 'option_empty' });
    const many = { title: '', slots: Array.from({ length: POLL.maxSlotsPerOption + 1 }, () => slot(2)) };
    expect(validatePollInput({ ...base, options: [base.options[0], many] })).toEqual({ ok: false, error: 'too_many_slots' });
    expect(validatePollInput({ ...base, options: [base.options[0], { title: '', slots: [{ ...slot(2), width: 'x' }] }] })).toEqual({ ok: false, error: 'bad_slot' });
    expect(validatePollInput({ ...base, imageCount: 2, options: [{ slots: [slot(0), slot(1)] }, { slots: [slot(1), slot(0)] }] })).toEqual({ ok: false, error: 'duplicate_options' });
  });
});

describe('pollResults', () => {
  it('ohne Stimmen: alles 0, kein Favorit', () => {
    expect(pollResults([0, 0, 0])).toEqual({ counts: [0, 0, 0], total: 0, percents: [0, 0, 0], leaders: [] });
  });
  it('Prozente ergeben genau 100', () => {
    const r = pollResults([1, 1, 1]);
    expect(r.percents.reduce((a, b) => a + b, 0)).toBe(100);
    expect(r.percents).toEqual([34, 33, 33]);
    expect(r.leaders).toEqual([0, 1, 2]);
  });
  it('Favorit und ungültige Zählungen', () => {
    const r = pollResults([3, 1, -2, Number.NaN]);
    expect(r.total).toBe(4);
    expect(r.percents).toEqual([75, 25, 0, 0]);
    expect(r.leaders).toEqual([0]);
  });
});

describe('Hilfen', () => {
  it('Restzeit', () => {
    const now = 1_000_000_000;
    expect(pollTimeLeft(now + 6.5 * 86_400_000, now)).toBe('noch 6 Tage');
    expect(pollTimeLeft(now + 30 * 3_600_000, now)).toBe('noch 1 Tag');
    expect(pollTimeLeft(now + 5.2 * 3_600_000, now)).toBe('noch 5 Std.');
    expect(pollTimeLeft(now + 60_000, now)).toBe('noch wenige Minuten');
    expect(pollTimeLeft(now - 1, now)).toBe('beendet');
  });
  it('cleanText entfernt Steuer- und Richtungszeichen', () => {
    expect(cleanText('a\u202eb\u0000c', 10)).toBe('a b c');
    expect(cleanText(5, 10)).toBe('');
  });
  it('Teilen-Text mit und ohne Code', () => {
    expect(pollShareText({ question: 'Q?', url: 'https://x/p/1' })).toBe('Q?\nTipp kurz auf deinen Favoriten (ohne App, ohne Anmeldung): https://x/p/1');
    expect(pollShareText({ question: 'Q?', url: 'u', code: 'ABC234' })).not.toContain('ABC234');
    expect(pollShareText({ question: 'Q?', url: 'u', code: 'ABC234', withCode: true })).toContain('Code ABC234');
    expect(pollShareText({ question: 'Q?', url: 'u', code: null, withCode: true })).not.toContain('Code');
  });
  it('Collage-Layout taugt für die Seite (Prozente innerhalb der Karte)', () => {
    const slots = layoutCollage([{ category: 'tops' }, { category: 'bottoms' }, { category: 'shoes' }], 3 / 4);
    expect(slots).toHaveLength(3);
    for (const s of slots) {
      expect(s.left).toBeGreaterThanOrEqual(0);
      expect(s.left + s.width).toBeLessThanOrEqual(100);
    }
  });
});

describe('Einladungsbonus', () => {
  const now = Date.UTC(2026, 11, 10);
  const ok = { inviterId: 'u1', inviteeId: 'u2', inviteeCreatedAt: now - 86_400_000, alreadyRedeemed: false, inviteeDevice: 'd2', inviterDevice: 'd1', deviceUsed: false, now };

  it('Code-Form', () => {
    expect(normalizeReferralCode(' abc-234 ')).toBe('ABC234');
    expect(isReferralCodeShape('ABC234')).toBe(true);
    expect(isReferralCodeShape('ABC10O')).toBe(false);
    expect(isReferralCodeShape('ABC23')).toBe(false);
  });

  it('Regeln in Reihenfolge', () => {
    expect(referralDenial(ok)).toBeNull();
    expect(referralDenial({ ...ok, inviteeId: 'u1' })).toBe('own_code');
    expect(referralDenial({ ...ok, alreadyRedeemed: true })).toBe('already');
    expect(referralDenial({ ...ok, inviteeCreatedAt: now - (REFERRAL.redeemWindowDays + 1) * 86_400_000 })).toBe('too_late');
    expect(referralDenial({ ...ok, inviteeDevice: null })).toBe('no_device');
    expect(referralDenial({ ...ok, inviterDevice: 'd2' })).toBe('same_device');
    expect(referralDenial({ ...ok, deviceUsed: true })).toBe('device_used');
  });

  it('Bonus erst ab genug eigenen Teilen und einem Tag Kontoalter, nur einmal', () => {
    const old = now - REFERRAL.minAccountAgeHours * 3_600_000;
    expect(referralDue({ garments: REFERRAL.minGarments - 1, credited: false, inviteeCreatedAt: old, now })).toBe(false);
    expect(referralDue({ garments: REFERRAL.minGarments, credited: false, inviteeCreatedAt: old, now })).toBe(true);
    expect(referralDue({ garments: REFERRAL.minGarments, credited: false, inviteeCreatedAt: old + 60_000, now })).toBe(false);
    expect(referralDue({ garments: 20, credited: true, inviteeCreatedAt: old, now })).toBe(false);
  });
});

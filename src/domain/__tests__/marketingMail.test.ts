import { describe, expect, it } from '@jest/globals';

import { isValidEmail, marketingDue, maskEmail } from '../marketingMail';

const DAY = 86_400_000;
const NOW = new Date(2027, 0, 5, 9).getTime();

describe('freiwillige E-Mail', () => {
  it('prüft und maskiert Adressen', () => {
    expect(isValidEmail('anna@example.de')).toBe(true);
    expect(isValidEmail('anna@example')).toBe(false);
    expect(isValidEmail('an na@example.de')).toBe(false);
    expect(maskEmail('anna@example.de')).toBe('an•••@example.de');
  });

  it('Rückkehr nach Abo-Ende, sonst nach 30 Tagen ohne App, nie an Zahlende', () => {
    const base = { plan: 'free' as const, lastSeenAt: NOW - 10 * DAY, mailsSent: 0 };
    expect(marketingDue({ ...base, paidEndedAt: NOW - 35 * DAY }, NOW)).toBe('winback');
    expect(marketingDue({ ...base, paidEndedAt: NOW - 20 * DAY }, NOW)).toBeNull();
    expect(marketingDue({ ...base, lastSeenAt: NOW - 31 * DAY }, NOW)).toBe('inactive');
    expect(marketingDue({ ...base, plan: 'plus', lastSeenAt: NOW - 90 * DAY }, NOW)).toBeNull();
    // Gerade in der App gewesen: dort sieht sie das Angebot.
    expect(marketingDue({ ...base, lastSeenAt: NOW - DAY, paidEndedAt: NOW - 40 * DAY }, NOW)).toBeNull();
  });

  it('Abstand und Höchstzahl', () => {
    const base = { plan: 'free' as const, lastSeenAt: NOW - 100 * DAY, mailsSent: 1 };
    expect(marketingDue({ ...base, lastMailAt: NOW - 30 * DAY }, NOW)).toBeNull();
    expect(marketingDue({ ...base, lastMailAt: NOW - 61 * DAY }, NOW)).toBe('inactive');
    expect(marketingDue({ ...base, mailsSent: 3 }, NOW)).toBeNull();
    // Rückkehr-Mail nur einmal je Abo-Ende.
    expect(marketingDue({ ...base, paidEndedAt: NOW - 200 * DAY, lastMailAt: NOW - 70 * DAY }, NOW)).toBe('inactive');
  });
});

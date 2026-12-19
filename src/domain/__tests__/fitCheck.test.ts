import { describe, expect, it } from '@jest/globals';

import { fitCorrection, preferRefit, sanitizeFitCheck, shouldCheckFit } from '../fitCheck';

describe('fitCheck', () => {
  it('prüft nur Vorderansicht am eingebauten Modell und nicht Schmuck', () => {
    expect(shouldCheckFit('shoes', 'front', false)).toBe(true);
    expect(shouldCheckFit('shoes', 'back', false)).toBe(false);
    expect(shouldCheckFit('jewelry', 'front', false)).toBe(false);
    expect(shouldCheckFit('shoes', 'front', true)).toBe(false);
  });

  it('ok ohne Mängel ergibt keine Korrektur', () => {
    expect(fitCorrection(sanitizeFitCheck({ ok: true, issues: [{ aspect: 'length', fix: 'longer' }] }))).toBeNull();
    expect(fitCorrection(sanitizeFitCheck({ ok: false, issues: [] }))).toBeNull();
    expect(fitCorrection(null)).toBeNull();
  });

  it('baut die Korrektur aus höchstens drei bereinigten Anweisungen', () => {
    const r = sanitizeFitCheck({
      ok: false,
      issues: [
        { aspect: 'length', fix: 'Knee-high boots:\nthe shaft reaches just below the knee.' },
        { aspect: 'weird', fix: 'No button placket, pullover style.' },
        { aspect: 'shape', fix: 'x' },
        { aspect: 'color', fix: 'Cream colour.' },
        { aspect: 'extra', fix: 'No belt.' },
      ],
    });
    expect(r.ok).toBe(false);
    expect(r.issues).toHaveLength(3);
    expect(r.issues[1].aspect).toBe('details');
    const text = fitCorrection(r)!;
    expect(text).toContain('- Knee-high boots: the shaft reaches just below the knee.');
    expect(text).not.toContain('No belt');
    expect(text.split('\n')).toHaveLength(4);
  });

  it('kürzt sehr lange Anweisungen', () => {
    const r = sanitizeFitCheck({ ok: false, issues: [{ aspect: 'details', fix: 'a'.repeat(1000) }] });
    expect(r.issues[0].fix.length).toBe(240);
  });

  it('übernimmt die Korrektur nur, wenn sie besser geprüft wird', () => {
    const bad = { ok: false, issues: [{ aspect: 'length' as const, fix: 'a' }, { aspect: 'details' as const, fix: 'b' }] };
    expect(preferRefit(bad, null)).toBe(false);
    expect(preferRefit(bad, { ok: true, issues: [] })).toBe(true);
    expect(preferRefit(bad, { ok: false, issues: [bad.issues[0]] })).toBe(true);
    expect(preferRefit(bad, bad)).toBe(false);
  });
});

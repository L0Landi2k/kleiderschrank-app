import { describe, expect, it } from '@jest/globals';

import { pushTrail, sanitizeFeedbackContext, screenName } from '../feedback';

describe('Fehlermeldungen', () => {
  it('schickt Bereiche ohne Kennungen mit', () => {
    expect(screenName('/garment/g_12ab?from=x')).toBe('/garment/…');
    expect(screenName('/style-quiz')).toBe('/style-quiz');
    expect(screenName('/recap/2026-12')).toBe('/recap/2026-12');
    expect(screenName('/')).toBe('/');
  });

  it('merkt sich die letzten Bereiche ohne Wiederholung', () => {
    let trail: string[] = [];
    for (const p of ['/', '/today', '/today', '/garment/g_1', '/garment/g_2']) trail = pushTrail(trail, p, 3);
    expect(trail).toEqual(['/garment/…', '/today', '/']);
  });

  it('übernimmt nur bekannte, kurze Angaben', () => {
    const c = sanitizeFeedbackContext({ app: '0.3.0', garments: 12, name: 'Anna', os: 'a\nb', device: 'x'.repeat(900), trail: null });
    expect(c).toEqual({ app: '0.3.0', garments: '12', os: 'a b', device: 'x'.repeat(300) });
    expect(sanitizeFeedbackContext('x')).toEqual({});
  });
});

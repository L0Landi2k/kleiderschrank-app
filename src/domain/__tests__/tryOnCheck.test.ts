import { describe, expect, it } from '@jest/globals';

import { maxTryOnRedos, shouldCheckWaist, waistbandVisible } from '../tryOnCheck';

const plan = { tuck: 'out', outerwear: null, rollSleeves: false } as const;

describe('Prüfung „Drüber getragen“', () => {
  it('prüft nur, wo der Bund verdeckt sein müsste', () => {
    expect(shouldCheckWaist(plan)).toBe(true);
    expect(shouldCheckWaist({ ...plan, outerwear: 'open' })).toBe(true);
    expect(shouldCheckWaist({ ...plan, tuck: 'in' })).toBe(false);
    expect(shouldCheckWaist({ ...plan, tuck: null })).toBe(false);
    expect(shouldCheckWaist({ ...plan, cropped: true })).toBe(false);
    expect(shouldCheckWaist({ ...plan, outerwear: 'closed' })).toBe(false);
  });

  it('nimmt nur eine eindeutige Antwort', () => {
    expect(waistbandVisible('{"center":"button","waistband_visible":true}')).toBe(true);
    expect(waistbandVisible('{"center":"hem","waistband_visible":false}')).toBe(false);
    for (const bad of ['', 'null', '{"center":"abgeschn', '{"waistband_visible":"true"}']) expect(waistbandVisible(bad)).toBeNull();
  });

  it('begrenzt kostenlose Neuversuche', () => {
    expect(maxTryOnRedos(2)).toBe(2);
    expect(maxTryOnRedos(40)).toBe(21);
  });
});

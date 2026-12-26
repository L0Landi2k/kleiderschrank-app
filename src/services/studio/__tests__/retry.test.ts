import { describe, expect, it } from '@jest/globals';

import { isTemporary, StudioError, withRetry } from '../types';

const failing = (errors: unknown[]) => {
  let calls = 0;
  const call = async () => {
    const e = errors[calls++];
    if (e) throw e;
    return 'ok';
  };
  return { call, calls: () => calls };
};

describe('Bild-KI: vorübergehende Fehler', () => {
  const lost = new StudioError('weg', undefined, 'lost');

  it('trennt Netzfehler von Mängeln am Teil', () => {
    expect(isTemporary(lost)).toBe(true);
    expect(isTemporary(new StudioError('gestört', 503))).toBe(true);
    expect(isTemporary(new StudioError('kein Bild'))).toBe(false);
    expect(isTemporary(new StudioError('Kontingent', 429))).toBe(false);
  });

  it('wiederholt nach einem Abbruch, aber höchstens zweimal', async () => {
    const once = failing([lost]);
    expect(await withRetry(once.call, [0, 0])).toBe('ok');
    const always = failing([lost, lost, lost, lost]);
    await expect(withRetry(always.call, [0, 0])).rejects.toBe(lost);
    expect(always.calls()).toBe(3);
  });

  it('wiederholt weder echte Fehler noch Zeitabläufe (die können schon Geld gekostet haben)', async () => {
    for (const e of [new StudioError('kein Bild'), new StudioError('zu lange', undefined, 'timeout')]) {
      const f = failing([e]);
      await expect(withRetry(f.call, [0, 0])).rejects.toBe(e);
      expect(f.calls()).toBe(1);
    }
  });
});

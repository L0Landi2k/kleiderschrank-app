import { describe, expect, it } from '@jest/globals';

import { eagerRefits } from '../refitPlan';

const c = (id: string, stale: boolean, wearCount = 0, createdAt = 0) => ({ id, stale, wearCount, createdAt });

describe('eagerRefits', () => {
  it('passt neue Teile immer an, veraltete nur die meistgetragenen', () => {
    const ids = eagerRefits([c('neu', false), c('a', true, 1), c('b', true, 9), c('c', true, 5)], [], 2);
    expect(ids).toEqual(['neu', 'b', 'c']);
  });

  it('nimmt gerade getragene Teile zuerst, auch wenn sie selten getragen wurden', () => {
    const ids = eagerRefits([c('a', true, 1), c('b', true, 9)], ['a'], 1);
    expect(ids).toEqual(['a', 'b']);
  });

  it('ignoriert Vorrang-IDs, die nichts brauchen', () => {
    expect(eagerRefits([c('a', true, 1)], ['x'])).toEqual(['a']);
  });
});

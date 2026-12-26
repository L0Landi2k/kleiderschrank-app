import { beforeEach, describe, expect, it } from '@jest/globals';

import type { Garment } from '@/domain/types';

import { useStudio } from '../studioStore';

const g = (id: string, category: Garment['category']) => ({ id, category }) as Garment;

describe('Rückgängig im Studio', () => {
  beforeEach(() => useStudio.setState({ selection: {}, past: [] }));

  it('nimmt Schritte der Reihe nach zurück, auch „Alles ausziehen“', () => {
    const s = useStudio.getState();
    s.put(g('a', 'tops'));
    s.put(g('b', 'bottoms'));
    s.clear();
    expect(useStudio.getState().selection).toEqual({});
    s.undo();
    expect(useStudio.getState().selection).toEqual({ tops: 'a', bottoms: 'b' });
    s.undo();
    expect(useStudio.getState().selection).toEqual({ tops: 'a' });
    s.undo();
    s.undo();
    expect(useStudio.getState().selection).toEqual({});
    expect(useStudio.getState().past).toHaveLength(0);
  });
});

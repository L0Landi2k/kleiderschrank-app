import { describe, expect, it } from '@jest/globals';

import { wornWhileFitting } from '../layout';

const g = (id: string) => ({ id });
const readyExcept = (...missing: string[]) => (x: { id: string }) => !missing.includes(x.id);

describe('Modell behält das bisherige Teil an, bis das neue fertig ist', () => {
  const shown = { tops: g('tee'), bottoms: g('shorts'), shoes: g('sneaker') };

  it('zeigt beim Hosentausch die alte Hose, bis die neue angepasst ist', () => {
    const wanted = { ...shown, bottoms: g('chino') };
    expect(wornWhileFitting(shown, wanted, readyExcept('chino'))).toEqual(shown);
    expect(wornWhileFitting(shown, wanted, readyExcept())).toEqual(wanted);
  });

  it('bleibt beim Durchwischen mehrerer unfertiger Teile beim letzten fertigen', () => {
    const first = wornWhileFitting(shown, { ...shown, bottoms: g('a') }, readyExcept('a', 'b'));
    expect(wornWhileFitting(first, { ...shown, bottoms: g('b') }, readyExcept('a', 'b')).bottoms?.id).toBe('shorts');
  });

  it('nimmt abgelegte Teile sofort weg und zeigt fertige sofort', () => {
    expect(wornWhileFitting(shown, { tops: g('tee') }, readyExcept())).toEqual({ tops: g('tee') });
    expect(wornWhileFitting({}, { tops: g('neu') }, readyExcept('neu'))).toEqual({});
  });

  it('wechselt zwischen Kleid und Zweiteiler erst, wenn das Neue fertig ist', () => {
    expect(wornWhileFitting(shown, { dresses: g('kleid'), shoes: g('sneaker') }, readyExcept('kleid'))).toEqual(shown);
    const dressed = { dresses: g('kleid') };
    expect(wornWhileFitting(dressed, { tops: g('tee'), bottoms: g('chino') }, readyExcept('chino'))).toEqual(dressed);
    expect(wornWhileFitting(dressed, { tops: g('tee'), bottoms: g('chino') }, readyExcept())).toEqual({ tops: g('tee'), bottoms: g('chino') });
  });
});

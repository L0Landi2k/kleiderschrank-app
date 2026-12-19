import { describe, expect, it } from '@jest/globals';

import { AUTO_TRY_ON_DWELL_MS, autoTryOnDelay } from '../autoTryOn';

describe('autoTryOnDelay', () => {
  it('Look des Tages mit Ebenen-Vorschau: erst nach kurzem Verweilen', () => {
    expect(autoTryOnDelay({ autoStart: true, previewReady: true, focused: true })).toBe(AUTO_TRY_ON_DWELL_MS);
  });
  it('ohne Vorschau fast sofort, sonst bliebe die Karte leer', () => {
    expect(autoTryOnDelay({ autoStart: true, previewReady: false, focused: true })).toBeLessThan(1000);
  });
  it('im Studio getippt: sofort', () => {
    expect(autoTryOnDelay({ autoStart: true, previewReady: true, focused: true, requested: true })).toBe(0);
  });
  it('anderer Reiter oder kein Auto-Start: nichts', () => {
    expect(autoTryOnDelay({ autoStart: true, previewReady: true, focused: false })).toBeNull();
    expect(autoTryOnDelay({ autoStart: false, previewReady: true, focused: true })).toBeNull();
  });
  it('feste Verweilzeit (Studio) bleibt', () => {
    expect(autoTryOnDelay({ autoStart: false, autoDelayMs: 1200, previewReady: true, focused: true })).toBe(1200);
  });
});

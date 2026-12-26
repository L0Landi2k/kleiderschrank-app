import { describe, expect, it } from '@jest/globals';

import { AUTO_TRY_ON_DWELL_MS, autoTryOnAllowed, autoTryOnDelay, autoTryOnResumed, autoTryOnSeen, autoTryOnStarted, EMPTY_AUTO_LOG } from '../autoTryOn';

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
  it('im Studio getauscht: kurz warten, damit Durchwischen kein Foto je Teil kostet', () => {
    const delay = autoTryOnDelay({ autoStart: true, previewReady: true, focused: true, requested: true, swapped: true });
    expect(delay).toBeGreaterThanOrEqual(1000);
    expect(delay).toBeLessThan(2000);
  });
  it('anderer Reiter oder kein Auto-Start: nichts', () => {
    expect(autoTryOnDelay({ autoStart: true, previewReady: true, focused: false })).toBeNull();
    expect(autoTryOnDelay({ autoStart: false, previewReady: true, focused: true })).toBeNull();
  });
  it('feste Verweilzeit (Studio) bleibt', () => {
    expect(autoTryOnDelay({ autoStart: false, autoDelayMs: 1200, previewReady: true, focused: true })).toBe(1200);
  });

  it('wartet auf Ebenen, die gerade angepasst werden', () => {
    expect(autoTryOnDelay({ autoStart: true, previewReady: false, previewComing: true, focused: true })).toBeNull();
    expect(autoTryOnDelay({ autoStart: true, previewReady: true, previewComing: true, focused: true })).toBe(AUTO_TRY_ON_DWELL_MS);
    expect(autoTryOnDelay({ autoStart: true, previewReady: false, previewComing: false, focused: true })).toBe(600);
  });
});

describe('ein automatisches Foto am Tag', () => {
  const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;

  it('einmal am Tag, danach nur derselbe Look', () => {
    let log = EMPTY_AUTO_LOG;
    expect(autoTryOnAllowed(log, { today: day(1), key: 'a', trial: false })).toBe(true);
    log = autoTryOnStarted(log, { today: day(1), key: 'a' });
    expect(autoTryOnAllowed(log, { today: day(1), key: 'a', trial: false })).toBe(true);
    expect(autoTryOnAllowed(log, { today: day(1), key: 'b', trial: false })).toBe(false);
    expect(autoTryOnAllowed(log, { today: day(1), key: 'b', trial: true })).toBe(true);
    expect(autoTryOnAllowed(log, { today: day(2), key: 'b', trial: false })).toBe(true);
  });

  it('pausiert nach 5 ungesehenen Tagen, Tippen schaltet wieder ein', () => {
    let log = EMPTY_AUTO_LOG;
    for (let d = 1; d <= 5; d++) log = autoTryOnStarted(log, { today: day(d), key: `k${d}` });
    // Tag 6: die Tage 1 bis 5 blieben ungesehen
    expect(autoTryOnAllowed(log, { today: day(6), key: 'k6', trial: false })).toBe(false);
    log = autoTryOnStarted(log, { today: day(6), key: 'k6' });
    expect(log.paused).toBe(true);
    expect(autoTryOnAllowed(log, { today: day(7), key: 'k7', trial: false })).toBe(false);
    expect(autoTryOnAllowed(log, { today: day(7), key: 'k7', trial: true })).toBe(true);
    log = autoTryOnResumed(log);
    expect(autoTryOnAllowed(log, { today: day(7), key: 'k7', trial: false })).toBe(true);
  });

  it('ein angesehener Tag setzt den Zähler zurück', () => {
    let log = EMPTY_AUTO_LOG;
    for (let d = 1; d <= 4; d++) log = autoTryOnStarted(log, { today: day(d), key: `k${d}` });
    log = autoTryOnSeen(log, day(4));
    log = autoTryOnStarted(log, { today: day(5), key: 'k5' });
    expect(log.missed).toBe(0);
    expect(autoTryOnAllowed(log, { today: day(9), key: 'k9', trial: false })).toBe(true);
  });
});

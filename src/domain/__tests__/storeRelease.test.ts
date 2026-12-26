import { describe, expect, it } from '@jest/globals';

import { STORE_UPDATE_SNOOZE_MS, storeUpdateFor, storeUpdateSnoozed, storeUpdateUrl, type StoreReleases } from '../storeRelease';

const b = (build: number) => ({ build, version: '0.3.0' });

describe('storeUpdateFor', () => {
  const onlyTest: StoreReleases = { android: { test: b(5) } };
  const both: StoreReleases = { ios: { test: b(9), public: b(7) } };

  it('meldet nur eine neuere Fassung', () => {
    expect(storeUpdateFor('android', '3', onlyTest, false)).toEqual({ ...b(5), platform: 'android', channel: 'test' });
    expect(storeUpdateFor('android', '5', onlyTest, true)).toBeNull();
    expect(storeUpdateFor('android', '6', onlyTest, true)).toBeNull();
    expect(storeUpdateFor('ios', '3', onlyTest, true)).toBeNull();
    expect(storeUpdateFor('android', '3', undefined, true)).toBeNull();
  });

  it('schweigt bei APK aus GitHub, Web und unbekannter Nummer', () => {
    expect(storeUpdateFor('android', '1', onlyTest, true)).toBeNull();
    expect(storeUpdateFor('android', null, onlyTest, true)).toBeNull();
    expect(storeUpdateFor('android', '0.3.0', onlyTest, true)).toBeNull();
    expect(storeUpdateFor('web', '3', onlyTest, true)).toBeNull();
  });

  it('zeigt die Testfassung nur Testerinnen', () => {
    expect(storeUpdateFor('ios', '7', both, false)).toBeNull();
    expect(storeUpdateFor('ios', '6', both, false)?.build).toBe(7);
    expect(storeUpdateFor('ios', '7', both, true)?.build).toBe(9);
    // Neuer als öffentlich = kommt aus dem Test
    expect(storeUpdateFor('ios', '8', both, false)?.channel).toBe('test');
  });

  it('nimmt die öffentliche Fassung, wenn es keine Testfassung gibt', () => {
    expect(storeUpdateFor('ios', '3', { ios: { public: b(7) } }, true)?.channel).toBe('public');
  });
});

it('„Später“ gilt je Fassung und läuft ab', () => {
  expect(storeUpdateSnoozed(null, 5, 1000)).toBe(false);
  expect(storeUpdateSnoozed({ build: 5, at: 1000 }, 5, 2000)).toBe(true);
  expect(storeUpdateSnoozed({ build: 5, at: 1000 }, 6, 2000)).toBe(false);
  expect(storeUpdateSnoozed({ build: 5, at: 1000 }, 5, 1000 + STORE_UPDATE_SNOOZE_MS)).toBe(false);
});

it('führt Testerinnen auf dem iPhone zu TestFlight', () => {
  expect(storeUpdateUrl({ platform: 'ios', channel: 'test' })).toContain('testflight');
  expect(storeUpdateUrl({ platform: 'ios', channel: 'public' })).toContain('apps.apple.com');
  expect(storeUpdateUrl({ platform: 'android', channel: 'test' })).toContain('de.tuckly.app');
});

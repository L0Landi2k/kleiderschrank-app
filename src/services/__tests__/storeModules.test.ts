import { afterEach, describe, expect, jest, test } from '@jest/globals';

/**
 * Absturzberichte (Sentry) und Käufe (RevenueCat) kommen mit der APK 0.3.0. Ältere APKs bekommen den
 * Code per Update: ohne natives Modul (oder ohne Schlüssel) dürfen die Pakete nicht laden.
 * (EXPO_PUBLIC_* wird beim Übersetzen eingesetzt, der Fall „mit Schlüssel“ lässt sich hier nicht nachstellen.)
 */

const mockLoaded: string[] = [];
jest.mock('@sentry/react-native', () => {
  mockLoaded.push('sentry');
  return { init: jest.fn(), wrap: (c: unknown) => c, captureException: jest.fn() };
});
jest.mock('react-native-purchases', () => {
  mockLoaded.push('purchases');
  return { default: { configure: jest.fn() }, LOG_LEVEL: {} };
});

jest.mock('@/services/backend/api', () => ({ isBackendMode: () => !!process.env.EXPO_PUBLIC_API_URL }));
jest.mock('@/store/consent', () => ({ useConsent: { getState: () => ({ crashReports: true }) } }));

let mockNative = false;

function load() {
  let out!: { crash: typeof import('../crash'); purchases: typeof import('../purchases') };
  jest.isolateModules(() => {
    const rn = require('react-native');
    jest.spyOn(rn.TurboModuleRegistry, 'get').mockImplementation((name) => (mockNative && name === 'RNSentry' ? {} : null));
    rn.NativeModules.RNPurchases = mockNative ? {} : undefined;
    out = { crash: require('../crash'), purchases: require('../purchases') };
  });
  return out;
}

const ENV = { ...process.env };
afterEach(() => {
  process.env = { ...ENV };
  mockNative = false;
  mockLoaded.length = 0;
});

describe('Store-Module ohne natives Modul', () => {
  test('ohne Schlüssel: nichts laden, nicht verfügbar', () => {
    // CI setzt die echten Schlüssel als Repo-Variablen in die Umgebung – hier ausdrücklich ohne.
    delete process.env.EXPO_PUBLIC_SENTRY_DSN;
    delete process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
    delete process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
    mockNative = true;
    const { crash, purchases } = load();
    crash.initCrashReporting();
    expect(crash.crashReportingAvailable()).toBe(false);
    expect(purchases.purchasesAvailable()).toBe(false);
    expect(mockLoaded).toEqual([]);
  });

  test('alte APK mit Schlüsseln: nichts laden', () => {
    process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://x@o1.ingest.de.sentry.io/1';
    process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY = 'goog_x';
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_x';
    process.env.EXPO_PUBLIC_API_URL = 'https://api.example';
    const { crash, purchases } = load();
    crash.initCrashReporting();
    expect(crash.crashReportingAvailable()).toBe(false);
    expect(purchases.purchasesAvailable()).toBe(false);
    expect(mockLoaded).toEqual([]);
  });

  test('Adressen ohne Abfrageteil', () => {
    const { crash } = load();
    expect(crash.stripQuery('https://a.b/c?token=1#x')).toBe('https://a.b/c');
  });
});

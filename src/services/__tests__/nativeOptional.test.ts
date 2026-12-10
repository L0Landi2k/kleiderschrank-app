import { afterEach, describe, expect, jest, test } from '@jest/globals';

/**
 * Ältere installierte APKs (vor 0.2.0) und Expo Go haben die nativen Module für Teilen, Bild-Export
 * und Kalender nicht, bekommen den neuen Code aber per Update. Die Dienste dürfen dann beim Import
 * nicht abstürzen, die Pakete nicht laden und müssen „nicht verfügbar“ melden.
 */

let mockNativePresent = false;
let mockExpoGo = false;

jest.mock('expo', () => ({
  requireOptionalNativeModule: () => (mockNativePresent ? {} : null),
  isRunningInExpoGo: () => mockExpoGo,
}));
jest.mock('expo-file-system/legacy', () => ({}));

const mockLoaded: string[] = [];
// Ohne natives Modul würde das echte Paket beim Laden werfen – hier merken wir uns nur, ob es geladen wurde.
jest.mock('expo-sharing', () => {
  mockLoaded.push('expo-sharing');
  return { shareAsync: jest.fn(), getSharedPayloads: () => [], clearSharedPayloads: jest.fn() };
});
jest.mock('expo-calendar', () => {
  mockLoaded.push('expo-calendar');
  return { getCalendarPermissions: jest.fn() };
});
jest.mock('react-native-view-shot', () => {
  mockLoaded.push('react-native-view-shot');
  return { captureRef: jest.fn() };
});

type Services = {
  shareImage: typeof import('../shareImage');
  shareIn: typeof import('../shareIn');
  calendar: typeof import('../calendar');
};

function load(): Services {
  let out!: Services;
  jest.isolateModules(() => {
    // view-shot meldet sich über die TurboModule-Registry bzw. NativeModules.
    const rn = require('react-native');
    jest.spyOn(rn.TurboModuleRegistry, 'get').mockImplementation(() => (mockNativePresent ? {} : null));
    rn.NativeModules.RNViewShot = undefined;
    out = {
      shareImage: require('../shareImage'),
      shareIn: require('../shareIn'),
      calendar: require('../calendar'),
    };
  });
  return out;
}

afterEach(() => {
  mockNativePresent = false;
  mockExpoGo = false;
  mockLoaded.length = 0;
});

describe('native Module fehlen (alte APK)', () => {
  test('Import wirft nicht, alles meldet „nicht verfügbar“, kein Paket wird geladen', async () => {
    const s = load();
    expect(s.shareImage.shareImageAvailable()).toBe(false);
    expect(s.shareImage.shareFileAvailable()).toBe(false);
    expect(s.shareIn.shareInAvailable()).toBe(false);
    expect(s.calendar.calendarAvailable()).toBe(false);
    await expect(s.shareIn.readShared()).resolves.toEqual([]);
    await expect(s.shareImage.shareFile('file:///x.png', 'Teilen')).resolves.toBe(false);
    await expect(s.shareImage.shareView({ current: null }, { title: 'x', aspect: 1.25 })).resolves.toBe(false);
    await expect(s.calendar.eventsBetween(new Date(), new Date())).resolves.toEqual([]);
    await expect(s.calendar.requestCalendar()).resolves.toBe(false);
    expect(() => s.shareIn.clearShared()).not.toThrow();
    expect(mockLoaded).toEqual([]);
  });
});

describe('Expo Go', () => {
  test('Kalender gilt als nicht verfügbar, auch wenn ein Modul gemeldet wird', () => {
    mockNativePresent = true;
    mockExpoGo = true;
    const s = load();
    expect(s.calendar.calendarAvailable()).toBe(false);
    expect(mockLoaded).not.toContain('expo-calendar');
  });
});

describe('neue APK', () => {
  test('mit nativen Modulen sind Teilen und Kalender verfügbar', () => {
    mockNativePresent = true;
    const s = load();
    expect(s.shareIn.shareInAvailable()).toBe(true);
    expect(s.shareImage.shareFileAvailable()).toBe(true);
    expect(s.shareImage.shareImageAvailable()).toBe(true);
    expect(s.calendar.calendarAvailable()).toBe(true);
    expect(mockLoaded).toEqual(expect.arrayContaining(['expo-sharing', 'expo-calendar', 'react-native-view-shot']));
  });
});

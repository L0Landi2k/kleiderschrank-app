import { requireOptionalNativeModule } from 'expo';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Geräte-Kennung für die Testphase: Ein Gerät bekommt nur einmal eine kostenlose Testphase,
 * auch wenn die App neu installiert oder das Konto gelöscht wird. Der Server speichert nur
 * einen Hash davon.
 *
 * - Android: Android-ID (bleibt bei Neuinstallation gleich, je App-Signatur verschieden).
 *   Das Modul steckt erst in neuen App-Versionen; ältere nutzen die Keystore-Kennung.
 * - iOS: zufällige Kennung im Schlüsselbund; Einträge dort überstehen das Löschen der App.
 *   „THIS_DEVICE_ONLY“, damit sie nicht per Backup auf ein neues Gerät wandert.
 */

const KEY = 'device_id';

type AppLib = typeof import('expo-application');

function androidId(): string | null {
  if (Platform.OS !== 'android') return null;
  try {
    if (!requireOptionalNativeModule('ExpoApplication')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const id = (require('expo-application') as AppLib).getAndroidId();
    return id ? `android-${id}` : null;
  } catch {
    return null;
  }
}

/** Build-Nummer der installierten App (Store-Fassung); null im Web und in älteren Apps ohne das Modul. */
export function nativeBuild(): string | null {
  if (Platform.OS === 'web') return null;
  try {
    if (!requireOptionalNativeModule('ExpoApplication')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('expo-application') as AppLib).nativeBuildVersion;
  } catch {
    return null;
  }
}

async function keychainId(): Promise<string | null> {
  const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  try {
    const existing = await SecureStore.getItemAsync(KEY, options);
    if (existing) return existing;
    const id = `${Platform.OS}-${randomUUID()}`;
    await SecureStore.setItemAsync(KEY, id, options);
    return id;
  } catch {
    return null;
  }
}

let cached: Promise<string | null> | null = null;

export function deviceId(): Promise<string | null> {
  cached ??= (async () => androidId() ?? (await keychainId()))();
  return cached;
}

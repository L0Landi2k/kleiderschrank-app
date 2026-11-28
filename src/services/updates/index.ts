import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';

/**
 * Over-the-Air-Updates. Die native Schicht lädt Updates nur beim Start und
 * aktiviert sie erst beim nächsten Start. Damit eine neue Version schon nach
 * einem einzigen Neustart läuft, prüfen wir zusätzlich selbst.
 */

export interface UpdateInfo {
  /** Zeitpunkt, zu dem die laufende Version veröffentlicht wurde. */
  createdAt: Date | null;
  /** true, wenn noch die in der APK enthaltene Version läuft. */
  embedded: boolean;
}

export function updatesEnabled(): boolean {
  return Updates.isEnabled && !__DEV__;
}

export function currentUpdate(): UpdateInfo {
  return { createdAt: Updates.createdAt, embedded: Updates.isEmbeddedLaunch };
}

/** Sucht nach einer neueren Version und lädt sie herunter. true = liegt bereit. */
export async function fetchNewUpdate(): Promise<boolean> {
  if (!updatesEnabled()) return false;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const result = await Updates.fetchUpdateAsync();
    return result.isNew;
  } catch {
    // Kein Netz o. Ä.: einfach mit der vorhandenen Version weiterarbeiten.
    return false;
  }
}

const AUTO_APPLY_KEY = 'updates-last-auto-apply';
/** Schutz vor einer Neustart-Schleife, falls eine Version nicht startet und zurückgerollt wird. */
const AUTO_APPLY_PAUSE_MS = 3 * 60_000;

/** true, wenn ein automatischer Neustart jetzt erlaubt ist; merkt sich den Zeitpunkt. */
export async function claimAutoApply(): Promise<boolean> {
  try {
    const last = Number(await AsyncStorage.getItem(AUTO_APPLY_KEY)) || 0;
    if (Date.now() - last < AUTO_APPLY_PAUSE_MS) return false;
    await AsyncStorage.setItem(AUTO_APPLY_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** Startet die App mit der heruntergeladenen Version neu. */
export async function applyUpdate(): Promise<void> {
  if (!updatesEnabled()) return;
  await Updates.reloadAsync().catch(() => undefined);
}

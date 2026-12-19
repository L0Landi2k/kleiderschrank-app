import * as FileSystem from 'expo-file-system/legacy';

import { BACKEND_URL, currentToken } from '@/services/backend/api';

/**
 * Bilder aus dem geteilten Schrank des Partners (iOS/Android): liegen im Cache-Ordner der App und werden nur
 * einmal geladen. Der Dateiname trägt die Größe, eine geänderte Datei hat also einen neuen Namen.
 */

const root = () => `${FileSystem.cacheDirectory ?? ''}partner/`;
const pathOf = (name: string) => root() + name;

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(root());
  if (!info.exists) await FileSystem.makeDirectoryAsync(root(), { intermediates: true });
}

/** Lokale Adresse der Datei, falls schon geladen. */
export async function partnerFileUri(name: string): Promise<string | null> {
  const info = await FileSystem.getInfoAsync(pathOf(name)).catch(() => null);
  return info?.exists && !info.isDirectory && info.size > 0 ? pathOf(name) : null;
}

/** Datei laden (falls nötig) und lokale Adresse liefern; null bei Fehler. */
export async function fetchPartnerFile(name: string): Promise<string | null> {
  const ready = await partnerFileUri(name);
  if (ready) return ready;
  const token = await currentToken();
  if (!token) return null;
  await ensureDir();
  const tmp = `${pathOf(name)}.part`;
  try {
    const res = await FileSystem.downloadAsync(`${BACKEND_URL}/v1/household/partner/files/${encodeURIComponent(name)}`, tmp, { headers: { authorization: `Bearer ${token}` } });
    if (res.status < 200 || res.status >= 300) throw new Error(String(res.status));
    await FileSystem.moveAsync({ from: tmp, to: pathOf(name) });
    return pathOf(name);
  } catch {
    void FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => undefined);
    return null;
  }
}

/** Alles vom Partner Geladene entfernen (Verknüpfung gelöst oder Teilen beendet). */
export async function clearPartnerFiles(): Promise<void> {
  await FileSystem.deleteAsync(root(), { idempotent: true }).catch(() => undefined);
}

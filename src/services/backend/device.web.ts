/**
 * Web (Testplattform): Kennung im Browser-Speicher. Schützt kaum gegen Mehrfach-Testphasen,
 * dort greift die IP-Bremse des Servers.
 */
const KEY = 'device_id';

export async function deviceId(): Promise<string | null> {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    let id = storage.getItem(KEY);
    if (!id) {
      id = `web-${globalThis.crypto.randomUUID()}`;
      storage.setItem(KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** Build-Nummer einer Store-Fassung gibt es im Web nicht. */
export function nativeBuild(): string | null {
  return null;
}

/** Web hat keinen Keystore – nur für Entwicklung/Vorschau gedacht. */
export async function getSecret(key: string): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
export async function setSecret(key: string, value: string): Promise<void> {
  try {
    if (value) globalThis.localStorage?.setItem(key, value);
    else globalThis.localStorage?.removeItem(key);
  } catch {
    // ignorieren
  }
}

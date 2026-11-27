import * as SecureStore from 'expo-secure-store';

/** Geheimnisse (API-Schlüssel) im Keychain/Keystore des Geräts. */
export async function getSecret(key: string): Promise<string | null> {
  return SecureStore.getItemAsync(key);
}
export async function setSecret(key: string, value: string): Promise<void> {
  if (value) await SecureStore.setItemAsync(key, value);
  else await SecureStore.deleteItemAsync(key);
}

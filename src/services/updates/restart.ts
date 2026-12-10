import * as Updates from 'expo-updates';
import { DevSettings } from 'react-native';

/** Startet die App neu (z. B. nach Sprachwechsel). false = ging nicht, Wechsel wirkt beim nächsten Start. */
export async function restartApp(): Promise<boolean> {
  if (__DEV__) {
    DevSettings.reload();
    return true;
  }
  try {
    await Updates.reloadAsync();
    return true;
  } catch {
    return false;
  }
}

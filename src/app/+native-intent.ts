/**
 * Systemadressen umbiegen: Teilt eine andere App etwas mit uns (Android), meldet expo-sharing
 * die Adresse „kleiderschrank://expo-sharing“ – beim Kaltstart wie beim Wechsel in die laufende App.
 * Die gehört zur Teilen-Ansicht. Alles andere bleibt, wie es ist.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return path.includes('expo-sharing') ? '/share' : path;
  } catch {
    return path;
  }
}

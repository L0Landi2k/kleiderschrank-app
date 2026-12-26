import { router } from 'expo-router';

type Tab = '/(tabs)' | '/(tabs)/today' | '/(tabs)/studio' | '/(tabs)/planner';

/**
 * Wechselt aus einem darüberliegenden Bildschirm (Teil-Detail, Rotation, Benachrichtigung) zu
 * einem Reiter. Erst alles Darüberliegende schließen, sonst läge die Reiter-Ansicht ein zweites
 * Mal auf dem Stapel.
 */
export function openTab(pathname: Tab, params?: Record<string, string>): void {
  if (router.canDismiss()) router.dismissAll();
  router.navigate({ pathname, params });
}

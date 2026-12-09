import { router } from 'expo-router';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { sanitizeShopProduct } from '@/domain/shopInbox';
import { deleteInboxItem, fetchInboxImage, fetchShopInbox, isBackendMode, isSignedOut } from '@/services/backend/api';
import { isShopTryOnAvailable, startShopTryOn } from './tryOn';

/**
 * Eingang der Browser-Erweiterung: Teile, die im Shop per Rechtsklick
 * „An Kleiderschrank-Anprobe senden“ geschickt wurden, abholen und an die
 * Shop-Anprobe übergeben. Läuft beim Start und immer, wenn die App wieder in
 * den Vordergrund kommt (nur mit Backend; ohne Konto gibt es keinen Eingang).
 * Neue Teile öffnen danach direkt das Ergebnis, so wie „An Anprobe senden“ es verspricht.
 */

interface InboxState {
  /** Zuletzt abgeholte Anproben (IDs von startShopTryOn), für den Hinweis „Neu aus dem Shop“. */
  arrived: string[];
  busy: boolean;
}

export const useShopInbox = create<InboxState>(() => ({ arrived: [], busy: false }));

const MIN_INTERVAL_MS = 15_000;
let lastRun = 0;
let running = false;

export async function pullShopInbox(force = false, open = true): Promise<number> {
  // Ohne Claude/Bild-KI bleiben die Teile im Eingang, bis die Anprobe verfügbar ist.
  if (!isBackendMode() || isSignedOut() || running || !isShopTryOnAvailable()) return 0;
  if (!force && Date.now() - lastRun < MIN_INTERVAL_MS) return 0;
  running = true;
  lastRun = Date.now();
  useShopInbox.setState({ busy: true });
  let count = 0;
  try {
    const { items } = await fetchShopInbox();
    for (const item of items) {
      try {
        const imageUri = await fetchInboxImage(item);
        const id = await startShopTryOn({ imageUri, product: sanitizeShopProduct(item.product) });
        await deleteInboxItem(item.id);
        useShopInbox.setState((s) => ({ arrived: [id, ...s.arrived].slice(0, 20) }));
        count++;
      } catch {
        // Einzelnes Teil später erneut versuchen (bleibt im Eingang).
      }
    }
  } catch {
    // Kein Netz o. Ä.: beim nächsten Vordergrund erneut
  } finally {
    running = false;
    useShopInbox.setState({ busy: false });
  }
  if (open && count > 0) {
    const newest = useShopInbox.getState().arrived[0];
    if (count === 1 && newest) router.push({ pathname: '/shop/[id]', params: { id: newest } });
    else router.push('/shop');
  }
  return count;
}

export function clearShopArrivals(): void {
  useShopInbox.setState({ arrived: [] });
}

let watching = false;

/** Einmal beim App-Start aufrufen. */
export function watchShopInbox(): void {
  if (watching || !isBackendMode()) return;
  watching = true;
  void pullShopInbox(true);
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void pullShopInbox();
  });
}

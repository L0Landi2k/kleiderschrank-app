import { router } from 'expo-router';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { sanitizeShopProduct } from '@/domain/shopInbox';
import { deleteInboxItem, fetchInboxImage, fetchShopInbox, isBackendMode, isSignedOut } from '@/services/backend/api';
import { receiveMailItems } from '@/services/mail/import';
import { isShopTryOnAvailable, startShopTryOn } from './tryOn';

/**
 * Eingang der Browser-Erweiterung: Teile, die im Shop per Rechtsklick
 * „An Kleiderschrank-Anprobe senden“ geschickt wurden, abholen und an die
 * Shop-Anprobe übergeben. Läuft beim Start und immer, wenn die App wieder in
 * den Vordergrund kommt (nur mit Backend; ohne Konto gibt es keinen Eingang).
 * Neue Teile öffnen danach direkt das Ergebnis, so wie „An Anprobe senden“ es verspricht.
 *
 * Teile aus weitergeleiteten Bestellmails (Quelle `mail`) liegen im selben Eingang, gehen aber
 * nicht in die Anprobe, sondern zur Auswahl nach /mail-import (src/services/mail/import.ts).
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
  if (!isBackendMode() || isSignedOut() || running) return 0;
  if (!force && Date.now() - lastRun < MIN_INTERVAL_MS) return 0;
  running = true;
  lastRun = Date.now();
  useShopInbox.setState({ busy: true });
  let count = 0;
  try {
    const { items: all } = await fetchShopInbox();
    await receiveMailItems(all.filter((i) => i.source === 'mail')).catch(() => 0);
    // Ohne Claude/Bild-KI bleiben Shop-Teile im Eingang, bis die Anprobe verfügbar ist.
    const items = isShopTryOnAvailable() ? all.filter((i) => i.source !== 'mail') : [];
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

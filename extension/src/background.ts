import { clearToken, errorMessage, loadSettings } from './config';
import { extractProductPage, type PageExtract } from './extract';
import { toProduct } from './product';

/**
 * Hintergrund der Erweiterung: Kontextmenü „An Kleiderschrank-Anprobe senden“
 * auf Bildern (und auf der Seite für das Hauptbild). Ablauf:
 * 1. Produktseite auslesen (nur nach Klick, über activeTab)
 * 2. Bild laden: direkt (falls der Shop es erlaubt), sonst Bildausschnitt aus
 *    dem sichtbaren Tab, als letzte Möglichkeit lädt der Server die Adresse
 * 3. An den Eingang des Kontos senden; die App startet daraus die Anprobe
 */

const MENU_IMAGE = 'ks-send-image';
const MENU_PAGE = 'ks-send-page';
const MAX_BYTES = 7 * 1024 * 1024;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_IMAGE, title: 'An Kleiderschrank-Anprobe senden', contexts: ['image'] });
    chrome.contextMenus.create({ id: MENU_PAGE, title: 'Dieses Produkt an die Anprobe senden', contexts: ['page'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id || (info.menuItemId !== MENU_IMAGE && info.menuItemId !== MENU_PAGE)) return;
  void send(tab, info.menuItemId === MENU_IMAGE ? (info.srcUrl ?? null) : null, info.frameId ?? 0);
});

function notify(title: string, message: string): void {
  chrome.notifications.create({ type: 'basic', iconUrl: 'icon128.png', title, message, priority: 1 });
}

async function badge(text: string, color: string): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeText({ text });
  setTimeout(() => void chrome.action.setBadgeText({ text: '' }), 4000);
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Bild direkt laden. Klappt, wenn der Shop CORS erlaubt oder die Seite freigegeben wurde. */
async function fetchDirect(src: string): Promise<{ base64: string; mimeType: string } | null> {
  if (src.startsWith('data:')) {
    const m = src.match(/^data:(image\/[\w+.-]+);base64,(.*)$/);
    return m ? { mimeType: m[1], base64: m[2] } : null;
  }
  try {
    const res = await fetch(src, { credentials: 'omit' });
    if (!res.ok) return null;
    const mimeType = (res.headers.get('content-type') ?? '').split(';')[0];
    if (!mimeType.startsWith('image/')) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > MAX_BYTES) return null;
    return { base64: toBase64(bytes), mimeType };
  } catch {
    return null;
  }
}

/** Notfall: Bild aus dem sichtbaren Tab ausschneiden (wie ein Screenshot, nur das Teil). */
async function captureCrop(tab: chrome.tabs.Tab, image: NonNullable<PageExtract['image']>): Promise<{ base64: string; mimeType: string } | null> {
  if (!image.rect || tab.windowId == null) return null;
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const { x, y, width, height } = image.rect;
    const d = image.dpr;
    const sx = Math.max(0, Math.round(x * d));
    const sy = Math.max(0, Math.round(y * d));
    const sw = Math.min(bitmap.width - sx, Math.round(width * d));
    const sh = Math.min(bitmap.height - sy, Math.round(height * d));
    if (sw < 64 || sh < 64) return null;
    const canvas = new OffscreenCanvas(sw, sh);
    canvas.getContext('2d')!.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    return { base64: toBase64(new Uint8Array(await blob.arrayBuffer())), mimeType: 'image/jpeg' };
  } catch {
    return null;
  }
}

async function send(tab: chrome.tabs.Tab, clickedSrc: string | null, frameId: number): Promise<void> {
  const { apiUrl, token } = await loadSettings();
  if (!apiUrl || !token) {
    notify('Noch nicht gekoppelt', 'Klicke oben auf das Kleiderschrank-Symbol und gib den Code aus der App ein (Profil → Browser-Erweiterung).');
    await badge('!', '#B3261E');
    return;
  }
  await badge('…', '#6B5B4B');

  let page: PageExtract;
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id!, frameIds: [frameId] }, func: extractProductPage, args: [clickedSrc] });
    page = res.result as PageExtract;
  } catch {
    page = { url: tab.url ?? '', title: tab.title, fitText: tab.title ?? '', image: clickedSrc ? { src: clickedSrc, dpr: 1 } : undefined };
  }
  const src = page.image?.src ?? page.ogImage;
  if (!src) {
    notify('Kein Bild gefunden', 'Bitte mit Rechtsklick direkt auf das Produktbild klicken.');
    await badge('!', '#B3261E');
    return;
  }

  const image = (await fetchDirect(src)) ?? (page.image ? await captureCrop(tab, page.image) : null);
  const body = {
    ...(image ? { imageBase64: image.base64, mimeType: image.mimeType } : { imageUrl: src }),
    product: toProduct(page),
  };

  try {
    const res = await fetch(`${apiUrl}/v1/inbox`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (res.status === 401) {
      await clearToken();
      notify('Kopplung aufgehoben', 'Bitte in der App einen neuen Code erzeugen und hier eingeben.');
      await badge('!', '#B3261E');
      return;
    }
    if (!res.ok) throw new Error(await errorMessage(res));
    const name = body.product.name ?? 'Teil';
    await chrome.storage.local.set({ lastSent: { name, at: Date.now(), fit: body.product.fit ?? null } });
    notify('An die Anprobe gesendet', `${name} wartet in der Kleiderschrank-App auf dich.`);
    await badge('✓', '#2E7D32');
  } catch (e) {
    notify('Senden fehlgeschlagen', e instanceof Error ? e.message : 'Keine Verbindung zum Server.');
    await badge('!', '#B3261E');
  }
}

// Für Tests und Fehlersuche in der Service-Worker-Konsole: ksSend(tab, bildAdresse)
(globalThis as unknown as { ksSend: typeof send }).ksSend = send;

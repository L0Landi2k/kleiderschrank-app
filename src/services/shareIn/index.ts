import { requireOptionalNativeModule } from 'expo';
import * as FileSystem from 'expo-file-system/legacy';

import { extractUrl, isInsideDir } from '@/domain/sharedLink';
import { newId } from '@/domain/id';
import { t } from '@/i18n';

/**
 * „Teilen → Kleiderschrank“ (Android): Bilder und Links, die eine andere App mit uns teilt.
 * expo-sharing steckt erst in der APK ab Version 0.2.0. Ältere Apps und Expo Go bekommen den
 * Code per Update trotzdem; dort meldet `shareInAvailable()` false. Paket nie oben importieren.
 */

type SharingLib = typeof import('expo-sharing');

export type SharedInput = { kind: 'image'; uri: string } | { kind: 'link'; url: string; text?: string } | { kind: 'text'; text: string };

/** Höchstzahl Bilder aus einem Teilen-Vorgang. */
export const MAX_SHARED_IMAGES = 5;

let cached: SharingLib | null | undefined;
function lib(): SharingLib | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = requireOptionalNativeModule('ExpoSharing') ? (require('expo-sharing') as SharingLib) : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function shareInAvailable(): boolean {
  return lib() != null;
}

const shareDir = () => (FileSystem.cacheDirectory ?? '') + 'share-in/';

/** Stammt die Datei aus der Ablage für geteilte Bilder? Nur solche nimmt `/add?images=` an. */
export function isSharedImageUri(uri: string): boolean {
  return !!FileSystem.cacheDirectory && isInsideDir(uri, shareDir());
}

/** Ablage für geteilte Bilder, bis sie in den Schrank oder die Anprobe übernommen sind. */
async function keep(uri: string, mimeType: string | null | undefined): Promise<string> {
  const dir = shareDir();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const ext = /png/i.test(mimeType ?? '') ? 'png' : /webp/i.test(mimeType ?? '') ? 'webp' : 'jpg';
  const target = `${dir}${newId('in_')}.${ext}`;
  await FileSystem.copyAsync({ from: uri, to: target });
  return target;
}

/**
 * Liest, was geteilt wurde: Bilder (in den Cache kopiert, höchstens 5) und Links (aus dem Text).
 * Videos und sonstige Dateien fallen weg. Danach wird die Ablage von expo-sharing geleert.
 */
export async function readShared(): Promise<SharedInput[]> {
  const sharing = lib();
  if (!sharing) return [];
  const raw = sharing.getSharedPayloads();
  if (!raw.length) return [];
  // Aufgelöste Angaben enthalten Dateikopien (Bilder) und das Ziel von Kurzlinks; offline geht es mit den Rohdaten weiter.
  let resolved: Awaited<ReturnType<SharingLib['getResolvedSharedPayloadsAsync']>> = [];
  try {
    resolved = await sharing.getResolvedSharedPayloadsAsync();
  } catch {
    resolved = [];
  }
  const out: SharedInput[] = [];
  let images = 0;
  const items = resolved.length ? resolved : raw.map((p) => ({ ...p, contentUri: null, contentType: null, contentMimeType: null }));
  for (const p of items) {
    const mime = p.contentMimeType ?? p.mimeType ?? '';
    const isImage = p.contentType === 'image' || p.shareType === 'image' || mime.startsWith('image/');
    if (isImage) {
      const source = p.contentUri ?? p.value;
      if (!source || images >= MAX_SHARED_IMAGES) continue;
      try {
        out.push({ kind: 'image', uri: await keep(source, mime) });
        images++;
      } catch {
        // Datei nicht lesbar: überspringen
      }
      continue;
    }
    if (p.shareType === 'text' || p.shareType === 'url' || p.contentType === 'website') {
      const url = (p.contentType === 'website' && p.contentUri && extractUrl(p.contentUri)) || extractUrl(p.value);
      if (url && !out.some((o) => o.kind === 'link')) out.push({ kind: 'link', url, text: p.value || undefined });
      // Reiner Text ohne Link (z. B. kopierte Buchungsbestätigung): für „Reise teilen“.
      else if (!url && p.value?.trim() && !out.some((o) => o.kind === 'text')) out.push({ kind: 'text', text: p.value.slice(0, 20_000) });
    }
  }
  clearShared();
  return out;
}

/** Lädt ein Produktbild aus einem geteilten Link in den Cache (für Schrank und Anprobe). */
export async function downloadSharedImage(url: string): Promise<string> {
  const dir = shareDir();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const ext = /\.png($|\?)/i.test(url) ? 'png' : /\.webp($|\?)/i.test(url) ? 'webp' : 'jpg';
  const res = await FileSystem.downloadAsync(url, `${dir}${newId('in_')}.${ext}`);
  if (res.status < 200 || res.status >= 300) throw new Error(t('Das Bild konnte nicht geladen werden ({status}).', { status: res.status }));
  return res.uri;
}

/** Leert die Ablage von expo-sharing (erst nachdem die Bilder kopiert sind). */
export function clearShared(): void {
  try {
    lib()?.clearSharedPayloads();
  } catch {
    // nichts zu tun
  }
}

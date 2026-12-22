import { requireOptionalNativeModule } from 'expo';
import type { ComponentRef } from 'react';
import { NativeModules, TurboModuleRegistry, type View } from 'react-native';

/**
 * „Als Bild teilen“: eine Ansicht (Poster) als PNG aufnehmen und über das System-Teilen-Menü
 * weitergeben. Die nativen Module (expo-sharing, react-native-view-shot) stecken erst in der
 * APK ab Version 0.2.0. Ältere installierte Apps und Expo Go bekommen den Code per Update
 * trotzdem: dort meldet `shareImageAvailable()` false und die Bildschirme teilen weiter als Text.
 * Die Pakete deshalb nie oben importieren, sondern nur über `sharing()`/`viewShot()` laden.
 */

type SharingLib = typeof import('expo-sharing');
type ViewShotLib = typeof import('react-native-view-shot');

let sharingCached: SharingLib | null | undefined;
let viewShotCached: ViewShotLib | null | undefined;

function sharing(): SharingLib | null {
  if (sharingCached !== undefined) return sharingCached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    sharingCached = requireOptionalNativeModule('ExpoSharing') ? (require('expo-sharing') as SharingLib) : null;
  } catch {
    sharingCached = null;
  }
  return sharingCached;
}

function viewShot(): ViewShotLib | null {
  if (viewShotCached !== undefined) return viewShotCached;
  try {
    const native = TurboModuleRegistry.get('RNViewShot') ?? (NativeModules as Record<string, unknown>).RNViewShot;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    viewShotCached = native ? (require('react-native-view-shot') as ViewShotLib) : null;
  } catch {
    viewShotCached = null;
  }
  return viewShotCached;
}

/** Datei teilen (z. B. ein Anprobe-Bild) – braucht nur expo-sharing. */
export function shareFileAvailable(): boolean {
  return sharing() != null;
}

/** Ansicht als Bild teilen – braucht expo-sharing und view-shot. */
export function shareImageAvailable(): boolean {
  return sharing() != null && viewShot() != null;
}

/** Aktuellen Bildschirm als JPEG aufnehmen (Fehlermeldung); null, wenn das hier nicht geht. */
export async function captureCurrentScreen(): Promise<string | null> {
  try {
    return (await viewShot()?.captureScreen({ format: 'jpg', quality: 0.9, result: 'tmpfile' })) ?? null;
  } catch {
    return null;
  }
}

/** Abbruch im Teilen-Menü ist kein Fehler. */
function isCancel(e: unknown): boolean {
  return e instanceof Error && /cancel/i.test(e.message);
}

/** Teilt eine vorhandene Bilddatei. Liefert false, wenn Teilen hier nicht geht. */
export async function shareFile(uri: string, title: string): Promise<boolean> {
  const lib = sharing();
  if (!lib) return false;
  const mimeType = /\.png($|\?)/i.test(uri) ? 'image/png' : 'image/jpeg';
  try {
    await lib.shareAsync(uri, { mimeType, dialogTitle: title, UTI: mimeType === 'image/png' ? 'public.png' : 'public.jpeg' });
  } catch (e) {
    if (!isCancel(e)) throw e;
  }
  return true;
}

/**
 * Nimmt die Ansicht hinter `ref` als PNG (1080 px breit) auf und öffnet das Teilen-Menü.
 * `aspect` = Höhe/Breite der Ansicht, damit das Bild nicht verzerrt wird.
 */
export async function shareView(
  ref: { current: ComponentRef<typeof View> | null },
  options: { title: string; aspect: number },
): Promise<boolean> {
  const lib = sharing();
  const shot = lib ? viewShot() : null;
  if (!lib || !shot || !ref.current) return false;
  const width = 1080;
  const uri = await shot.captureRef(ref.current as never, {
    format: 'png',
    quality: 1,
    result: 'tmpfile',
    width,
    height: Math.round(width * options.aspect),
  });
  try {
    await lib.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: options.title });
  } catch (e) {
    if (!isCancel(e)) throw e;
  }
  return true;
}

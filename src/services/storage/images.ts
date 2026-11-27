import * as FileSystem from 'expo-file-system/legacy';

/**
 * Bildablage auf dem Gerät. Bilder liegen als Dateien im Dokumentenordner,
 * im Zustand steht nur die URI.
 */
const DIR = 'wardrobe/';

function root(): string {
  return (FileSystem.documentDirectory ?? '') + DIR;
}

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(root());
  if (!info.exists) await FileSystem.makeDirectoryAsync(root(), { intermediates: true });
}

function stripDataUri(data: string): string {
  const i = data.indexOf('base64,');
  return i >= 0 ? data.slice(i + 7) : data;
}

/** Speichert Base64 (oder Data-URI) und liefert eine dauerhaft nutzbare URI. */
export async function saveImage(name: string, base64OrDataUri: string): Promise<string> {
  await ensureDir();
  const uri = root() + name;
  await FileSystem.writeAsStringAsync(uri, stripDataUri(base64OrDataUri), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return uri;
}

/** Kopiert eine vorhandene Datei (z. B. Kamera-Cache) in die dauerhafte Ablage. */
export async function importImage(name: string, sourceUri: string): Promise<string> {
  if (sourceUri.startsWith('data:')) return saveImage(name, sourceUri);
  await ensureDir();
  const uri = root() + name;
  await FileSystem.copyAsync({ from: sourceUri, to: uri });
  return uri;
}

export async function readImageBase64(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return stripDataUri(uri);
  return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
}

export async function deleteImage(uri: string | undefined): Promise<void> {
  if (!uri || !uri.startsWith(root())) return;
  await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

/**
 * Nach App-Updates kann sich (v. a. unter iOS) der absolute Pfad des
 * Dokumentenordners ändern. Diese Funktion biegt gespeicherte URIs um.
 */
export function rebaseImageUri(uri: string | undefined): string | undefined {
  if (!uri) return uri;
  const i = uri.indexOf('/' + DIR);
  if (!uri.startsWith('file:') || i < 0) return uri;
  return root() + uri.slice(i + 1 + DIR.length);
}

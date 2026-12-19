import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';

import { remoteName } from '@/domain/backup';
import { t as tr } from '@/i18n';
import { BACKEND_URL, currentToken, reportSignedOut } from '@/services/backend/api';

import { TransferError } from './errors';

/**
 * Datei-Übertragung der Sicherung (iOS/Android): Bilder liegen als Dateien im Dokumentenordner und
 * gehen direkt von dort zum Server (ohne sie als Base64 in den Speicher zu laden).
 */

const DIR = 'wardrobe/';
const root = () => (FileSystem.documentDirectory ?? '') + DIR;

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(root());
  if (!info.exists) await FileSystem.makeDirectoryAsync(root(), { intermediates: true });
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const mimeOf = (name: string) => MIME[name.split('.').pop() ?? ''] ?? 'application/octet-stream';

/** Name in der Sicherung und Größe; null, wenn die Datei fehlt. */
export async function identify(uri: string): Promise<{ name: string; size: number } | null> {
  if (uri.startsWith('data:')) {
    const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, uri, { encoding: Crypto.CryptoEncoding.HEX });
    return { name: remoteName(uri, uri.length, hash), size: uri.length };
  }
  const info = await FileSystem.getInfoAsync(uri).catch(() => null);
  if (!info?.exists || info.isDirectory) return null;
  return { name: remoteName(uri, info.size), size: info.size };
}

async function token(): Promise<string> {
  const t = await currentToken();
  if (!t) throw new TransferError(401, tr('Nicht angemeldet.'));
  return t;
}

function check(status: number, body: string): void {
  if (status >= 200 && status < 300) return;
  if (status === 401) reportSignedOut();
  let type: string | undefined;
  let message = tr('Serverfehler ({status}).', { status });
  try {
    const parsed = JSON.parse(body) as { error?: { type?: string; message?: string } };
    type = parsed.error?.type;
    message = parsed.error?.message ?? message;
  } catch {
    // keine JSON-Antwort
  }
  throw new TransferError(status, message, type);
}

/** `route`: Zielweg auf dem Server (Sicherung oder geteilter Schrank im Haushalt). */
export async function upload(uri: string, name: string, route = '/v1/backup/files'): Promise<void> {
  let source = uri;
  if (uri.startsWith('data:')) {
    // Data-URIs (selten auf dem Gerät) erst als Datei ablegen.
    source = `${FileSystem.cacheDirectory ?? ''}backup-${name}`;
    await FileSystem.writeAsStringAsync(source, uri.slice(uri.indexOf('base64,') + 7), { encoding: FileSystem.EncodingType.Base64 });
  }
  let result: FileSystem.FileSystemUploadResult;
  try {
    result = await FileSystem.uploadAsync(`${BACKEND_URL}${route}/${encodeURIComponent(name)}`, source, {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { authorization: `Bearer ${await token()}`, 'content-type': mimeOf(name) },
    });
  } catch {
    throw new TransferError(0, tr('Keine Verbindung zum Server.'));
  } finally {
    if (source !== uri) void FileSystem.deleteAsync(source, { idempotent: true }).catch(() => undefined);
  }
  check(result.status, result.body);
}

/** Lokaler Ort einer wiederhergestellten Datei. */
export const localUriOf = (name: string) => root() + name;

/** Liegt die Datei schon vollständig hier (Wiederherstellen fortsetzen)? */
export async function hasLocal(name: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(localUriOf(name)).catch(() => null);
  if (!info?.exists) return false;
  // Namen vom Gerät enden auf „-<bytes>.<endung>“ (Web-Namen tragen einen Hash): halbe Downloads erkennen.
  if (/^d\d+-[0-9a-f]{8,}\.\w+$/.test(name)) return info.size > 0;
  const expected = Number(/-(\d+)\.\w+$/.exec(name)?.[1] ?? NaN);
  return Number.isNaN(expected) || info.size === expected;
}

export async function download(name: string): Promise<void> {
  await ensureDir();
  const target = localUriOf(name);
  const tmp = `${target}.part`;
  let result: FileSystem.FileSystemDownloadResult;
  try {
    result = await FileSystem.downloadAsync(`${BACKEND_URL}/v1/backup/files/${encodeURIComponent(name)}`, tmp, {
      headers: { authorization: `Bearer ${await token()}` },
    });
  } catch {
    throw new TransferError(0, tr('Keine Verbindung zum Server.'));
  }
  if (result.status < 200 || result.status >= 300) {
    void FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => undefined);
    check(result.status, '');
  }
  await FileSystem.moveAsync({ from: tmp, to: target });
}

/** Lokale URIs der wiederhergestellten Dateien (auf dem Gerät reine Pfade); fehlende bleiben weg. */
export async function localUris(names: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const name of names) if (await hasLocal(name)) out.set(name, localUriOf(name));
  return out;
}

/** Zwischenablage aufräumen (auf dem Gerät liegen die Dateien schon am Ziel). */
export async function finishDownloads(_names: string[]): Promise<void> {}

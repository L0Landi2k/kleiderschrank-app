import { remoteName } from '@/domain/backup';
import { t as tr } from '@/i18n';
import { BACKEND_URL, currentToken, reportSignedOut } from '@/services/backend/api';
import { kvStorage } from '@/services/storage/kv';

import { TransferError } from './errors';

/**
 * Datei-Übertragung der Sicherung (Web): Bilder liegen als Data-URIs im Zustand. Name = Länge + SHA-256.
 * Heruntergeladene Bilder liegen bis zum Abschluss in IndexedDB, damit ein Abbruch fortgesetzt werden kann.
 */

/** Hash je Data-URI (Rechnen dauert bei großen Schränken spürbar). */
const names = new Map<string, string>();

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function identify(uri: string): Promise<{ name: string; size: number } | null> {
  if (!uri.startsWith('data:')) return null;
  let name = names.get(uri);
  if (!name) {
    name = remoteName(uri, uri.length, await sha256(uri));
    names.set(uri, name);
  }
  return { name, size: uri.length };
}

async function token(): Promise<string> {
  const t = await currentToken();
  if (!t) throw new TransferError(401, tr('Nicht angemeldet.'));
  return t;
}

async function check(res: Response): Promise<void> {
  if (res.ok) return;
  if (res.status === 401) reportSignedOut();
  let type: string | undefined;
  let message = tr('Serverfehler ({status}).', { status: res.status });
  try {
    const parsed = (await res.json()) as { error?: { type?: string; message?: string } };
    type = parsed.error?.type;
    message = parsed.error?.message ?? message;
  } catch {
    // keine JSON-Antwort
  }
  throw new TransferError(res.status, message, type);
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new TransferError(0, tr('Keine Verbindung zum Server.'));
  }
}

/** `route`: Zielweg auf dem Server (Sicherung oder geteilter Schrank im Haushalt). */
export async function upload(uri: string, name: string, route = '/v1/backup/files'): Promise<void> {
  const blob = await (await fetch(uri)).blob();
  const res = await send(`${BACKEND_URL}${route}/${encodeURIComponent(name)}`, {
    method: 'PUT',
    body: blob,
    headers: { authorization: `Bearer ${await token()}`, 'content-type': blob.type || 'application/octet-stream' },
  });
  await check(res);
}

const KEY = (name: string) => `backup-file:${name}`;

export async function hasLocal(name: string): Promise<boolean> {
  return !!(await kvStorage.getItem(KEY(name)));
}

function toDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function download(name: string): Promise<void> {
  const res = await send(`${BACKEND_URL}/v1/backup/files/${encodeURIComponent(name)}`, { headers: { authorization: `Bearer ${await token()}` } });
  await check(res);
  const dataUri = await toDataUri(await res.blob());
  await kvStorage.setItem(KEY(name), dataUri);
  names.set(dataUri, name);
}

export async function localUris(list: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const name of list) {
    const value = (await kvStorage.getItem(KEY(name))) as string | null;
    if (value) out.set(name, value);
  }
  return out;
}

export async function finishDownloads(list: string[]): Promise<void> {
  for (const name of list) await kvStorage.removeItem(KEY(name));
}

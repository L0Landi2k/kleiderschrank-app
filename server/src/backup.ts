import type { User } from './auth';
import { CORS, HttpError, json, type Env } from './http';

/**
 * Cloud-Sicherung: der Schrank als JSON (`state`) und die Bilder als Dateien.
 * Alles liegt in R2 unter <konto-id>/… und wird beim Löschen des Kontos entfernt.
 */

const MAX_STATE_BYTES = 5 * 1024 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_NAME = /^[\w.-]{1,128}$/;

function keyFor(user: User, name: string): string {
  if (name !== 'state' && !FILE_NAME.test(name)) throw new HttpError(400, 'invalid_request_error', 'Ungültiger Dateiname.');
  return name === 'state' ? `${user.id}/state.json` : `${user.id}/files/${name}`;
}

/** PUT /v1/backup/state bzw. /v1/backup/files/<name> */
export async function putBackup(request: Request, env: Env, user: User, name: string): Promise<Response> {
  const max = name === 'state' ? MAX_STATE_BYTES : MAX_FILE_BYTES;
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > max) throw new HttpError(413, 'request_too_large', 'Datei zu groß.');
  const data = await request.arrayBuffer();
  if (data.byteLength > max) throw new HttpError(413, 'request_too_large', 'Datei zu groß.');
  await env.BACKUP.put(keyFor(user, name), data, {
    httpMetadata: { contentType: request.headers.get('content-type') ?? 'application/octet-stream' },
  });
  return json(200, { ok: true, bytes: data.byteLength });
}

/** GET /v1/backup/state bzw. /v1/backup/files/<name> */
export async function getBackup(env: Env, user: User, name: string): Promise<Response> {
  const object = await env.BACKUP.get(keyFor(user, name));
  if (!object) throw new HttpError(404, 'not_found_error', 'Keine Sicherung vorhanden.');
  return new Response(object.body, {
    headers: { 'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream', ...CORS },
  });
}

/** GET /v1/backup/files – vorhandene Dateien (damit die App nur Neues hochlädt). */
export async function listBackupFiles(env: Env, user: User): Promise<Response> {
  const names: string[] = [];
  let cursor: string | undefined;
  const prefix = `${user.id}/files/`;
  do {
    const list = await env.BACKUP.list({ prefix, cursor });
    names.push(...list.objects.map((o) => o.key.slice(prefix.length)));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return json(200, { files: names });
}

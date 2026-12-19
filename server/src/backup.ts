import { backupQuotaBytes, BACKUP_FILE_NAME } from '../../src/domain/backup';
import { PLANS } from '../../src/domain/plans';

import { codeAttemptBrake, type User } from './auth';
import { CORS, HttpError, json, readJson, sha256, type Env } from './http';
import { requireFeature } from './quota';

/**
 * Cloud-Sicherung: der Schrank als JSON (`state`) und die Bilder als Dateien.
 * Alles liegt in R2 unter <konto-id>/… und wird beim Löschen des Kontos entfernt.
 *
 * - Stand: PUT mit `If-Match` (ETag des zuletzt gesehenen Stands) – sonst 409, damit zwei Geräte
 *   sich nicht unbemerkt überschreiben. Ein leerer Schrank überschreibt keinen vollen (außer `x-ks-force: 1`).
 *   Der vorige Stand bleibt als `state.prev.json` liegen.
 * - Meta (Anzahl Teile usw.) kommt als Header `x-ks-backup-meta` und liegt als R2-Metadaten am Stand.
 * - Dateien: Größe je Datei in D1 (`backup_files`) für das Speicherlimit je Abo-Stufe.
 */

const MAX_STATE_BYTES = 5 * 1024 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_META_CHARS = 500;

const stateKey = (user: User) => `${user.id}/state.json`;
const prevKey = (user: User) => `${user.id}/state.prev.json`;
const filesPrefix = (user: User) => `${user.id}/files/`;

function fileKey(user: User, name: string): string {
  if (!BACKUP_FILE_NAME.test(name) || name === '.' || name === '..') throw new HttpError(400, 'invalid_request_error', 'Ungültiger Dateiname.');
  return filesPrefix(user) + name;
}

function readMeta(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  if (raw.length > MAX_META_CHARS) throw new HttpError(400, 'invalid_request_error', 'Angaben zur Sicherung zu lang.');
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    throw new HttpError(400, 'invalid_request_error', 'Angaben zur Sicherung ungültig.');
  }
}

function metaFrom(object: R2Object | null): Record<string, unknown> | null {
  const raw = object?.customMetadata?.meta;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function bytesUsed(env: Env, user: User): Promise<number> {
  const row = await env.DB.prepare('SELECT COALESCE(SUM(bytes), 0) AS used FROM backup_files WHERE user_id = ?').bind(user.id).first<{ used: number }>();
  return row?.used ?? 0;
}

const bytesLimit = (user: User) => backupQuotaBytes(PLANS[user.plan].limits.maxItems);

/** GET /v1/backup – gibt es eine Sicherung, und wie voll ist der Speicher? */
export async function backupInfo(env: Env, user: User): Promise<Response> {
  const head = await env.BACKUP.head(stateKey(user));
  return json(200, {
    exists: !!head,
    etag: head?.etag ?? null,
    meta: metaFrom(head),
    bytesUsed: await bytesUsed(env, user),
    bytesLimit: bytesLimit(user),
  });
}

async function readBody(request: Request, max: number): Promise<ArrayBuffer> {
  const length = Number(request.headers.get('content-length') ?? '0');
  if (length > max) throw new HttpError(413, 'request_too_large', 'Datei zu groß.');
  const data = await request.arrayBuffer();
  if (data.byteLength > max) throw new HttpError(413, 'request_too_large', 'Datei zu groß.');
  return data;
}

/** PUT /v1/backup/state */
export async function putBackupState(request: Request, env: Env, user: User): Promise<Response> {
  // Sichern gehört zum Abo; Wiederherstellen und Löschen bleiben immer möglich.
  requireFeature(user, 'backup');
  const meta = readMeta(request.headers.get('x-ks-backup-meta'));
  const ifMatch = request.headers.get('if-match')?.replace(/^W\//, '').replace(/"/g, '').trim() || null;
  const force = request.headers.get('x-ks-force') === '1';
  const data = await readBody(request, MAX_STATE_BYTES);

  const current = await env.BACKUP.get(stateKey(user));
  if (current) {
    const stored = metaFrom(current);
    // Ein leerer Schrank (z. B. frisch installiert) überschreibt nie unbemerkt eine volle Sicherung.
    if (!force && meta && Number(meta.garments) === 0 && Number(stored?.garments ?? 0) > 0) {
      await current.body.cancel();
      throw new HttpError(409, 'backup_conflict', 'In der Sicherung liegt ein voller Schrank.', { reason: 'empty' });
    }
    if (ifMatch && ifMatch !== current.etag) {
      await current.body.cancel();
      throw new HttpError(409, 'backup_conflict', 'Die Sicherung wurde inzwischen von einem anderen Gerät geändert.', { reason: 'etag' });
    }
    // Vorigen Stand aufheben (eine Generation), falls doch etwas schiefgeht.
    await env.BACKUP.put(prevKey(user), await current.arrayBuffer(), { httpMetadata: current.httpMetadata, customMetadata: current.customMetadata });
  } else if (ifMatch) {
    throw new HttpError(409, 'backup_conflict', 'Die Sicherung gibt es nicht mehr.', { reason: 'gone' });
  }

  const written = await env.BACKUP.put(stateKey(user), data, {
    httpMetadata: { contentType: request.headers.get('content-type') ?? 'application/json' },
    customMetadata: meta ? { meta: JSON.stringify(meta) } : undefined,
    // Schutz gegen gleichzeitiges Schreiben zwischen Prüfung und Ablage.
    ...(current ? { onlyIf: { etagMatches: current.etag } } : {}),
  });
  if (!written) throw new HttpError(409, 'backup_conflict', 'Die Sicherung wurde gerade von einem anderen Gerät geändert.', { reason: 'etag' });
  return json(200, { ok: true, bytes: data.byteLength, etag: written.etag });
}

/** PUT /v1/backup/files/<name> */
export async function putBackupFile(request: Request, env: Env, user: User, name: string): Promise<Response> {
  // Sichern gehört zum Abo; Wiederherstellen und Löschen bleiben immer möglich.
  requireFeature(user, 'backup');
  const key = fileKey(user, name);
  const data = await readBody(request, MAX_FILE_BYTES);
  const existing = await env.DB.prepare('SELECT bytes FROM backup_files WHERE user_id = ? AND name = ?').bind(user.id, name).first<{ bytes: number }>();
  const used = (await bytesUsed(env, user)) - (existing?.bytes ?? 0);
  const limit = bytesLimit(user);
  if (used + data.byteLength > limit) {
    throw new HttpError(413, 'backup_full', 'Der Speicher deiner Sicherung ist voll.', { bytesUsed: used, bytesLimit: limit });
  }
  await env.BACKUP.put(key, data, {
    httpMetadata: { contentType: request.headers.get('content-type') ?? 'application/octet-stream' },
  });
  await env.DB.prepare(
    `INSERT INTO backup_files (user_id, name, bytes) VALUES (?, ?, ?)
     ON CONFLICT (user_id, name) DO UPDATE SET bytes = excluded.bytes`,
  )
    .bind(user.id, name, data.byteLength)
    .run();
  return json(200, { ok: true, bytes: data.byteLength });
}

/** GET /v1/backup/state bzw. /v1/backup/files/<name> */
export async function getBackup(env: Env, user: User, name: string): Promise<Response> {
  const object = await env.BACKUP.get(name === 'state' ? stateKey(user) : fileKey(user, name));
  if (!object) throw new HttpError(404, 'not_found_error', 'Keine Sicherung vorhanden.');
  return new Response(object.body, {
    headers: { 'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream', etag: object.httpEtag, ...CORS },
  });
}

/** DELETE /v1/backup/files/<name> – Datei, die kein Teil mehr braucht. */
export async function deleteBackupFile(env: Env, user: User, name: string): Promise<Response> {
  await env.BACKUP.delete(fileKey(user, name));
  await env.DB.prepare('DELETE FROM backup_files WHERE user_id = ? AND name = ?').bind(user.id, name).run();
  return json(200, { deleted: true });
}

async function deletePrefix(env: Env, prefix: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const list = await env.BACKUP.list({ prefix, cursor });
    if (list.objects.length) await env.BACKUP.delete(list.objects.map((o) => o.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
}

/** DELETE /v1/backup – ganze Sicherung löschen (Konto und Shop-Eingang bleiben). */
export async function deleteBackup(env: Env, user: User): Promise<Response> {
  await deletePrefix(env, filesPrefix(user));
  await env.BACKUP.delete([stateKey(user), prevKey(user)]);
  await env.DB.prepare('DELETE FROM backup_files WHERE user_id = ?').bind(user.id).run();
  return json(200, { deleted: true });
}

/** GET /v1/backup/files – vorhandene Dateien (damit die App nur Neues hochlädt). */
export async function listBackupFiles(env: Env, user: User): Promise<Response> {
  const names: string[] = [];
  let cursor: string | undefined;
  const prefix = filesPrefix(user);
  do {
    const list = await env.BACKUP.list({ prefix, cursor });
    names.push(...list.objects.map((o) => o.key.slice(prefix.length)));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return json(200, { files: names });
}

/**
 * POST /v1/backup/peek {code} – Vorschau mit dem Wiederherstellungscode, ohne das Konto zu übernehmen.
 * So sieht das neue Handy erst, was es bekommt; das alte bleibt angemeldet, bis wirklich wiederhergestellt wird.
 */
export async function peekBackup(request: Request, env: Env): Promise<Response> {
  await codeAttemptBrake(request, env);
  const { body } = await readJson<{ code?: string }>(request, 1000);
  const code = (body.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 16) throw new HttpError(400, 'invalid_request_error', 'Der Code hat 16 Zeichen.');
  const row = await env.DB.prepare('SELECT id FROM users WHERE recovery_hash = ?').bind(await sha256(code)).first<{ id: string }>();
  if (!row) throw new HttpError(404, 'not_found_error', 'Dieser Code ist unbekannt.');
  const head = await env.BACKUP.head(`${row.id}/state.json`);
  // Nur, was die Vorschau zeigt: eigene Teile, Outfits, Datum (keine Geräte-Kennung, keine Dateizahlen).
  const meta = metaFrom(head);
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return json(200, {
    exists: !!head,
    meta: meta ? { garments: num(meta.own ?? meta.garments), outfits: num(meta.outfits), savedAt: num(meta.savedAt) } : null,
  });
}

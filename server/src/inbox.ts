import type { User } from './auth';
import { CORS, HttpError, json, randomToken, readJson, sha256, type Env } from './http';

/**
 * Browser-Erweiterung „An Anprobe senden“.
 *
 * Kopplung: Die App zeigt einen 8-stelligen Code (10 Minuten gültig), die
 * Erweiterung tauscht ihn gegen ein eigenes Token (`kx_…`). Dieses Token darf
 * nur in den Eingang schreiben, nichts lesen und keine KI aufrufen.
 *
 * Eingang: Die Erweiterung schickt Bild + Produktangaben; die App holt neue
 * Einträge ab, startet die Anprobe und löscht den Eintrag danach.
 */

const PAIR_TTL_MS = 10 * 60 * 1000;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PENDING = 30;
const MAX_TOKENS = 5;
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** POST /v1/extension/pair-code – neuer Kopplungscode für die angemeldete App. */
export async function createPairCode(env: Env, user: User): Promise<Response> {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const code = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
  const expiresAt = Date.now() + PAIR_TTL_MS;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ext_pair_codes WHERE user_id = ? OR expires_at < ?').bind(user.id, Date.now()),
    env.DB.prepare('INSERT INTO ext_pair_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(code), user.id, expiresAt),
  ]);
  return json(201, { code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt });
}

/** POST /v1/extension/pair {code} – Erweiterung koppeln, liefert ihr Token. */
export async function pairExtension(request: Request, env: Env): Promise<Response> {
  const { body } = await readJson<{ code?: string }>(request, 1000);
  const code = normalizeCode(body.code ?? '');
  if (code.length !== 8) throw new HttpError(400, 'invalid_request_error', 'Der Code hat 8 Zeichen.');
  const hash = await sha256(code);
  const row = await env.DB.prepare('SELECT user_id, expires_at FROM ext_pair_codes WHERE code_hash = ?').bind(hash).first<{ user_id: string; expires_at: number }>();
  if (!row || row.expires_at < Date.now()) throw new HttpError(404, 'not_found_error', 'Code unbekannt oder abgelaufen. Bitte in der App einen neuen Code erzeugen.');
  const token = randomToken('kx_');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ext_pair_codes WHERE code_hash = ?').bind(hash),
    env.DB.prepare('INSERT INTO ext_tokens (token_hash, user_id, created_at) VALUES (?, ?, ?)').bind(await sha256(token), row.user_id, now),
    // Höchstens MAX_TOKENS gekoppelte Browser; die ältesten fallen heraus.
    env.DB.prepare(
      'DELETE FROM ext_tokens WHERE user_id = ? AND token_hash NOT IN (SELECT token_hash FROM ext_tokens WHERE user_id = ? ORDER BY created_at DESC LIMIT ?)',
    ).bind(row.user_id, row.user_id, MAX_TOKENS),
  ]);
  return json(201, { token });
}

/** GET /v1/extension – Anzahl gekoppelter Browser. DELETE – alle entkoppeln. */
export async function extensionStatus(env: Env, user: User): Promise<Response> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(last_used_at) AS last FROM ext_tokens WHERE user_id = ?').bind(user.id).first<{ n: number; last: number | null }>();
  return json(200, { paired: row?.n ?? 0, lastUsedAt: row?.last ?? null });
}

export async function unpairExtensions(env: Env, user: User): Promise<Response> {
  await env.DB.prepare('DELETE FROM ext_tokens WHERE user_id = ?').bind(user.id).run();
  return json(200, { paired: 0 });
}

async function authenticateExtension(request: Request, env: Env): Promise<string> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token.startsWith('kx_')) throw new HttpError(401, 'authentication_error', 'Erweiterung nicht gekoppelt.');
  const hash = await sha256(token);
  const row = await env.DB.prepare('SELECT user_id FROM ext_tokens WHERE token_hash = ?').bind(hash).first<{ user_id: string }>();
  if (!row) throw new HttpError(401, 'authentication_error', 'Kopplung aufgehoben. Bitte in der App neu koppeln.');
  await env.DB.prepare('UPDATE ext_tokens SET last_used_at = ? WHERE token_hash = ?').bind(Date.now(), hash).run();
  return row.user_id;
}

interface InboxBody {
  /** Bild als Base64 (bevorzugt: die Erweiterung lädt es mit den Rechten der Seite). */
  imageBase64?: string;
  mimeType?: string;
  /** Sonst lädt der Server das Bild selbst (nur https). */
  imageUrl?: string;
  /** Produktangaben (ShopProductInfo), wird unverändert an die App weitergegeben. */
  product?: Record<string, unknown>;
}

function decodeBase64(data: string): Uint8Array {
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Nur für Tests (ALLOW_INSECURE_FETCH = "1"): lokale Testserver über http erlauben. */
const isLocalTestHost = (url: URL, env: Env) =>
  env.ALLOW_INSECURE_FETCH === '1' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost') && (url.protocol === 'http:' || url.protocol === 'https:');

/**
 * Darf der Server diese Adresse laden? Nur https auf dem Standard-Port, keine IP-Adressen,
 * kein localhost und keine internen Namen (die Adresse kommt aus fremdem Inhalt).
 */
export function isFetchableUrl(url: URL, env: Env): boolean {
  if (isLocalTestHost(url, env)) return true;
  if (url.protocol !== 'https:' || (url.port && url.port !== '443')) return false;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.startsWith('[') || /^[\d.]+$/.test(host) || /^0x/i.test(host)) return false;
  if (/(^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(host)) return false;
  return true;
}

/** Zeitlimit je Abruf (inklusive Lesen des Inhalts). */
const FETCH_TIMEOUT_MS = 8000;

/**
 * Inhalt lesen, aber höchstens `max` Bytes: Ohne content-length (chunked) wird sonst alles in den Speicher geladen.
 * Darüber wird der Abruf abgebrochen.
 */
export async function readLimited(res: Response, max: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new HttpError(413, 'request_too_large', 'Bild zu groß.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/** Bild laden (höchstens drei Weiterleitungen, jede geprüft; je Abruf höchstens 8 s). */
export async function fetchImage(env: Env, url: string): Promise<{ bytes: Uint8Array; mimeType: string }> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new HttpError(400, 'invalid_request_error', 'Ungültige Bildadresse.');
  }
  for (let hop = 0; ; hop++) {
    if (!isFetchableUrl(parsed, env)) throw new HttpError(400, 'invalid_request_error', 'Nur https-Bilder.');
    let res: Response;
    try {
      res = await fetch(parsed.toString(), {
        headers: { accept: 'image/avif,image/webp,image/jpeg,image/png,*/*;q=0.5' },
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch {
      throw new HttpError(422, 'image_fetch_error', 'Das Bild konnte nicht geladen werden.');
    }
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location && hop < 3) {
      parsed = new URL(location, parsed);
      continue;
    }
    if (!res.ok) throw new HttpError(422, 'image_fetch_error', 'Das Bild konnte nicht geladen werden.');
    const mimeType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPES.includes(mimeType)) throw new HttpError(422, 'image_fetch_error', 'Die Adresse liefert kein Bild.');
    const length = Number(res.headers.get('content-length') ?? 0);
    if (length > MAX_IMAGE_BYTES) throw new HttpError(413, 'request_too_large', 'Bild zu groß.');
    let buf: Uint8Array;
    try {
      buf = await readLimited(res, MAX_IMAGE_BYTES);
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(422, 'image_fetch_error', 'Das Bild konnte nicht geladen werden.');
    }
    return { bytes: buf, mimeType };
  }
}

/** POST /v1/inbox – von der Erweiterung: Teil an die Anprobe senden. */
export async function postInbox(request: Request, env: Env): Promise<Response> {
  const userId = await authenticateExtension(request, env);
  const { body } = await readJson<InboxBody>(request, Math.ceil(MAX_IMAGE_BYTES * 1.4) + 64 * 1024);
  let image: { bytes: Uint8Array; mimeType: string };
  if (body.imageBase64) {
    const mimeType = body.mimeType ?? 'image/jpeg';
    if (!IMAGE_TYPES.includes(mimeType)) throw new HttpError(400, 'invalid_request_error', 'Bildformat nicht unterstützt.');
    image = { bytes: decodeBase64(body.imageBase64), mimeType };
  } else if (body.imageUrl) {
    image = await fetchImage(env, body.imageUrl);
  } else {
    throw new HttpError(400, 'invalid_request_error', 'Kein Bild.');
  }
  if (image.bytes.byteLength > MAX_IMAGE_BYTES) throw new HttpError(413, 'request_too_large', 'Bild zu groß.');
  const product = JSON.stringify(body.product ?? {});
  if (product.length > 32 * 1024) throw new HttpError(413, 'request_too_large', 'Produktangaben zu lang.');

  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM shop_inbox WHERE user_id = ? AND source = 'ext'").bind(userId).first<{ n: number }>();
  if ((pending?.n ?? 0) >= MAX_PENDING) {
    throw new HttpError(429, 'inbox_full', `Es warten schon ${MAX_PENDING} Teile. Bitte zuerst in der App anprobieren.`);
  }
  const id = randomToken('i_', 9);
  await env.BACKUP.put(`${userId}/inbox/${id}`, image.bytes, { httpMetadata: { contentType: image.mimeType } });
  await env.DB.prepare('INSERT INTO shop_inbox (id, user_id, created_at, product, mime_type) VALUES (?, ?, ?, ?, ?)')
    .bind(id, userId, Date.now(), product, image.mimeType)
    .run();
  return json(201, { id });
}

/** GET /v1/inbox – von der App: wartende Teile (älteste zuerst). */
export async function listInbox(env: Env, user: User): Promise<Response> {
  const { results } = await env.DB.prepare('SELECT id, created_at, product, mime_type, source, batch FROM shop_inbox WHERE user_id = ? ORDER BY created_at')
    .bind(user.id)
    .all<{ id: string; created_at: number; product: string; mime_type: string; source: string; batch: string | null }>();
  return json(200, {
    items: results.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      mimeType: r.mime_type,
      product: JSON.parse(r.product),
      source: r.source,
      ...(r.batch ? { batch: r.batch } : {}),
    })),
  });
}

/** GET /v1/inbox/<id>/image */
export async function getInboxImage(env: Env, user: User, id: string): Promise<Response> {
  const object = await env.BACKUP.get(`${user.id}/inbox/${id}`);
  if (!object) throw new HttpError(404, 'not_found_error', 'Bild nicht gefunden.');
  return new Response(object.body, { headers: { 'content-type': object.httpMetadata?.contentType ?? 'image/jpeg', ...CORS } });
}

/** DELETE /v1/inbox/<id> – abgeholt. */
export async function deleteInboxItem(env: Env, user: User, id: string): Promise<Response> {
  await env.DB.prepare('DELETE FROM shop_inbox WHERE user_id = ? AND id = ?').bind(user.id, id).run();
  await env.BACKUP.delete(`${user.id}/inbox/${id}`);
  return json(200, { deleted: true });
}

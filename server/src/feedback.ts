import {
  FEEDBACK_KEEP_DAYS,
  FEEDBACK_MAX_IMAGE_BYTES,
  FEEDBACK_MAX_IMAGES,
  FEEDBACK_MAX_TEXT,
  FEEDBACK_MIN_TEXT,
  FEEDBACK_PER_DAY,
  isFeedbackKind,
  sanitizeFeedbackContext,
} from '../../src/domain/feedback';

import type { User } from './auth';
import { HttpError, json, randomToken, readJson, requireAdmin, type Env } from './http';
import { increment } from './quota';

/**
 * Fehlermeldungen und Ideen aus der App (Profil → „Fehler melden“, im Pilottest zusätzlich der Knopf am Rand).
 * Text und technische Angaben in D1, Bildschirmfotos in R2 unter dem Konto (Kontolöschung nimmt beides mit).
 * Der Workflow „Feedback“ holt sie über /v1/admin/feedback ab. Kein KI-Aufruf, für alle Stufen offen.
 */

const DAY = 86_400_000;
const MAX_BODY = Math.ceil(FEEDBACK_MAX_IMAGES * FEEDBACK_MAX_IMAGE_BYTES * 1.4) + 20_000;

const imageKey = (userId: string, id: string, n: number) => `${userId}/feedback/${id}/${n}`;

function decodeImage(raw: unknown): { bytes: Uint8Array; type: string } {
  const fail = () => new HttpError(400, 'invalid_request_error', 'Das Bild konnte nicht gelesen werden.');
  if (typeof raw !== 'string') throw fail();
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  } catch {
    throw fail();
  }
  if (bytes.length > FEEDBACK_MAX_IMAGE_BYTES) throw new HttpError(413, 'request_too_large', 'Das Bild ist zu groß.');
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { bytes, type: 'image/jpeg' };
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { bytes, type: 'image/png' };
  throw fail();
}

/** POST /v1/feedback {kind, text, context?, images?: base64[]} */
export async function postFeedback(request: Request, env: Env, user: User): Promise<Response> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) throw new HttpError(413, 'request_too_large', 'Die Meldung ist zu groß.');
  const { body } = await readJson<{ kind?: unknown; text?: unknown; context?: unknown; images?: unknown }>(request, MAX_BODY);
  const text = typeof body.text === 'string' ? body.text.trim().slice(0, FEEDBACK_MAX_TEXT) : '';
  if (!isFeedbackKind(body.kind) || text.length < FEEDBACK_MIN_TEXT) throw new HttpError(400, 'invalid_request_error', 'Bitte beschreibe kurz, was passiert ist.');
  const images = (Array.isArray(body.images) ? body.images.slice(0, FEEDBACK_MAX_IMAGES) : []).map(decodeImage);
  const now = Date.now();
  if (!(await increment(env, user.id, 'feedback', new Date(now).toISOString().slice(0, 10), FEEDBACK_PER_DAY))) {
    throw new HttpError(429, 'rate_limit_error', 'Heute sind schon sehr viele Meldungen von dir angekommen. Morgen geht es weiter.');
  }
  const id = randomToken('f_', 9);
  await Promise.all(images.map((img, i) => env.BACKUP.put(imageKey(user.id, id, i + 1), img.bytes, { httpMetadata: { contentType: img.type } })));
  await env.DB.prepare('INSERT INTO feedback (id, user_id, created_at, kind, text, context, images) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, now, body.kind, text, JSON.stringify({ ...sanitizeFeedbackContext(body.context), plan: user.plan }), images.length)
    .run();
  return json(201, { ok: true, id });
}

interface Row {
  id: string;
  user_id: string;
  created_at: number;
  kind: string;
  text: string;
  context: string;
  images: number;
}

/** GET /v1/admin/feedback – alle gespeicherten Meldungen, neueste zuerst. */
export async function adminFeedback(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const { results } = await env.DB.prepare('SELECT id, user_id, created_at, kind, text, context, images FROM feedback ORDER BY created_at DESC LIMIT 1000').all<Row>();
  return json(200, {
    // Konto gekürzt: reicht, um Meldungen derselben Person zu erkennen.
    items: results.map((r) => ({ id: r.id, tester: r.user_id.slice(0, 8), at: new Date(r.created_at).toISOString(), kind: r.kind, text: r.text, context: JSON.parse(r.context) as unknown, images: r.images })),
  });
}

/** GET /v1/admin/feedback/<id>/<n> – Bildschirmfoto. */
export async function adminFeedbackImage(request: Request, env: Env, id: string, n: number): Promise<Response> {
  requireAdmin(request, env);
  const row = await env.DB.prepare('SELECT user_id FROM feedback WHERE id = ?').bind(id).first<{ user_id: string }>();
  const object = row ? await env.BACKUP.get(imageKey(row.user_id, id, n)) : null;
  if (!object) throw new HttpError(404, 'not_found_error', 'Kein Bild.');
  return new Response(object.body, { headers: { 'content-type': object.httpMetadata?.contentType ?? 'image/jpeg' } });
}

/** Zeitjob: alte Meldungen samt Bildern löschen. */
export async function cleanupFeedback(env: Env, now = Date.now()): Promise<void> {
  const { results } = await env.DB.prepare('SELECT id, user_id, images FROM feedback WHERE created_at < ? LIMIT 50')
    .bind(now - FEEDBACK_KEEP_DAYS * DAY)
    .all<Row>();
  for (const r of results) {
    if (r.images) await env.BACKUP.delete(Array.from({ length: r.images }, (_, i) => imageKey(r.user_id, r.id, i + 1)));
    await env.DB.prepare('DELETE FROM feedback WHERE id = ?').bind(r.id).run();
  }
}

import { MAX_PENDING_TRIPS, sanitizeTripDraft, type TripDraft } from '../../src/domain/tripShare';

import type { User } from './auth';
import { HttpError, json, randomToken, type Env } from './http';

/**
 * Reise-Entwürfe aus weitergeleiteten Buchungsmails (siehe mail.ts). Gespeichert werden nur Ort(e) und
 * Daten, bis die App sie abholt; älter als 30 Tage räumt der Zeitjob weg.
 */

const KEEP_MS = 30 * 24 * 3600_000;
const today = () => new Date().toISOString().slice(0, 10);

/** Entwurf ablegen (höchstens MAX_PENDING_TRIPS offene je Konto, der älteste fällt weg). */
export async function putTripDraft(env: Env, userId: string, draft: TripDraft): Promise<boolean> {
  const clean = sanitizeTripDraft(draft, today());
  if (!clean || !clean.places.length) return false;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO trip_inbox (id, user_id, created_at, draft) VALUES (?, ?, ?, ?)').bind(
      randomToken('r_', 9),
      userId,
      Date.now(),
      JSON.stringify(clean),
    ),
    env.DB.prepare(
      'DELETE FROM trip_inbox WHERE user_id = ? AND id NOT IN (SELECT id FROM trip_inbox WHERE user_id = ? ORDER BY created_at DESC LIMIT ?)',
    ).bind(userId, userId, MAX_PENDING_TRIPS),
  ]);
  return true;
}

/** GET /v1/trip-inbox */
export async function listTripInbox(env: Env, user: User): Promise<Response> {
  const { results } = await env.DB.prepare('SELECT id, created_at, draft FROM trip_inbox WHERE user_id = ? ORDER BY created_at')
    .bind(user.id)
    .all<{ id: string; created_at: number; draft: string }>();
  const items = results.flatMap((r) => {
    const draft = sanitizeTripDraft(JSON.parse(r.draft), today());
    return draft ? [{ id: r.id, createdAt: r.created_at, draft }] : [];
  });
  return json(200, { items });
}

/** DELETE /v1/trip-inbox/<id> – übernommen oder verworfen. */
export async function deleteTripDraft(env: Env, user: User, id: string): Promise<Response> {
  if (!/^r_[\w-]{1,32}$/.test(id)) throw new HttpError(400, 'invalid_request_error', 'Ungültige Kennung.');
  await env.DB.prepare('DELETE FROM trip_inbox WHERE user_id = ? AND id = ?').bind(user.id, id).run();
  return json(200, { ok: true });
}

/** Zeitjob: alte, nie abgeholte Entwürfe löschen. */
export async function cleanupTripInbox(env: Env): Promise<void> {
  await env.DB.prepare('DELETE FROM trip_inbox WHERE created_at < ?')
    .bind(Date.now() - KEEP_MS)
    .run();
}

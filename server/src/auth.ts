import { PLANS, type BillingPeriod, type PlanId } from '../../src/domain/plans';

import { HttpError, json, randomToken, readJson, sha256, type Env } from './http';

/**
 * Anmeldung: Beim ersten Start legt die App ein anonymes Konto an und bekommt
 * ein Token (liegt im Geräte-Keystore). Für einen Gerätewechsel erzeugt sie
 * einen Wiederherstellungscode. Apple-/Google-Anmeldung kann später auf
 * dasselbe Konto aufsetzen.
 */

export interface User {
  id: string;
  plan: PlanId;
  billingPeriod: BillingPeriod | null;
  planExpiresAt: number | null;
  createdAt: number;
}

interface UserRow {
  id: string;
  plan: string;
  billing_period: string | null;
  plan_expires_at: number | null;
  created_at: number;
}

/** Gültige Stufe: abgelaufene Abos fallen auf „Kostenlos“ zurück. */
export function toUser(row: UserRow, now = Date.now()): User {
  const active = row.plan !== 'free' && row.plan in PLANS && (row.plan_expires_at == null || row.plan_expires_at > now);
  return {
    id: row.id,
    plan: active ? (row.plan as PlanId) : 'free',
    billingPeriod: active ? ((row.billing_period as BillingPeriod | null) ?? 'month') : null,
    planExpiresAt: active ? row.plan_expires_at : null,
    createdAt: row.created_at,
  };
}

const USER_COLUMNS = 'id, plan, billing_period, plan_expires_at, created_at';

export async function authenticate(request: Request, env: Env): Promise<User> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : (request.headers.get('x-api-key') ?? '').trim();
  if (!token.startsWith('ks_')) throw new HttpError(401, 'authentication_error', 'Nicht angemeldet.');
  const row = await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE token_hash = ?`).bind(await sha256(token)).first<UserRow>();
  if (!row) throw new HttpError(401, 'authentication_error', 'Anmeldung abgelaufen. Bitte die App neu starten.');
  return toUser(row);
}

export async function getUser(env: Env, id: string): Promise<User | null> {
  const row = await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).bind(id).first<UserRow>();
  return row ? toUser(row) : null;
}

/** POST /v1/auth/anonymous – neues Konto. */
export async function createAnonymous(env: Env): Promise<Response> {
  const id = randomToken('u_', 12);
  const token = randomToken('ks_');
  await env.DB.prepare('INSERT INTO users (id, token_hash, created_at) VALUES (?, ?, ?)').bind(id, await sha256(token), Date.now()).run();
  return json(201, { userId: id, token });
}

/** Lesbarer Code ohne verwechselbare Zeichen, z. B. „K7QF-2M9X-HC4T-8RWA“. */
function recoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** POST /v1/auth/recovery-code – neuer Wiederherstellungscode (alter wird ungültig). */
export async function createRecoveryCode(env: Env, user: User): Promise<Response> {
  const code = recoveryCode();
  await env.DB.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').bind(await sha256(normalizeCode(code)), user.id).run();
  return json(200, { code });
}

/** POST /v1/auth/recover {code} – Konto auf neuem Gerät übernehmen; das alte Gerät wird abgemeldet. */
export async function recover(request: Request, env: Env): Promise<Response> {
  const { body } = await readJson<{ code?: string }>(request, 1000);
  const code = normalizeCode(body.code ?? '');
  if (code.length !== 16) throw new HttpError(400, 'invalid_request_error', 'Der Code hat 16 Zeichen.');
  const row = await env.DB.prepare('SELECT id FROM users WHERE recovery_hash = ?').bind(await sha256(code)).first<{ id: string }>();
  if (!row) throw new HttpError(404, 'not_found_error', 'Dieser Code ist unbekannt.');
  const token = randomToken('ks_');
  await env.DB.prepare('UPDATE users SET token_hash = ? WHERE id = ?').bind(await sha256(token), row.id).run();
  return json(200, { userId: row.id, token });
}

/** DELETE /v1/me – Konto mit allen Daten löschen (Pflicht in beiden Stores). */
export async function deleteAccount(env: Env, user: User): Promise<Response> {
  let cursor: string | undefined;
  do {
    const list = await env.BACKUP.list({ prefix: `${user.id}/`, cursor });
    if (list.objects.length) await env.BACKUP.delete(list.objects.map((o) => o.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM garments WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM counters WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM usage WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM ext_pair_codes WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM ext_tokens WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM shop_inbox WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return json(200, { deleted: true });
}

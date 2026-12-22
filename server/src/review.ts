import type { User } from './auth';
import { assertRedeemAllowed, countRedeemFail, redeemGift } from './extras';
import { addCredit, logEvent } from './guard';
import { markTestAccount } from './metrics';
import { HttpError, json, readJson, safeEqual, type Env } from './http';

/**
 * Prüfer-Zugang für die Store-Prüfung (Google Play „Anmeldedaten“, App Review).
 *
 * Prüferinnen der Stores dürfen weder kaufen noch Testzeiträume nutzen, brauchen aber Zugriff auf alles.
 * Sie geben unter Profil → Abo → „Code einlösen“ einen geheimen Code ein; der Server schaltet Premium für
 * 30 Tage frei (erneutes Einlösen verlängert) und gibt dem Konto einmalig etwas Kostenrahmen, damit der
 * Kostenschutz die Prüfung nicht ausbremst.
 *
 * Im Repo steht nur der SHA-256 des Codes (`REVIEW_CODE_SHA256`, mehrere kommagetrennt). Leer = Funktion aus.
 * Code: Groß-/Kleinschreibung, Leerzeichen und Bindestriche egal.
 */

export const REVIEW_DAYS = 30;
/** Einmaliger Kostenrahmen je Konto (USD), siehe Kostenkonto in guard.ts. */
export const REVIEW_CREDIT_USD = 15;

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** POST /v1/redeem {code} → { ok, plan, expiresAt } – Gutschein (verschenktes Abo, extras.ts) oder Prüfer-Code. */
export async function redeemCode(request: Request, env: Env, user: User): Promise<Response> {
  await assertRedeemAllowed(env, user.id);
  const { body } = await readJson<{ code?: unknown }>(request, 500);
  const raw = typeof body.code === 'string' ? body.code : '';
  const gift = await redeemGift(env, user, raw);
  if (gift) return gift;
  const hashes = (env.REVIEW_CODE_SHA256 ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[0-9a-f]{64}$/.test(h));
  const code = normalizeCode(raw);
  if (!hashes.length || code.length < 8 || code.length > 64) {
    await countRedeemFail(env, user.id);
    throw new HttpError(400, 'invalid_code', 'Unbekannter Code.');
  }
  const hash = await sha256Hex(code);
  if (!hashes.some((h) => safeEqual(h, hash))) {
    await countRedeemFail(env, user.id);
    await logEvent(env, 'redeem_fail', user.id, null, 'Prüfer-Code falsch');
    throw new HttpError(400, 'invalid_code', 'Unbekannter Code.');
  }
  const now = Date.now();
  const expiresAt = Math.max(user.planExpiresAt ?? 0, now + REVIEW_DAYS * 86_400_000);
  await env.DB.prepare("UPDATE users SET plan = 'premium', billing_period = 'month', plan_expires_at = ?, plan_updated_at = ?, store_trial = 0 WHERE id = ?")
    .bind(expiresAt, now, user.id)
    .run();
  await addCredit(env, user.id, REVIEW_CREDIT_USD, `review:${user.id}`);
  await markTestAccount(env, user.id, now);
  await logEvent(env, 'redeem_review', user.id, null, 'Prüfer-Zugang eingelöst');
  return json(200, { ok: true, plan: 'premium', expiresAt });
}

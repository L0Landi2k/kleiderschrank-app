import { giftUntil, MAX_INVITER_MONTHS, GIFT_DAYS, type GiftKind } from '../../src/domain/offers';

import type { User } from './auth';
import { logEvent } from './guard';
import type { Env } from './http';
import { increment } from './quota';

/**
 * Belohnungen fürs Einladen (Regeln in src/domain/offers.ts):
 *
 * - Einladende bekommt einen Gratismonat, sobald ihre Eingeladene das erste Mal bezahlt (RevenueCat-Webhook),
 *   höchstens `MAX_INVITER_MONTHS`-mal auf Lebenszeit. Die Eingeladene selbst bekommt ihren Gratismonat über das
 *   Einladungs-Angebot im Store (mit Zahlungsdaten, siehe App `src/services/purchases`).
 * - Partner, der einem Haushalt beitritt und selbst kein Abo hat, bekommt einen Monat Plus (je Konto und Gerät einmal).
 *
 * Gratismonat ohne eigenes Abo = `users.gift_until` (Plus mit den kleinen Mengen der Probezeit, siehe auth.ts).
 * Zahlt die Person schon, verschiebt RevenueCat die nächste Abbuchung um einen Monat (Google `defer`, Apple `extend`,
 * Secret `REVENUECAT_API_KEY`). Geht das nicht (kein Schlüssel, Apple-Grenze von zwei Verlängerungen im Jahr),
 * bleibt die Belohnung „owed“ und wird zum Gratismonat, sobald kein Abo mehr läuft (`settleOwedRewards`).
 */

const INVITER_MONTHS = 'referralMonths';

/** Belohnung einmal anlegen; false, wenn es sie für diesen Anlass schon gibt. */
async function claim(env: Env, userId: string, kind: GiftKind, sourceId: string): Promise<boolean> {
  const res = await env.DB.prepare('INSERT OR IGNORE INTO rewards (user_id, kind, source_id, status, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(userId, kind, sourceId, 'pending', Date.now())
    .run();
  return !!res.meta.changes;
}

async function mark(env: Env, userId: string, kind: GiftKind, sourceId: string, status: 'applied' | 'owed', detail: string): Promise<void> {
  await env.DB.prepare('UPDATE rewards SET status = ?, detail = ? WHERE user_id = ? AND kind = ? AND source_id = ?').bind(status, detail, userId, kind, sourceId).run();
}

/** Gratismonat ohne Store: Plus mit Probezeit-Mengen bis `gift_until` (verlängert einen laufenden). */
async function grantGiftMonth(env: Env, userId: string, kind: GiftKind, now = Date.now()): Promise<void> {
  const row = await env.DB.prepare('SELECT gift_until FROM users WHERE id = ?').bind(userId).first<{ gift_until: number | null }>();
  await env.DB.prepare('UPDATE users SET gift_until = ?, gift_kind = ? WHERE id = ?').bind(giftUntil(now, row?.gift_until), kind, userId).run();
}

interface RcSubscription {
  store?: string;
  expires_date?: string | null;
  period_type?: string;
  store_transaction_id?: string;
  is_sandbox?: boolean;
}

/** Laufendes Store-Abo in RevenueCat um einen Monat verlängern. true = erledigt. */
async function extendStoreSubscription(env: Env, userId: string): Promise<{ ok: boolean; detail: string }> {
  const key = env.REVENUECAT_API_KEY;
  if (!key) return { ok: false, detail: 'kein REVENUECAT_API_KEY' };
  const base = (env.REVENUECAT_BASE_URL || 'https://api.revenuecat.com').replace(/\/+$/, '');
  const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  try {
    const res = await fetch(`${base}/v1/subscribers/${encodeURIComponent(userId)}`, { headers });
    if (!res.ok) return { ok: false, detail: `RevenueCat ${res.status}` };
    const body = (await res.json()) as { subscriber?: { subscriptions?: Record<string, RcSubscription> } };
    const now = Date.now();
    const active = Object.entries(body.subscriber?.subscriptions ?? {}).find(([, s]) => s.expires_date && Date.parse(s.expires_date) > now && s.period_type !== 'trial');
    if (!active) return { ok: false, detail: 'kein laufendes Store-Abo' };
    const [productId, sub] = active;
    let url: string;
    let payload: Record<string, number>;
    if (sub.store === 'play_store') {
      // RevenueCat kennt Play-Abos als „abo:basisplan“; verschoben wird das Abo selbst.
      url = `${base}/v1/subscribers/${encodeURIComponent(userId)}/subscriptions/${encodeURIComponent(productId.split(':')[0])}/defer`;
      payload = { extend_by_days: GIFT_DAYS };
    } else if (sub.store === 'app_store' && sub.store_transaction_id) {
      // Apple: höchstens zwei Verlängerungen je Kundin und Jahr; Grund 2 = „Sonstiges“.
      url = `${base}/v1/subscribers/${encodeURIComponent(userId)}/subscriptions/${encodeURIComponent(sub.store_transaction_id)}/extend`;
      payload = { extend_by_days: GIFT_DAYS, extend_reason_code: 2 };
    } else {
      return { ok: false, detail: `Store ${sub.store ?? '?'} nicht unterstützt` };
    }
    const done = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload) });
    return done.ok ? { ok: true, detail: `${sub.store} +${GIFT_DAYS} Tage` } : { ok: false, detail: `${sub.store} ${done.status}` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message.slice(0, 120) : 'Fehler' };
  }
}

/** Hat das Konto gerade ein eigenes, bezahltes Abo (nicht nur Probezeit oder Geschenk)? */
async function paysNow(env: Env, userId: string, now = Date.now()): Promise<boolean> {
  const row = await env.DB.prepare('SELECT plan, plan_expires_at, store_trial FROM users WHERE id = ?').bind(userId).first<{ plan: string; plan_expires_at: number | null; store_trial: number | null }>();
  return !!row && row.plan !== 'free' && (row.plan_expires_at == null || row.plan_expires_at > now) && !row.store_trial;
}

/** Monat schenken: ohne Abo sofort als Geschenkmonat, mit Abo über den Store, sonst als offene Gutschrift. */
async function reward(env: Env, userId: string, kind: GiftKind, sourceId: string): Promise<void> {
  if (await paysNow(env, userId)) {
    const ext = await extendStoreSubscription(env, userId);
    await mark(env, userId, kind, sourceId, ext.ok ? 'applied' : 'owed', ext.detail);
    await logEvent(env, ext.ok ? 'reward_extend' : 'reward_owed', userId, null, `${kind}: ${ext.detail}`);
    return;
  }
  await grantGiftMonth(env, userId, kind);
  await mark(env, userId, kind, sourceId, 'applied', 'gift');
  await logEvent(env, 'reward_gift', userId, null, kind);
}

/**
 * Webhook: Zahlung eingegangen. Ist die Zahlerin eine Eingeladene und zahlt zum ersten Mal, bekommt die Einladende
 * ihren Gratismonat (einmal je Eingeladener, höchstens `MAX_INVITER_MONTHS` auf Lebenszeit).
 */
export async function onPayment(env: Env, userId: string, at: number): Promise<void> {
  await env.DB.prepare('UPDATE users SET paid_since = COALESCE(paid_since, ?), paid_ended_at = NULL WHERE id = ?').bind(at, userId).run();
  const ref = await env.DB.prepare('UPDATE referrals SET paid_at = ? WHERE invitee_id = ? AND paid_at IS NULL RETURNING inviter_id').bind(at, userId).first<{ inviter_id: string }>();
  if (!ref) return;
  const present = await env.DB.prepare('SELECT 1 AS x FROM users WHERE id = ?').bind(ref.inviter_id).first();
  if (!present || !(await claim(env, ref.inviter_id, 'inviter', userId))) return;
  if (!(await increment(env, ref.inviter_id, INVITER_MONTHS, 'lifetime', MAX_INVITER_MONTHS))) {
    await env.DB.prepare('DELETE FROM rewards WHERE user_id = ? AND kind = ? AND source_id = ?').bind(ref.inviter_id, 'inviter', userId).run();
    return;
  }
  await reward(env, ref.inviter_id, 'inviter', userId);
}

/** Webhook: bezahltes Abo ist abgelaufen (für das Rückhol-Angebot). */
export async function onPaidEnd(env: Env, userId: string, at: number): Promise<void> {
  await env.DB.prepare('UPDATE users SET paid_ended_at = CASE WHEN paid_since IS NOT NULL THEN ? ELSE paid_ended_at END, paid_since = NULL WHERE id = ?').bind(at, userId).run();
}

/**
 * Partner tritt einem Haushalt bei: ohne eigenes Abo einen Monat Plus (danach kostenlos weiter, Angebot Familie).
 * Nicht, wenn der Haushalt schon Familie hat (dann gilt die ohnehin für beide), und je Konto und Gerät nur einmal.
 */
export async function onPartnerJoined(env: Env, user: User, householdId: string): Promise<void> {
  if (user.plan !== 'free') return;
  const family = await env.DB.prepare(
    `SELECT 1 AS x FROM household_members m JOIN users u ON u.id = m.user_id
     WHERE m.household_id = ? AND m.user_id != ? AND u.plan = 'family' AND (u.plan_expires_at IS NULL OR u.plan_expires_at > ?)`,
  )
    .bind(householdId, user.id, Date.now())
    .first();
  if (family) return;
  const device = await env.DB.prepare('SELECT device_hash FROM users WHERE id = ?').bind(user.id).first<{ device_hash: string | null }>();
  if (!device?.device_hash) return;
  const seen = await env.DB.prepare('INSERT OR IGNORE INTO reward_devices (hash, kind, at) VALUES (?, ?, ?)').bind(device.device_hash, 'partner', Date.now()).run();
  if (!seen.meta.changes) return;
  if (!(await claim(env, user.id, 'partner', ''))) return;
  await grantGiftMonth(env, user.id, 'partner');
  await mark(env, user.id, 'partner', '', 'applied', 'gift');
  await logEvent(env, 'reward_gift', user.id, null, 'partner');
}

/** Offene Gutschriften (Store konnte nicht verlängern) werden zum Gratismonat, sobald kein Abo mehr läuft. */
export async function settleOwedRewards(env: Env, user: User): Promise<boolean> {
  if (user.plan !== 'free') return false;
  const { results } = await env.DB.prepare("SELECT kind, source_id FROM rewards WHERE user_id = ? AND status = 'owed'").bind(user.id).all<{ kind: GiftKind; source_id: string }>();
  for (const r of results ?? []) {
    await grantGiftMonth(env, user.id, r.kind);
    await mark(env, user.id, r.kind, r.source_id, 'applied', 'gift nach Abo-Ende');
  }
  return !!results?.length;
}

/** Für /v1/me: offene und erhaltene Gratismonate aus Einladungen. */
export async function rewardsSummary(env: Env, userId: string): Promise<{ months: number; owed: number }> {
  const row = await env.DB.prepare(
    `SELECT SUM(CASE WHEN status = 'applied' THEN 1 ELSE 0 END) AS months, SUM(CASE WHEN status = 'owed' THEN 1 ELSE 0 END) AS owed
     FROM rewards WHERE user_id = ? AND kind = 'inviter'`,
  )
    .bind(userId)
    .first<{ months: number | null; owed: number | null }>();
  return { months: row?.months ?? 0, owed: row?.owed ?? 0 };
}

/** Statements fürs Löschen eines Kontos (Gerätesperre in reward_devices bleibt absichtlich). */
export const deleteRewardStatements = (env: Env, userId: string) => [env.DB.prepare('DELETE FROM rewards WHERE user_id = ?').bind(userId)];

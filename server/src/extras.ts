import {
  formatGiftCode,
  GIFT_CODE_DAYS,
  GIFTS,
  giftCodeFromBytes,
  giftEndsAt,
  isGiftCode,
  normalizeGiftCode,
  type ExtraProduct,
  type ExtrasStatus,
  type GiftId,
} from '../../src/domain/extras';

import type { User } from './auth';
import { addCredit, logEvent } from './guard';
import { HttpError, json, type Env } from './http';
import { BONUS_AVATARS, BONUS_AVATARS_USED, counter, grantBonusTryOns, increment } from './quota';

/**
 * Zusatzkäufe (Regeln: src/domain/extras.ts).
 *
 * - Kauf läuft über den Store (verbrauchbare Einmalkäufe in RevenueCat). RevenueCat meldet ihn per Webhook
 *   (NON_RENEWING_PURCHASE) an billing.ts, das hierher weiterreicht. Jeder Kauf zählt genau einmal (`extra_purchases`).
 * - Anproben-Paket: Extra-Anproben (`bonusTryOns`, wie der Einladungsbonus). Modell-Wechsel: `bonusAvatars`.
 *   Beides plus Nettoerlös aufs Kostenkonto der Käuferin.
 * - Abo verschenken: Gutscheincode für die Käuferin (GET /v1/extras), einlösbar unter „Code einlösen“ (POST /v1/redeem).
 *   Der Nettoerlös geht erst beim Einlösen aufs Kostenkonto der Beschenkten.
 * - Erstattung: Paket-Mengen werden zurückgenommen (soweit nicht verbraucht), offene Gutscheine ungültig.
 * - Sichtbar erst mit PACKS_ENABLED bzw. GIFT_ENABLED = "1" (oder Konto in EXTRAS_TESTERS). Gekaufte Mengen und
 *   Gutscheine gelten immer, auch wenn der Schalter später wieder aus ist.
 */

/** Falsche Codes je Konto und Tag, danach 429 (Schutz vor Durchprobieren). */
export const REDEEM_FAILS_PER_DAY = 10;

function tester(env: Env, userId: string): boolean {
  return (env.EXTRAS_TESTERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .includes(userId);
}

export function extrasStatus(env: Env, userId: string): ExtrasStatus {
  const t = tester(env, userId);
  return { packs: env.PACKS_ENABLED === '1' || t, gifts: env.GIFT_ENABLED === '1' || t };
}

/** Ausschnitt eines RevenueCat-Ereignisses, den die Zusatzkäufe brauchen. */
export interface ExtraEvent {
  id?: string;
  type?: string;
  transaction_id?: string;
  original_transaction_id?: string;
  event_timestamp_ms?: number;
}

/** Schlüssel eines Kaufs: Store-Transaktion (gleich bei Kauf und Erstattung), sonst Ereignis-ID. */
function purchaseKey(event: ExtraEvent, userId: string, productId: string): string {
  return event.transaction_id ?? event.original_transaction_id ?? event.id ?? `${userId}:${productId}:${event.event_timestamp_ms ?? 0}`;
}

/** Webhook: Einmalkauf eines Zusatzprodukts buchen (oder bei Erstattung zurücknehmen). */
export async function onExtraPurchase(env: Env, event: ExtraEvent, userId: string, productId: string, extra: ExtraProduct, netUsd: number): Promise<Record<string, unknown>> {
  const key = purchaseKey(event, userId, productId);
  const refund = netUsd < 0 || event.type === 'CANCELLATION';
  if (refund) return revokeExtra(env, key, userId, extra, netUsd);
  if (event.type !== 'NON_RENEWING_PURCHASE' && event.type !== 'INITIAL_PURCHASE') return { ignored: event.type };

  const now = Date.now();
  const res = await env.DB.prepare('INSERT OR IGNORE INTO extra_purchases (event_id, user_id, product_id, net_usd, at) VALUES (?, ?, ?, ?, ?)')
    .bind(key, userId, productId, netUsd, now)
    .run();
  if (!(res.meta.changes ?? 0)) return { ok: true, duplicate: true };

  if (extra.kind === 'pack') {
    const { tryOns, avatars } = extra.pack.grants;
    if (tryOns) await grantBonusTryOns(env, userId, tryOns);
    if (avatars) await grantCounter(env, userId, BONUS_AVATARS, avatars);
    await addCredit(env, userId, netUsd, `extra:${key}`);
    await logEvent(env, 'extra_pack', userId, null, `${extra.pack.id} gekauft`);
    return { ok: true, pack: extra.pack.id };
  }
  const code = await createGiftCode(env, key, userId, productId, extra.gift.id, netUsd, now);
  await logEvent(env, 'extra_gift', userId, null, `${extra.gift.id} gekauft`);
  return { ok: true, gift: extra.gift.id, code: formatGiftCode(code) };
}

async function grantCounter(env: Env, userId: string, key: string, n: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO counters (user_id, key, period, count) VALUES (?1, ?2, 'lifetime', ?3)
     ON CONFLICT (user_id, key, period) DO UPDATE SET count = MAX(0, count + ?3)`,
  )
    .bind(userId, key, n)
    .run();
}

async function createGiftCode(env: Env, key: string, buyerId: string, productId: string, giftId: GiftId, netUsd: number, now: number): Promise<string> {
  const gift = GIFTS[giftId];
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = giftCodeFromBytes(crypto.getRandomValues(new Uint8Array(16)));
    const res = await env.DB.prepare(
      `INSERT OR IGNORE INTO gift_codes (code, event_id, buyer_id, product_id, plan, months, net_usd, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(code, key, buyerId, productId, gift.plan, gift.months, netUsd, now, now + GIFT_CODE_DAYS * 86_400_000)
      .run();
    if (res.meta.changes ?? 0) return code;
  }
  throw new HttpError(500, 'api_error', 'Gutschein konnte nicht angelegt werden.');
}

async function revokeExtra(env: Env, key: string, userId: string, extra: ExtraProduct, netUsd: number): Promise<Record<string, unknown>> {
  const bought = await env.DB.prepare('SELECT user_id FROM extra_purchases WHERE event_id = ?').bind(key).first<{ user_id: string }>();
  if (!bought) return { ignored: 'unknown purchase' };
  // Jede Erstattung genau einmal.
  const once = await env.DB.prepare('INSERT OR IGNORE INTO extra_purchases (event_id, user_id, product_id, net_usd, at) VALUES (?, ?, ?, ?, ?)')
    .bind(`refund:${key}`, bought.user_id, extra.kind === 'pack' ? extra.pack.productId : extra.gift.productId, netUsd, Date.now())
    .run();
  if (!(once.meta.changes ?? 0)) return { ok: true, duplicate: true };
  if (extra.kind === 'pack') {
    // Nur Unverbrauchtes zurücknehmen; Verbrauchtes bleibt (die Erstattung bucht das Kostenkonto entsprechend herunter).
    const { tryOns, avatars } = extra.pack.grants;
    if (tryOns) await takeBack(env, bought.user_id, 'bonusTryOns', 'bonusTryOnsUsed', tryOns);
    if (avatars) await takeBack(env, bought.user_id, BONUS_AVATARS, BONUS_AVATARS_USED, avatars);
    await addCredit(env, bought.user_id, netUsd, `extra:refund:${key}`);
  } else {
    // Offener Gutschein wird ungültig; schon eingelöst: Kostenkonto der Beschenkten wird nicht nachträglich belastet.
    await env.DB.prepare('UPDATE gift_codes SET revoked_at = ? WHERE event_id = ? AND redeemed_by IS NULL').bind(Date.now(), key).run();
  }
  await logEvent(env, 'extra_refund', userId, null, `${extra.kind === 'pack' ? extra.pack.id : extra.gift.id} erstattet`);
  return { ok: true, refunded: true };
}

async function takeBack(env: Env, userId: string, grantedKey: string, usedKey: string, n: number): Promise<void> {
  const [granted, used] = await Promise.all([counter(env, userId, grantedKey, 'lifetime'), counter(env, userId, usedKey, 'lifetime')]);
  const back = Math.min(n, Math.max(0, granted - used));
  if (back > 0) await grantCounter(env, userId, grantedKey, -back);
}

/** GET /v1/extras – Schalter und die gekauften Gutscheine dieses Kontos. */
export async function extrasRoute(env: Env, user: User): Promise<Response> {
  const { results } = await env.DB.prepare(
    'SELECT code, product_id, plan, months, created_at, expires_at, redeemed_at, revoked_at FROM gift_codes WHERE buyer_id = ? ORDER BY created_at DESC LIMIT 50',
  )
    .bind(user.id)
    .all<{ code: string; product_id: string; plan: string; months: number; created_at: number; expires_at: number; redeemed_at: number | null; revoked_at: number | null }>();
  const now = Date.now();
  return json(200, {
    ...extrasStatus(env, user.id),
    giftCodes: results.map((r) => ({
      code: formatGiftCode(r.code),
      gift: Object.values(GIFTS).find((g) => g.productId === r.product_id.split(':')[0])?.id ?? null,
      plan: r.plan,
      months: r.months,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      status: r.revoked_at ? 'revoked' : r.redeemed_at ? 'redeemed' : r.expires_at < now ? 'expired' : 'open',
    })),
  });
}

const dayKey = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Vor dem Prüfen eines Codes: zu viele Fehlversuche heute? */
export async function assertRedeemAllowed(env: Env, userId: string, now = Date.now()): Promise<void> {
  if ((await counter(env, userId, 'redeemFails', dayKey(now))) >= REDEEM_FAILS_PER_DAY) {
    throw new HttpError(429, 'rate_limit_error', 'Zu viele falsche Codes. Bitte morgen noch einmal versuchen.');
  }
}

export async function countRedeemFail(env: Env, userId: string, now = Date.now()): Promise<void> {
  await increment(env, userId, 'redeemFails', dayKey(now), REDEEM_FAILS_PER_DAY);
}

/**
 * Gutschein einlösen (aus POST /v1/redeem). Liefert null, wenn es kein Gutschein-Format ist (dann prüft review.ts weiter).
 * Ein laufendes Store-Abo geht vor (sonst würden sich Store und Gutschein in die Quere kommen); ein laufendes
 * Geschenk derselben Stufe wird verlängert.
 */
export async function redeemGift(env: Env, user: User, raw: string): Promise<Response | null> {
  const code = normalizeGiftCode(raw);
  if (!isGiftCode(code)) return null;
  const now = Date.now();
  const gift = await env.DB.prepare('SELECT code, plan, months, net_usd, expires_at, redeemed_by, revoked_at FROM gift_codes WHERE code = ?')
    .bind(code)
    .first<{ code: string; plan: string; months: number; net_usd: number; expires_at: number; redeemed_by: string | null; revoked_at: number | null }>();
  if (!gift || gift.revoked_at) {
    await countRedeemFail(env, user.id, now);
    throw new HttpError(400, 'invalid_code', 'Unbekannter Code.');
  }
  if (gift.redeemed_by) throw new HttpError(409, 'invalid_code', 'Dieser Gutschein wurde schon eingelöst.', { reason: 'redeemed' });
  if (gift.expires_at < now) throw new HttpError(410, 'invalid_code', 'Dieser Gutschein ist abgelaufen.', { reason: 'expired' });

  const row = await env.DB.prepare('SELECT plan, plan_expires_at, plan_updated_at FROM users WHERE id = ?')
    .bind(user.id)
    .first<{ plan: string; plan_expires_at: number | null; plan_updated_at: number | null }>();
  const running = row && row.plan !== 'free' && (row.plan_expires_at == null || row.plan_expires_at > now);
  let runningGiftEnds: number | null = null;
  if (running) {
    // Läuft schon ein eingelöstes Geschenk (Stufe zuletzt durch einen Gutschein gesetzt)? Dann verlängern, sonst ablehnen.
    const last = await env.DB.prepare('SELECT plan, redeemed_at FROM gift_codes WHERE redeemed_by = ? ORDER BY redeemed_at DESC LIMIT 1')
      .bind(user.id)
      .first<{ plan: string; redeemed_at: number }>();
    const fromGift = !!last && last.redeemed_at === row.plan_updated_at && last.plan === row.plan;
    if (!fromGift || row.plan !== gift.plan || row.plan_expires_at == null) {
      throw new HttpError(409, 'already_subscribed', 'Du hast gerade ein Abo. Löse den Gutschein ein, wenn es abgelaufen ist, oder verschenke ihn weiter.', { reason: 'subscribed' });
    }
    runningGiftEnds = row.plan_expires_at;
  }

  const claimed = await env.DB.prepare('UPDATE gift_codes SET redeemed_by = ?, redeemed_at = ? WHERE code = ? AND redeemed_by IS NULL AND revoked_at IS NULL')
    .bind(user.id, now, code)
    .run();
  if (!(claimed.meta.changes ?? 0)) throw new HttpError(409, 'invalid_code', 'Dieser Gutschein wurde schon eingelöst.', { reason: 'redeemed' });
  const expiresAt = giftEndsAt(gift.months, now, runningGiftEnds);
  await env.DB.prepare('UPDATE users SET plan = ?, billing_period = ?, plan_expires_at = ?, plan_updated_at = ?, store_trial = 0 WHERE id = ?')
    .bind(gift.plan, gift.months >= 12 ? 'year' : 'month', expiresAt, now, user.id)
    .run();
  await addCredit(env, user.id, gift.net_usd, `gift:${code}`);
  await logEvent(env, 'gift_redeem', user.id, null, `Gutschein ${gift.plan} ${gift.months} Monate eingelöst`);
  return json(200, { ok: true, plan: gift.plan, expiresAt, gift: true });
}

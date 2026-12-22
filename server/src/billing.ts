import { productToExtra } from '../../src/domain/extras';
import { childProfilesFor, PLANS, productToPlan } from '../../src/domain/plans';

import { onExtraPurchase } from './extras';

import { addCredit } from './guard';
import { markTestAccount, recordBilling, recordRevenue } from './metrics';
import { onPaidEnd, onPayment } from './rewards';
import { HttpError, json, readJson, safeEqual, type Env } from './http';

/**
 * Abo-Status aus RevenueCat. RevenueCat wickelt die Käufe in App Store und
 * Play Store ab und meldet jede Änderung per Webhook. Die App meldet sich bei
 * RevenueCat mit der Konto-ID dieses Servers an (app_user_id = users.id).
 *
 * Einrichtung: In RevenueCat unter Integrations → Webhooks die URL
 * https://<worker>/v1/webhooks/revenuecat und einen Authorization-Wert
 * eintragen; denselben Wert als Secret REVENUECAT_WEBHOOK_AUTH setzen.
 */

interface RevenueCatEvent {
  id?: string;
  type?: string;
  /** Preis in USD (negativ bei Erstattung, 0 bei Gratis-Testzeitraum). */
  price?: number | null;
  /** Anteile (0–1) von Steuer und Store-Provision am Preis (von RevenueCat geschätzt). */
  tax_percentage?: number | null;
  commission_percentage?: number | null;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  product_id?: string;
  new_product_id?: string;
  expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
  /** TRIAL = Gratis-Probezeit, INTRO = Einführungspreis, NORMAL = regulär bezahlt. */
  period_type?: string;
  /** SANDBOX = Testkauf (Lizenztester in Play, TestFlight, Store-Prüfung): kein echtes Geld. */
  environment?: string;
  /** Store-Transaktion (Einmalkäufe: gleich bei Kauf und Erstattung). */
  transaction_id?: string;
  original_transaction_id?: string;
  /** TRANSFER: Käufe wandern von diesen Konten … */
  transferred_from?: string[];
  /** … zu diesen (z. B. „Käufe wiederherstellen“ nach Neuinstallation ohne Wiederherstellungscode). */
  transferred_to?: string[];
}

/** Ereignisse, nach denen das Abo aktiv ist (Stufe und Ablaufdatum übernehmen). */
const ACTIVE_EVENTS = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'PRODUCT_CHANGE', 'UNCANCELLATION', 'NON_RENEWING_PURCHASE', 'SUBSCRIPTION_EXTENDED', 'TEMPORARY_ENTITLEMENT_GRANT']);

/** Nettoerlös eines Ereignisses in USD (nach Steuer und Store-Provision); 0 = kein Geldfluss. */
export function eventNetUsd(event: RevenueCatEvent): number {
  const price = event.price;
  if (typeof price !== 'number' || !Number.isFinite(price) || price === 0) return 0;
  const share = (v: number | null | undefined, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1 ? v : fallback);
  // Fehlen die Anteile, vorsichtig rechnen: 19 % MwSt. (vom Bruttopreis ca. 16 %) und 30 % Provision.
  const keep = Math.max(0, 1 - share(event.tax_percentage, 0.16) - share(event.commission_percentage, 0.3));
  return price * keep;
}

export async function revenueCatWebhook(request: Request, env: Env): Promise<Response> {
  const expected = env.REVENUECAT_WEBHOOK_AUTH;
  const given = request.headers.get('authorization') ?? '';
  if (!expected || !safeEqual(given, expected)) throw new HttpError(401, 'authentication_error', 'Nicht erlaubt.');
  const { body } = await readJson<{ event?: RevenueCatEvent }>(request, 100_000);
  const event = body.event;
  if (!event?.type) throw new HttpError(400, 'invalid_request_error', 'Ereignis fehlt.');

  if (event.type === 'TRANSFER') return transferPlan(env, event);

  const ids = [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])].filter((id): id is string => !!id && id.startsWith('u_'));
  if (!ids.length) return json(200, { ignored: 'unknown user' });
  const userId = ids[0];
  const at = event.event_timestamp_ms ?? Date.now();

  // Testkauf: Freischaltung wie echt, aber das Konto fällt aus den Kennzahlen.
  if (event.environment === 'SANDBOX') await markTestAccount(env, userId, at);

  // Zusatzkäufe (Anproben-Paket, Modell-Wechsel, Abo verschenken): eigene Buchung in extras.ts, kein Abo-Wechsel.
  const extra = productToExtra(event.product_id);
  if (extra && event.product_id) {
    // Kennzahlen: Erlös der Zusatzkäufe getrennt vom Abo (Stufe „extra“).
    await recordRevenue(env, userId, eventNetUsd(event), 'extra', at);
    return json(200, await onExtraPurchase(env, event, userId, event.product_id, extra, eventNetUsd(event)));
  }

  // Kostenkonto: Jeder Geldfluss (Kauf, Verlängerung, Erstattung) bucht den Nettoerlös, unabhängig vom Ereignistyp.
  const net = eventNetUsd(event);
  if (net !== 0) await addCredit(env, userId, net, event.id ?? `${event.type}:${userId}:${at}:${event.price}`);
  // Erste echte Zahlung: Beginn fürs Jahresabo-Angebot, Belohnung der Einladenden (rewards.ts).
  if (net > 0 && ACTIVE_EVENTS.has(event.type)) await onPayment(env, userId, at);

  // Kennzahlen: Probezeit, Zahlung, Rückkehr, Kündigung, Ablauf, Erlös (metrics.ts).
  const product = productToPlan(event.type === 'PRODUCT_CHANGE' ? (event.new_product_id ?? event.product_id) : event.product_id);
  await recordBilling(env, { type: event.type, userId, at, net, plan: product?.plan, trial: event.period_type === 'TRIAL', active: ACTIVE_EVENTS.has(event.type) && !!product });

  if (ACTIVE_EVENTS.has(event.type)) {
    // Bei einem Stufenwechsel gilt das neue Produkt.
    if (!product) return json(200, { ignored: 'unknown product' });
    // Gratis-Probezeit: Stufe gilt, aber mit Probe-Kontingenten, bis eine bezahlte Meldung kommt.
    await env.DB.prepare(
      `UPDATE users SET plan = ?, billing_period = ?, plan_expires_at = ?, plan_updated_at = ?, store_trial = ?, family_children = ?
       WHERE id = ? AND (plan_updated_at IS NULL OR plan_updated_at <= ?)`,
    )
      .bind(product.plan, product.period, event.expiration_at_ms ?? null, at, event.period_type === 'TRIAL' ? 1 : 0, product.children ?? 1, userId, at)
      .run();
  } else if (event.type === 'EXPIRATION') {
    await onPaidEnd(env, userId, at);
    await env.DB.prepare(
      `UPDATE users SET plan = 'free', billing_period = NULL, plan_expires_at = NULL, store_trial = 0, plan_updated_at = ?
       WHERE id = ? AND (plan_updated_at IS NULL OR plan_updated_at <= ?)`,
    )
      .bind(at, userId, at)
      .run();
  }
  // CANCELLATION, BILLING_ISSUE u. a.: Abo läuft bis zum Ablaufdatum weiter, nichts zu tun.
  return json(200, { ok: true });
}

/**
 * POST /v1/admin/plan {userId, plan, period?, expiresAt?, trialStartedAt?, creditUsd?, storeTrial?, children?} – Stufe von Hand setzen
 * (Tester, Kulanz); `trialStartedAt` (ms) verschiebt den Beginn der Testphase, z. B. `Date.now()` für einen Neustart. Geschützt durch das Secret ADMIN_TOKEN.
 */
export async function adminSetPlan(request: Request, env: Env): Promise<Response> {
  const given = request.headers.get('authorization') ?? '';
  if (!env.ADMIN_TOKEN || !safeEqual(given, `Bearer ${env.ADMIN_TOKEN}`)) throw new HttpError(401, 'authentication_error', 'Nicht erlaubt.');
  const { body } = await readJson<{ userId?: string; plan?: string; period?: string; expiresAt?: number | null; trialStartedAt?: number; creditUsd?: number; storeTrial?: boolean; children?: number }>(request, 2000);
  if (!body.userId || !body.plan || !(body.plan in PLANS)) throw new HttpError(400, 'invalid_request_error', 'userId und plan nötig.');
  const period = body.plan === 'free' ? null : body.period === 'month' ? 'month' : 'year';
  const res = await env.DB.prepare('UPDATE users SET plan = ?, billing_period = ?, plan_expires_at = ?, plan_updated_at = ?, store_trial = ? WHERE id = ?')
    .bind(body.plan, period, body.expiresAt ?? null, Date.now(), body.plan !== 'free' && body.storeTrial ? 1 : 0, body.userId)
    .run();
  if (!(res.meta.changes ?? 0)) throw new HttpError(404, 'not_found_error', 'Konto unbekannt.');
  // Familie: gebuchte Kinderprofile (1–4).
  if (typeof body.children === 'number') await env.DB.prepare('UPDATE users SET family_children = ? WHERE id = ?').bind(childProfilesFor('family', body.children), body.userId).run();
  if (typeof body.trialStartedAt === 'number') {
    await env.DB.prepare('UPDATE users SET trial_started_at = ? WHERE id = ?').bind(body.trialStartedAt, body.userId).run();
  }
  // Kostenkonto von Hand aufstocken (z. B. Kulanz, Zahlung außerhalb des Stores), Nettobetrag in USD.
  if (typeof body.creditUsd === 'number') await addCredit(env, body.userId, body.creditUsd);
  return json(200, { ok: true });
}

/**
 * TRANSFER: Das Abo eines Store-Kontos hängt jetzt an einem anderen Tuckly-Konto (die Nutzerin hat auf
 * einem neuen Konto „Käufe wiederherstellen“ getippt). Stufe und Ablauf ziehen mit um, das alte Konto
 * fällt auf die Testphase-Stufe zurück. Ohne Abo am alten Konto passiert nichts.
 */
async function transferPlan(env: Env, event: RevenueCatEvent): Promise<Response> {
  const from = (event.transferred_from ?? []).filter((id) => id.startsWith('u_'));
  const to = (event.transferred_to ?? []).find((id) => id.startsWith('u_'));
  if (!from.length || !to || from.includes(to)) return json(200, { ignored: 'transfer' });
  const at = event.event_timestamp_ms ?? Date.now();
  const source = await env.DB.prepare(
    `SELECT id, plan, billing_period, plan_expires_at, store_trial, family_children FROM users WHERE id IN (${from.map(() => '?').join(',')}) AND plan != 'free' ORDER BY plan_updated_at DESC LIMIT 1`,
  )
    .bind(...from)
    .first<{ id: string; plan: string; billing_period: string | null; plan_expires_at: number | null; store_trial: number | null; family_children: number | null }>();
  if (!source) return json(200, { ignored: 'no plan to transfer' });
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE users SET plan = ?, billing_period = ?, plan_expires_at = ?, plan_updated_at = ?, store_trial = ?, family_children = ?
       WHERE id = ? AND (plan_updated_at IS NULL OR plan_updated_at <= ?)`,
    ).bind(source.plan, source.billing_period, source.plan_expires_at, at, source.store_trial ? 1 : 0, source.family_children ?? 1, to, at),
    env.DB.prepare(`UPDATE users SET plan = 'free', billing_period = NULL, plan_expires_at = NULL, store_trial = 0, plan_updated_at = ? WHERE id = ?`).bind(at, source.id),
  ]);
  return json(200, { ok: true });
}

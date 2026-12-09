import { HttpError, type Env } from './http';

/**
 * Stripe Connect („getrennte Zahlungen und Überweisungen“): Die Zahlung landet im
 * Plattform-Saldo bei Stripe, die Überweisung an das Verkäuferkonto löst erst der Server
 * bei Freigabe aus. Wir halten das Geld nie selbst (keine eigene BaFin-Erlaubnis nötig).
 * Schnittstelle per fetch (kein SDK im Worker), Parameter als Formular wie bei Stripe üblich.
 */

type Params = Record<string, string | number | boolean | undefined>;

export function stripeConfigured(env: Env): boolean {
  return !!env.STRIPE_SECRET_KEY;
}

export async function stripe<T>(env: Env, method: 'GET' | 'POST', path: string, params: Params = {}, idempotencyKey?: string): Promise<T> {
  if (!env.STRIPE_SECRET_KEY) throw new HttpError(503, 'payments_not_configured', 'Zahlungen sind noch nicht eingerichtet.');
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) body.set(k, String(v));
  const base = (env.STRIPE_BASE_URL || 'https://api.stripe.com').replace(/\/+$/, '');
  const url = method === 'GET' && [...body].length ? `${base}${path}?${body}` : `${base}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    },
    body: method === 'POST' ? body : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) {
    console.error('stripe', path, res.status, data.error?.message);
    throw new HttpError(502, 'payment_error', 'Der Zahlungsdienst ist gerade nicht erreichbar. Bitte später erneut versuchen.');
  }
  return data;
}

/** Verkäuferkonto (Express) anlegen; Ausweisprüfung und IBAN erfasst Stripe selbst. */
export function createSellerAccount(env: Env, userId: string) {
  return stripe<{ id: string }>(
    env,
    'POST',
    '/v1/accounts',
    {
      type: 'express',
      country: 'DE',
      business_type: 'individual',
      'capabilities[transfers][requested]': true,
      'metadata[user_id]': userId,
    },
    `acct-${userId}`,
  );
}

export function accountLink(env: Env, account: string, returnUrl: string) {
  return stripe<{ url: string }>(env, 'POST', '/v1/account_links', {
    account,
    type: 'account_onboarding',
    refresh_url: returnUrl,
    return_url: returnUrl,
  });
}

export function getAccount(env: Env, account: string) {
  return stripe<{ id: string; payouts_enabled?: boolean }>(env, 'GET', `/v1/accounts/${encodeURIComponent(account)}`);
}

export function createCheckout(
  env: Env,
  o: { orderId: string; title: string; priceCents: number; shippingCents: number; returnUrl: string; expiresAt: number },
) {
  return stripe<{ id: string; url: string }>(
    env,
    'POST',
    '/v1/checkout/sessions',
    {
      mode: 'payment',
      'line_items[0][price_data][currency]': 'eur',
      'line_items[0][price_data][unit_amount]': o.priceCents,
      'line_items[0][price_data][product_data][name]': o.title.slice(0, 120),
      'line_items[0][quantity]': 1,
      ...(o.shippingCents > 0
        ? {
            'line_items[1][price_data][currency]': 'eur',
            'line_items[1][price_data][unit_amount]': o.shippingCents,
            'line_items[1][price_data][product_data][name]': 'Versand',
            'line_items[1][quantity]': 1,
          }
        : {}),
      'payment_intent_data[transfer_group]': o.orderId,
      'metadata[order_id]': o.orderId,
      client_reference_id: o.orderId,
      success_url: `${o.returnUrl}?order=${o.orderId}&paid=1`,
      cancel_url: `${o.returnUrl}?order=${o.orderId}&paid=0`,
      expires_at: Math.floor(o.expiresAt / 1000),
    },
    `checkout-${o.orderId}`,
  );
}

export function refund(env: Env, paymentIntent: string, amountCents: number, key: string) {
  return stripe<{ id: string }>(env, 'POST', '/v1/refunds', { payment_intent: paymentIntent, amount: amountCents }, key);
}

export function transfer(env: Env, account: string, amountCents: number, orderId: string) {
  return stripe<{ id: string }>(
    env,
    'POST',
    '/v1/transfers',
    { amount: amountCents, currency: 'eur', destination: account, transfer_group: orderId, 'metadata[order_id]': orderId },
    `transfer-${orderId}`,
  );
}

/** Signatur eines Stripe-Webhooks prüfen (Header `stripe-signature: t=…,v1=…`, 5 Minuten Toleranz). */
export async function verifyWebhook(secret: string, header: string, payload: string, now = Date.now()): Promise<boolean> {
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  const sigs = header
    .split(',')
    .filter((p) => p.trim().startsWith('v1='))
    .map((p) => p.trim().slice(3));
  if (!t || !sigs.length || Math.abs(now / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

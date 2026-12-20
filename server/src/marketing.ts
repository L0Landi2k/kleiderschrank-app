import { isValidEmail, marketingDue, maskEmail, MARKETING_CONSENT_VERSION, MARKETING_RULES, normalizeEmail, type MarketingKind } from '../../src/domain/marketingMail';
import { OFFER_PRICES_EUR } from '../../src/domain/offers';
import type { PlanId } from '../../src/domain/plans';

import type { User } from './auth';
import { logEvent } from './guard';
import { HttpError, json, readJson, requireAdmin, safeEqual, type Env } from './http';
import { MAIL_TEXTS, mailLang, type MailLang, type MailTexts } from './marketingText';

/**
 * Freiwillige E-Mail für Neuigkeiten und Rückhol-Angebote (Regeln in src/domain/marketingMail.ts).
 *
 * - App: GET/POST/DELETE /v1/marketing (eintragen mit Einwilligung, Stand, widerrufen = löschen)
 * - Öffentlich: /m/confirm?t=… (Double-Opt-in, Bestätigen per Knopf, damit Link-Scanner nicht bestätigen)
 *   und /m/unsub?u=…&s=… (Abmelden; POST auch als List-Unsubscribe-One-Click)
 * - Zeitjob einmal am Tag: unbestätigte nach 7 Tagen löschen, fällige Rückhol-/Erinnerungsmails verschicken
 * - Versand über Brevo (Secret BREVO_API_KEY, Absender MARKETING_SENDER). Ohne Schlüssel ist alles aus.
 */

const DAY = 86_400_000;
/** Zeitjob: einmal am Tag zu dieser Stunde (UTC, 9 Uhr = 10/11 Uhr in Deutschland). */
const JOB_HOUR_UTC = 9;
const JOB_BATCH = 200;

export function marketingEnabled(env: Env): boolean {
  return !!env.BREVO_API_KEY && env.MARKETING_ENABLED !== '0';
}

const publicBase = (env: Env, request?: Request) => (env.PUBLIC_API_URL || (request ? new URL(request.url).origin : '')).replace(/\/+$/, '');

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(env: Env, text: string): Promise<string> {
  const secret = env.MARKETING_SECRET || env.POLL_IP_SECRET || env.ANTHROPIC_API_KEY || '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`marketing:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function unsubscribeUrl(env: Env, userId: string, base: string): Promise<string> {
  return `${base}/m/unsub?u=${encodeURIComponent(userId)}&s=${await hmacHex(env, `unsub:${userId}`)}`;
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// ── Versand ─────────────────────────────────────────────────────────────────────

function mailHtml(lang: MailLang, opts: { heading: string; paragraphs: string[]; button: { label: string; url: string }; footer?: string; unsubscribe?: string }): string {
  const tx = MAIL_TEXTS[lang];
  const p = opts.paragraphs.map((x) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#2b2724">${esc(x)}</p>`).join('');
  const foot = opts.footer
    ? `<p style="margin:32px 0 0;font-size:12px;line-height:1.5;color:#8a837c">${esc(opts.footer)}${opts.unsubscribe ? ` <a href="${esc(opts.unsubscribe)}" style="color:#8a837c">${esc(tx.unsubscribe)}</a>` : ''}</p>`
    : '';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f6f5f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
<p style="margin:0 0 24px;font-size:20px;font-weight:700;color:#2b2724">Tuckly</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#2b2724">${esc(opts.heading)}</h1>${p}
<p style="margin:24px 0"><a href="${esc(opts.button.url)}" style="display:inline-block;background:#2b2724;color:#fff;text-decoration:none;padding:14px 22px;border-radius:12px;font-size:16px">${esc(opts.button.label)}</a></p>${foot}
</div></body></html>`;
}

async function sendMail(env: Env, msg: { to: string; subject: string; html: string; text: string; tag: string; unsubscribe?: string }): Promise<boolean> {
  if (!env.BREVO_API_KEY) return false;
  const headers: Record<string, string> = {};
  if (msg.unsubscribe) {
    headers['List-Unsubscribe'] = `<${msg.unsubscribe}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  try {
    const res = await fetch(`${env.BREVO_BASE_URL || 'https://api.brevo.com'}/v3/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Tuckly', email: env.MARKETING_SENDER || 'hallo@tuckly.de' },
        to: [{ email: msg.to }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
        tags: [msg.tag],
        ...(Object.keys(headers).length ? { headers } : {}),
      }),
    });
    if (!res.ok) console.error('Brevo', res.status, (await res.text()).slice(0, 300));
    return res.ok;
  } catch (e) {
    console.error('Brevo', e);
    return false;
  }
}

async function sendConfirm(env: Env, base: string, email: string, lang: MailLang, token: string): Promise<boolean> {
  const tx = MAIL_TEXTS[lang];
  const url = `${base}/m/confirm?t=${encodeURIComponent(token)}`;
  return sendMail(env, {
    to: email,
    subject: tx.confirmSubject,
    html: mailHtml(lang, { heading: tx.confirmSubject, paragraphs: [tx.confirmIntro], button: { label: tx.confirmButton, url }, footer: tx.confirmIgnore }),
    text: `${tx.confirmIntro}\n\n${url}\n\n${tx.confirmIgnore}`,
    tag: 'double-opt-in',
  });
}

function offerText(env: Env, tx: MailTexts): string | null {
  if (env.WINBACK_OFFER !== '1') return null;
  return tx.winbackOffer.replace('{offer}', OFFER_PRICES_EUR.winBack.toFixed(2).replace('.', ',') + ' €');
}

async function sendMarketing(env: Env, row: { user_id: string; email: string; lang: string }, kind: MarketingKind): Promise<boolean> {
  const lang = mailLang(row.lang);
  const tx = MAIL_TEXTS[lang];
  const base = publicBase(env);
  if (!base) return false;
  const unsubscribe = await unsubscribeUrl(env, row.user_id, base);
  const subject = kind === 'winback' ? tx.winbackSubject : tx.inactiveSubject;
  const paragraphs = kind === 'winback' ? [tx.winbackText, offerText(env, tx)].filter((x): x is string => !!x) : [tx.inactiveText];
  const appUrl = env.APP_URL || 'https://tuckly.de';
  return sendMail(env, {
    to: row.email,
    subject,
    html: mailHtml(lang, { heading: subject, paragraphs, button: { label: tx.openButton, url: appUrl }, footer: tx.footer, unsubscribe }),
    text: `${paragraphs.join('\n\n')}\n\n${appUrl}\n\n${tx.footer}\n${tx.unsubscribe}: ${unsubscribe}`,
    tag: kind,
    unsubscribe,
  });
}

// ── App-Wege ────────────────────────────────────────────────────────────────────

interface Row {
  user_id: string;
  email: string;
  lang: string;
  status: 'pending' | 'confirmed';
  created_at: number;
  confirm_sends: number;
  confirm_day: string | null;
}

/** GET /v1/marketing → { enabled, status: 'none'|'pending'|'confirmed', email? } */
export async function marketingStatus(env: Env, user: User): Promise<Response> {
  const row = await env.DB.prepare('SELECT email, status FROM marketing_mail WHERE user_id = ?').bind(user.id).first<{ email: string; status: string }>();
  return json(200, { enabled: marketingEnabled(env), status: row?.status ?? 'none', ...(row ? { email: maskEmail(row.email) } : {}) });
}

/** POST /v1/marketing { email, lang, consent: true, consentVersion } → Bestätigungsmail, Stand „pending“. */
export async function marketingSubscribe(request: Request, env: Env, user: User): Promise<Response> {
  if (!marketingEnabled(env)) throw new HttpError(503, 'unavailable', 'Gerade nicht verfügbar.');
  const { body } = await readJson<{ email?: unknown; lang?: unknown; consent?: unknown; consentVersion?: unknown }>(request, 2000);
  if (body.consent !== true) throw new HttpError(400, 'consent_required', 'Bitte stimme den E-Mails zu.');
  if (!isValidEmail(body.email)) throw new HttpError(400, 'invalid_email', 'Bitte gib eine gültige E-Mail-Adresse ein.');
  const email = normalizeEmail(body.email);
  const lang = mailLang(body.lang);
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const existing = await env.DB.prepare('SELECT * FROM marketing_mail WHERE user_id = ?').bind(user.id).first<Row>();
  if (existing?.status === 'confirmed' && existing.email === email) {
    await env.DB.prepare('UPDATE marketing_mail SET lang = ? WHERE user_id = ?').bind(lang, user.id).run();
    return json(200, { status: 'confirmed', email: maskEmail(email) });
  }
  const sends = existing?.confirm_day === today ? existing.confirm_sends : 0;
  if (sends >= MARKETING_RULES.confirmPerDay) throw new HttpError(429, 'rate_limited', 'Bitte versuch es morgen noch einmal.');
  // Dieselbe Adresse von vielen Konten an einem Tag: wohl Missbrauch (fremde Postfächer zuschütten).
  const sameAddress = await env.DB.prepare('SELECT COUNT(*) AS n FROM marketing_mail WHERE email = ? AND confirm_day = ? AND user_id != ?').bind(email, today, user.id).first<{ n: number }>();
  if ((sameAddress?.n ?? 0) >= 2) throw new HttpError(429, 'rate_limited', 'Bitte versuch es morgen noch einmal.');

  const token = randomToken();
  const consent = typeof body.consentVersion === 'string' ? body.consentVersion.slice(0, 40) : MARKETING_CONSENT_VERSION;
  await env.DB.prepare(
    `INSERT INTO marketing_mail (user_id, email, lang, status, token_hash, created_at, consent_text, last_seen_at, confirm_sends, confirm_day)
     VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, lang = excluded.lang, status = 'pending', token_hash = excluded.token_hash,
       created_at = excluded.created_at, consent_text = excluded.consent_text, confirmed_at = NULL, confirm_ip = NULL,
       last_seen_at = excluded.last_seen_at, confirm_sends = excluded.confirm_sends, confirm_day = excluded.confirm_day`,
  )
    .bind(user.id, email, lang, await sha256Hex(token), now, consent, now, sends + 1, today)
    .run();
  const sent = await sendConfirm(env, publicBase(env, request), email, lang, token);
  if (!sent) throw new HttpError(502, 'send_failed', 'Die Bestätigungsmail konnte nicht verschickt werden. Bitte später noch einmal.');
  await logEvent(env, 'marketing_optin', user.id, null, 'Bestätigungsmail verschickt');
  return json(200, { status: 'pending', email: maskEmail(email) });
}

/** DELETE /v1/marketing → Einwilligung widerrufen, Adresse gelöscht. */
export async function marketingUnsubscribe(env: Env, user: User): Promise<Response> {
  await env.DB.prepare('DELETE FROM marketing_mail WHERE user_id = ?').bind(user.id).run();
  return json(200, { status: 'none' });
}

/** Bei jedem Abruf von /v1/me: „zuletzt gesehen“ (höchstens zweimal am Tag geschrieben, nur für eingetragene Konten). */
export async function touchMarketing(env: Env, userId: string): Promise<void> {
  const now = Date.now();
  await env.DB.prepare('UPDATE marketing_mail SET last_seen_at = ? WHERE user_id = ? AND last_seen_at < ?')
    .bind(now, userId, now - DAY / 2)
    .run()
    .catch(() => undefined);
}

export const marketingDeleteStatement = (env: Env, userId: string) => env.DB.prepare('DELETE FROM marketing_mail WHERE user_id = ?').bind(userId);

// ── Öffentliche Seiten ──────────────────────────────────────────────────────────

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
  'cache-control': 'no-store',
};

function page(lang: MailLang, title: string, text: string, form?: { action: string; label: string; fields: Record<string, string> }, status = 200): Response {
  const inputs = form ? Object.entries(form.fields).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('') : '';
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title>
<style>body{margin:0;background:#f6f5f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#2b2724}main{max-width:480px;margin:0 auto;padding:48px 24px}h1{font-size:24px}p{font-size:16px;line-height:1.5}button{background:#2b2724;color:#fff;border:0;border-radius:12px;padding:14px 22px;font-size:16px;cursor:pointer;min-height:48px}.brand{font-weight:700;font-size:20px}</style></head>
<body><main><p class="brand">Tuckly</p><h1>${esc(title)}</h1><p>${esc(text)}</p>${form ? `<form method="post" action="${esc(form.action)}">${inputs}<button type="submit">${esc(form.label)}</button></form>` : ''}</main></body></html>`;
  return new Response(html, { status, headers: PAGE_HEADERS });
}

/** Sprache der Seite: aus dem Eintrag, sonst aus dem Browser. */
function browserLang(request: Request): MailLang {
  return mailLang((request.headers.get('accept-language') ?? '').slice(0, 2).toLowerCase());
}

async function formOrQuery(request: Request): Promise<URLSearchParams> {
  const url = new URL(request.url);
  if (request.method !== 'POST') return url.searchParams;
  const text = (await request.text()).slice(0, 2000);
  const form = new URLSearchParams(text);
  // One-Click-Abmeldung (RFC 8058): Parameter stehen in der Adresse, im Körper nur „List-Unsubscribe=One-Click“.
  for (const [k, v] of url.searchParams) if (!form.has(k)) form.set(k, v);
  return form;
}

/** /m/confirm und /m/unsub (ohne Anmeldung). */
export async function marketingPublicRoute(request: Request, env: Env, path: string, method: string): Promise<Response | null> {
  if (method !== 'GET' && method !== 'POST') return null;
  const params = await formOrQuery(request);
  if (path === '/m/confirm') {
    const token = params.get('t') ?? '';
    const row = token.length >= 16 && token.length <= 64 ? await env.DB.prepare("SELECT user_id, lang, created_at FROM marketing_mail WHERE token_hash = ? AND status = 'pending'").bind(await sha256Hex(token)).first<{ user_id: string; lang: string; created_at: number }>() : null;
    const lang = row ? mailLang(row.lang) : browserLang(request);
    const tx = MAIL_TEXTS[lang];
    if (!row || Date.now() - row.created_at > MARKETING_RULES.pendingDays * DAY) return page(lang, tx.pageConfirmTitle, tx.pageInvalid, undefined, 404);
    if (method === 'GET') return page(lang, tx.pageConfirmTitle, tx.pageConfirmText, { action: '/m/confirm', label: tx.confirmButton, fields: { t: token } });
    await env.DB.prepare("UPDATE marketing_mail SET status = 'confirmed', token_hash = NULL, confirmed_at = ?, confirm_ip = ? WHERE user_id = ?")
      .bind(Date.now(), request.headers.get('cf-connecting-ip') ?? null, row.user_id)
      .run();
    await logEvent(env, 'marketing_confirmed', row.user_id, null, 'Double-Opt-in bestätigt');
    return page(lang, tx.pageConfirmedTitle, tx.pageConfirmedText);
  }
  if (path === '/m/unsub') {
    const userId = params.get('u') ?? '';
    const sig = params.get('s') ?? '';
    const valid = /^u_[\w-]{1,40}$/.test(userId) && safeEqual(sig, await hmacHex(env, `unsub:${userId}`));
    const row = valid ? await env.DB.prepare('SELECT lang FROM marketing_mail WHERE user_id = ?').bind(userId).first<{ lang: string }>() : null;
    const lang = row ? mailLang(row.lang) : browserLang(request);
    const tx = MAIL_TEXTS[lang];
    if (!valid) return page(lang, tx.pageUnsubTitle, tx.pageInvalid, undefined, 404);
    if (method === 'GET' && row) return page(lang, tx.pageUnsubTitle, tx.pageUnsubText, { action: '/m/unsub', label: tx.pageUnsubButton, fields: { u: userId, s: sig } });
    if (row) {
      await env.DB.prepare('DELETE FROM marketing_mail WHERE user_id = ?').bind(userId).run();
      await logEvent(env, 'marketing_unsub', userId, null, 'Abgemeldet per Link');
    }
    return page(lang, tx.pageUnsubDoneTitle, tx.pageUnsubDoneText);
  }
  return null;
}

// ── Zeitjob ─────────────────────────────────────────────────────────────────────

interface JobRow {
  user_id: string;
  email: string;
  lang: string;
  last_seen_at: number;
  last_mail_at: number | null;
  mails_sent: number;
  plan: PlanId;
  paid_ended_at: number | null;
}

/** Unbestätigte löschen, fällige Mails verschicken. Gibt die Zahl der verschickten Mails zurück. */
export async function runMarketingMails(env: Env, now = Date.now()): Promise<{ sent: number; removed: number }> {
  const removed = await env.DB.prepare("DELETE FROM marketing_mail WHERE status = 'pending' AND created_at < ?").bind(now - MARKETING_RULES.pendingDays * DAY).run();
  if (!marketingEnabled(env)) return { sent: 0, removed: removed.meta.changes ?? 0 };
  const rows = await env.DB.prepare(
    `SELECT m.user_id, m.email, m.lang, m.last_seen_at, m.last_mail_at, m.mails_sent, u.plan, u.paid_ended_at
     FROM marketing_mail m JOIN users u ON u.id = m.user_id
     WHERE m.status = 'confirmed' AND m.mails_sent < ? AND (m.last_mail_at IS NULL OR m.last_mail_at < ?) AND m.last_seen_at < ?
     ORDER BY m.last_seen_at LIMIT ?`,
  )
    .bind(MARKETING_RULES.maxMails, now - MARKETING_RULES.gapDays * DAY, now - 7 * DAY, JOB_BATCH)
    .all<JobRow>();
  let sent = 0;
  for (const row of rows.results ?? []) {
    const kind = marketingDue({ plan: row.plan, paidEndedAt: row.paid_ended_at, lastSeenAt: row.last_seen_at, lastMailAt: row.last_mail_at, mailsSent: row.mails_sent }, now);
    if (!kind) continue;
    if (!(await sendMarketing(env, row, kind))) continue;
    await env.DB.prepare('UPDATE marketing_mail SET last_mail_at = ?, last_mail_kind = ?, mails_sent = mails_sent + 1 WHERE user_id = ?').bind(now, kind, row.user_id).run();
    await logEvent(env, `marketing_${kind}`, row.user_id, null, 'Werbe-Mail verschickt');
    sent++;
  }
  return { sent, removed: removed.meta.changes ?? 0 };
}

/** Aus dem 15-Minuten-Zeitjob: einmal am Tag. */
export async function runMarketingJobs(env: Env, at = new Date()): Promise<void> {
  if (at.getUTCHours() !== JOB_HOUR_UTC || at.getUTCMinutes() >= 15) return;
  await runMarketingMails(env, at.getTime()).catch((e) => console.error('marketing job', e));
}

/** POST /v1/admin/marketing/run { now? } – Zeitjob von Hand (Tests, Support). */
export async function adminRunMarketing(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const { body } = await readJson<{ now?: unknown }>(request, 200).catch(() => ({ body: {} as { now?: unknown } }));
  const now = typeof body.now === 'number' && Number.isFinite(body.now) ? body.now : Date.now();
  return json(200, await runMarketingMails(env, now));
}

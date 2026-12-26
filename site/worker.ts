// Landingpage tuckly.de: statische Seiten kommen aus site/dist (Workers Assets); hier Warteliste und Besucherzählung.
// Die Tabellen liegen in derselben D1-Datenbank wie das Backend (Migrationen 0012_waitlist.sql, 0020_site_visits.sql).
import { classifyVisit, isBot, berlinDayHour } from './visits';

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Backend (Service-Verbindung): Outfit-Fragen /f/… und Einladungen /i/… ohne App. */
  API?: Fetcher;
  /** Optionaler Zusatz für die IP-Hashes. */
  SITE_IP_SECRET?: string;
  /** "0" schließt die Warteliste (Formular meldet Fehler, nichts wird gespeichert). */
  WAITLIST_ENABLED?: string;
  /** "0" schaltet die Besucherzählung ab. */
  VISITS_ENABLED?: string;
  /** Brevo (Double-Opt-in-Mail). Ohne diese drei Werte wird nur gespeichert, keine Mail verschickt. */
  BREVO_API_KEY?: string;
  BREVO_LIST_ID?: string;
  BREVO_DOI_TEMPLATE_ID?: string;
}

/** Schickt die Bestätigungsmail über Brevo. Erst nach dem Klick landet die Adresse in der Brevo-Liste. */
async function sendDoubleOptIn(env: Env, email: string, origin: string): Promise<void> {
  const list = Number(env.BREVO_LIST_ID);
  const template = Number(env.BREVO_DOI_TEMPLATE_ID);
  if (!env.BREVO_API_KEY || !list || !template) return;
  const res = await fetch('https://api.brevo.com/v3/contacts/doubleOptinConfirmation', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      email,
      includeListIds: [list],
      templateId: template,
      redirectionUrl: `${origin}/warteliste-bestaetigt/`,
    }),
  });
  if (!res.ok) console.error('brevo doi', res.status, (await res.text()).slice(0, 300));
}

/** Version des Einwilligungstexts im Formular (bei Textänderung hochzählen). */
const CONSENT = 'v1-2026-12-13: Ja, schickt mir eine E-Mail, wenn Tuckly verfügbar ist. Abmelden geht jederzeit.';
const MAX_PER_HOUR = 5;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function ipHash(ip: string, secret: string): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const data = new TextEncoder().encode(`${secret}|${day}|${ip}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Zufälliger Schlüssel des Tages (Tabelle site_salt). Ältere Tage werden gelöscht: danach lässt sich kein Hash mehr nachrechnen. */
let saltCache: { day: string; salt: string } | null = null;
async function dailySalt(env: Env, day: string): Promise<string> {
  if (saltCache?.day === day) return saltCache.salt;
  const fresh = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT OR IGNORE INTO site_salt (day, salt) VALUES (?, ?)').bind(day, fresh).run();
  const row = await env.DB.prepare('SELECT salt FROM site_salt WHERE day = ?').bind(day).first<{ salt: string }>();
  await env.DB.prepare('DELETE FROM site_salt WHERE day < ?').bind(day).run();
  saltCache = { day, salt: row?.salt ?? fresh };
  return saltCache.salt;
}

/** Tages-Hash für die Besucherzählung: IP + Browserkennung + Zufallsschlüssel des Tages, gekürzt. Morgen ergibt dieselbe Person einen anderen Wert. */
async function visitorHash(req: Request, env: Env): Promise<string> {
  const ip = req.headers.get('cf-connecting-ip') ?? '';
  const ua = req.headers.get('user-agent') ?? '';
  const { day } = berlinDayHour(Date.now());
  const data = new TextEncoder().encode(`${await dailySalt(env, day)}|${ip}|${ua}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Zählt einen Seitenaufruf (nur Menschen, nur ausgelieferte HTML-Seiten). Fehler bremsen die Seite nie. */
async function countVisit(req: Request, res: Response, env: Env): Promise<void> {
  try {
    if (env.VISITS_ENABLED === '0' || req.method !== 'GET' || res.status !== 200) return;
    if (!(res.headers.get('content-type') ?? '').includes('text/html')) return;
    const ua = req.headers.get('user-agent') ?? '';
    if (isBot(ua, req.headers)) return;
    const url = new URL(req.url);
    const cf = (req as Request & { cf?: IncomingRequestCfProperties }).cf;
    const v = classifyVisit(url, req.headers.get('referer'), ua, req.headers.get('accept-language'));
    const now = Date.now();
    const { day, hour } = berlinDayHour(now);
    await env.DB.prepare(
      `INSERT INTO site_visits (ts, day, hour, visitor, path, source, ref_host, utm_source, utm_medium, utm_campaign,
        country, region, city, device, os, browser, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(now, day, hour, await visitorHash(req, env), v.path, v.source, v.refHost, v.utmSource, v.utmMedium, v.utmCampaign,
        cf?.country ?? null, cf?.region ?? null, cf?.city ?? null, v.device, v.os, v.browser, v.lang)
      .run();
    // Gelegentlich aufräumen: älter als 14 Monate weg.
    if (Math.random() < 0.01) await env.DB.prepare('DELETE FROM site_visits WHERE ts < ?').bind(now - 425 * 86_400_000).run();
  } catch (e) {
    console.error('visit', String(e).slice(0, 200));
  }
}

async function waitlist(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (env.WAITLIST_ENABLED === '0') return json(503, { error: 'closed' });
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(req.url).host) return json(403, { error: 'origin' });
  let body: { email?: unknown; consent?: unknown; website?: unknown; source?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'json' });
  }
  // Honigtopf-Feld: Bots füllen es aus, Menschen sehen es nicht. Antwort wie bei Erfolg.
  if (typeof body.website === 'string' && body.website.trim()) return json(200, { ok: true });
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL.test(email) || email.length > 254) return json(400, { error: 'email' });
  if (body.consent !== true) return json(400, { error: 'consent' });
  const source = typeof body.source === 'string' ? body.source.slice(0, 40) : null;
  const ip = req.headers.get('cf-connecting-ip') ?? '';
  const hash = await ipHash(ip, env.SITE_IP_SECRET ?? 'tuckly-site');
  const now = Date.now();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM waitlist WHERE ip_hash = ? AND created_at > ?')
    .bind(hash, now - 3_600_000)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_PER_HOUR) return json(429, { error: 'rate' });
  // Doppelte Eintragung: still ignorieren (verrät nicht, wer schon auf der Liste steht). Wer sich abgemeldet hatte, steht wieder drauf.
  const visitor = await visitorHash(req, env).catch(() => null);
  const result = await env.DB.prepare(
    `INSERT INTO waitlist (email, created_at, consent, source, ip_hash, visitor) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET unsubscribed_at = NULL, consent = excluded.consent WHERE waitlist.unsubscribed_at IS NOT NULL`,
  )
    .bind(email, now, CONSENT, source, hash, visitor)
    .run();
  // Nur bei neuer (bzw. erneuter) Eintragung eine Bestätigungsmail – sonst ließe sich jemand mit Mails fluten.
  if (result.meta.changes > 0) ctx.waitUntil(sendDoubleOptIn(env, email, new URL(req.url).origin));
  return json(200, { ok: true });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/waitlist') return waitlist(req, env, ctx);
    // Outfit-Fragen und Einladungen: Seiten baut das Backend (server/src/friendsPage.ts). Bewusst ohne Besucherzählung.
    if (env.API && /^\/[fi]\/./.test(url.pathname)) return env.API.fetch(req);
    // Der Ratgeber heißt seit Dezember 2026 Blog: alte Adressen dauerhaft umleiten (Suchmaschinen übernehmen das Ranking).
    if (url.pathname === '/ratgeber' || url.pathname.startsWith('/ratgeber/')) {
      return Response.redirect(`${url.origin}/blog${url.pathname.slice('/ratgeber'.length) || '/'}${url.search}`, 301);
    }
    const res = await env.ASSETS.fetch(req);
    ctx.waitUntil(countVisit(req, res, env));
    return res;
  },
} satisfies ExportedHandler<Env>;

// Landingpage tuckly.de: statische Seiten kommen aus site/dist (Workers Assets); hier nur die Warteliste.
// Die Tabelle liegt in derselben D1-Datenbank wie das Backend (Migration server/migrations/0012_waitlist.sql).

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Optionaler Zusatz für die IP-Hashes. */
  SITE_IP_SECRET?: string;
  /** "0" schließt die Warteliste (Formular meldet Fehler, nichts wird gespeichert). */
  WAITLIST_ENABLED?: string;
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
  const result = await env.DB.prepare(
    `INSERT INTO waitlist (email, created_at, consent, source, ip_hash) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET unsubscribed_at = NULL, consent = excluded.consent WHERE waitlist.unsubscribed_at IS NOT NULL`,
  )
    .bind(email, now, CONSENT, source, hash)
    .run();
  // Nur bei neuer (bzw. erneuter) Eintragung eine Bestätigungsmail – sonst ließe sich jemand mit Mails fluten.
  if (result.meta.changes > 0) ctx.waitUntil(sendDoubleOptIn(env, email, new URL(req.url).origin));
  return json(200, { ok: true });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/waitlist') return waitlist(req, env, ctx);
    // Der Ratgeber heißt seit Dezember 2026 Blog: alte Adressen dauerhaft umleiten (Suchmaschinen übernehmen das Ranking).
    if (url.pathname === '/ratgeber' || url.pathname.startsWith('/ratgeber/')) {
      return Response.redirect(`${url.origin}/blog${url.pathname.slice('/ratgeber'.length) || '/'}${url.search}`, 301);
    }
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;

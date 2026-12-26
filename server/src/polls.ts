import {
  OPTION_LETTERS,
  POLL,
  POLL_INPUT_MESSAGE,
  REFERRAL,
  REFERRAL_ALPHABET,
  REFERRAL_DENIAL_MESSAGE,
  isReferralCodeShape,
  normalizeReferralCode,
  pollExpiresAt,
  pollResults,
  pollTimeLeft,
  referralDenial,
  referralDue,
  referralReadyAt,
  validatePollInput,
  votesLabel,
  type PollOptionInput,
} from '../../src/domain/polls';

import { codeAttemptBrake, type User } from './auth';
import { HttpError, json, randomToken, readJson, safeEqual, sha256, type Env } from './http';
import { activeItems, counter, decrement, grantBonusTryOns, increment } from './quota';

/**
 * Freundinnen-Abstimmung „Welches Outfit?“ und Einladungsbonus.
 *
 * - Ausgeschaltet, bis POLLS_ENABLED = "1" (oder Konto in POLLS_TESTERS): sonst 404, die App zeigt nichts.
 * - Die App lädt die freigestellten Teil-Bilder und ihre Positionen hoch; der Worker zeigt unter /p/<id>
 *   eine leichte Seite (ohne Skript, ohne fremde Quellen) zum Abstimmen. Ohne Foto der Nutzerin, ohne Preise.
 * - Eine Stimme je Browser (Cookie) und höchstens POLL.votesPerIp je Netz; IP-Bremse je Stunde.
 * - Nach 7 Tagen löscht der Zeitjob Bilder und Stimmen; der Endstand bleibt der Erstellerin noch 30 Tage.
 * - Ohne LEGAL_IMPRINT_URL und LEGAL_PRIVACY_URL bleibt alles aus (öffentliche Seiten 503, Status „aus“).
 * - Einladungscode je Konto; Bonus (Extra-Anproben für beide) erst, wenn die Eingeladene genug eigene
 *   Teile hat und ihr Konto einen Tag alt ist, einmal je Gerät; je Einladende höchstens
 *   REFERRAL.maxCreditsPerInviter-mal auf Lebenszeit (Zähler, nicht die – löschbaren – Einladungszeilen).
 */

// ── Schalter ────────────────────────────────────────────────────────────────────

export function pollsEnabledFor(env: Env, userId: string | null): boolean {
  if (env.POLLS_ENABLED === '1') return true;
  if (!userId) return false;
  return (env.POLLS_TESTERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .includes(userId);
}

/** Öffentliche Seiten brauchen echte Links zu Impressum und Datenschutz – ohne sie bleibt die Funktion aus. */
export const legalReady = (env: Env) => !!env.LEGAL_IMPRINT_URL?.trim() && !!env.LEGAL_PRIVACY_URL?.trim();

function gate(env: Env, user: User): void {
  if (!pollsEnabledFor(env, user.id)) throw new HttpError(404, 'polls_disabled', 'Diese Funktion gibt es noch nicht.');
  if (!legalReady(env)) throw new HttpError(503, 'polls_unavailable', 'Abstimmungen sind noch nicht verfügbar.', { reason: 'legal_missing' });
}

/** GET /v1/polls/status – ist die Funktion für dieses Konto an? */
export function pollsStatus(env: Env, user: User): Response {
  const on = pollsEnabledFor(env, user.id);
  const enabled = on && legalReady(env);
  return json(200, {
    enabled,
    referral: enabled,
    appUrl: enabled ? env.APP_URL || null : null,
    ...(on && !enabled ? { reason: 'legal_missing' } : {}),
  });
}

// ── Zeilen ──────────────────────────────────────────────────────────────────────

interface PollRow {
  id: string;
  user_id: string;
  created_at: number;
  expires_at: number;
  question: string;
  options: string;
  image_count: number;
  counts: string | null;
  closed: number;
}

const POLL_COLUMNS = 'id, user_id, created_at, expires_at, question, options, image_count, counts, closed';

const imageKey = (userId: string, pollId: string, n: number) => `${userId}/polls/${pollId}/${n}`;

function publicBase(env: Env, request: Request | null): string {
  const base = env.POLLS_PUBLIC_URL || (request ? new URL(request.url).origin : '');
  return base.replace(/\/+$/, '');
}

const pollUrl = (env: Env, request: Request | null, id: string) => `${publicBase(env, request)}/p/${id}`;

async function loadPoll(env: Env, id: string): Promise<PollRow | null> {
  if (!/^[\w-]{6,24}$/.test(id)) return null;
  return env.DB.prepare(`SELECT ${POLL_COLUMNS} FROM polls WHERE id = ?`).bind(id).first<PollRow>();
}

/** Stimmen je Option (laufend aus den Stimmen, nach Ablauf aus dem gespeicherten Endstand). */
async function countsOf(env: Env, poll: PollRow): Promise<number[]> {
  const n = (JSON.parse(poll.options) as unknown[]).length;
  if (poll.closed && poll.counts) return JSON.parse(poll.counts) as number[];
  const { results } = await env.DB.prepare('SELECT option, COUNT(*) AS n FROM poll_votes WHERE poll_id = ? GROUP BY option').bind(poll.id).all<{ option: number; n: number }>();
  const counts = Array.from({ length: n }, () => 0);
  for (const r of results) if (r.option >= 0 && r.option < n) counts[r.option] = r.n;
  return counts;
}

const isOver = (poll: PollRow, now = Date.now()) => !!poll.closed || poll.expires_at <= now;

/** Zähler „neue Abstimmungen“ je Kalendertag (UTC) in `counters`. */
const POLLS_CREATED = 'pollsCreated';
const createdDay = (now: number) => `day:${new Date(now).toISOString().slice(0, 10)}`;

// ── App: anlegen, ansehen, löschen ──────────────────────────────────────────────

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function decodeImage(raw: unknown): { bytes: Uint8Array; mime: string } {
  const img = (raw ?? {}) as { mime?: unknown; data?: unknown };
  if (typeof img.mime !== 'string' || !IMAGE_TYPES.includes(img.mime) || typeof img.data !== 'string') {
    throw new HttpError(400, 'invalid_request_error', 'Bild fehlt oder hat ein unbekanntes Format.');
  }
  if (img.data.length > Math.ceil((POLL.maxImageBytes * 4) / 3) + 4) throw new HttpError(413, 'request_too_large', 'Ein Bild ist zu groß.');
  let bin: string;
  try {
    bin = atob(img.data);
  } catch {
    throw new HttpError(400, 'invalid_request_error', 'Bild ist beschädigt.');
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // Nur echte Bilder annehmen (Signatur), egal was der Typ behauptet.
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const webp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  const mime = png ? 'image/png' : jpeg ? 'image/jpeg' : webp ? 'image/webp' : null;
  if (!mime) throw new HttpError(400, 'invalid_request_error', 'Bild ist beschädigt.');
  return { bytes, mime };
}

/** POST /v1/polls {question, options, images: [{mime, data}]} – neue Abstimmung. */
export async function createPoll(request: Request, env: Env, user: User): Promise<Response> {
  gate(env, user);
  const { body } = await readJson<{ question?: unknown; options?: unknown; images?: unknown }>(request, Math.ceil(POLL.maxTotalBytes * 1.4) + 64_000);
  if (!Array.isArray(body.images)) throw new HttpError(400, 'invalid_request_error', 'Bilder fehlen.');
  const check = validatePollInput({ question: body.question, options: body.options, imageCount: body.images.length });
  if (!check.ok) throw new HttpError(400, 'invalid_request_error', POLL_INPUT_MESSAGE[check.error], { reason: check.error });
  const images = (body.images as unknown[]).map(decodeImage);
  if (images.reduce((n, i) => n + i.bytes.byteLength, 0) > POLL.maxTotalBytes) throw new HttpError(413, 'request_too_large', 'Die Bilder sind zusammen zu groß.');

  const now = Date.now();
  const usage = await env.DB.prepare('SELECT COUNT(*) AS active FROM polls WHERE user_id = ? AND closed = 0 AND expires_at > ?')
    .bind(user.id, now)
    .first<{ active: number | null }>();
  if ((usage?.active ?? 0) >= POLL.maxActive) {
    throw new HttpError(429, 'poll_limit', `Es laufen schon ${POLL.maxActive} Abstimmungen. Lösche eine oder warte, bis eine endet.`);
  }
  // Neue je Tag über einen Zähler, damit Anlegen und gleich wieder Löschen die Grenze nicht umgeht.
  const day = createdDay(now);
  if (!(await increment(env, user.id, POLLS_CREATED, day, POLL.maxPerDay))) {
    throw new HttpError(429, 'poll_limit', 'Für heute sind es genug Abstimmungen. Morgen geht es weiter.');
  }

  const id = randomToken('', 9);
  try {
    await Promise.all(images.map((img, n) => env.BACKUP.put(imageKey(user.id, id, n), img.bytes, { httpMetadata: { contentType: img.mime } })));
    const expiresAt = pollExpiresAt(now);
    await env.DB.prepare(`INSERT INTO polls (id, user_id, created_at, expires_at, question, options, image_count) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, user.id, now, expiresAt, check.value.question, JSON.stringify(check.value.options), images.length)
      .run();
    return json(201, { id, url: pollUrl(env, request, id), expiresAt });
  } catch (e) {
    // Nichts angelegt: der Versuch zählt nicht.
    await decrement(env, user.id, POLLS_CREATED, day);
    throw e;
  }
}

function pollOut(env: Env, request: Request, poll: PollRow, counts: number[]) {
  const options = JSON.parse(poll.options) as PollOptionInput[];
  return {
    id: poll.id,
    url: pollUrl(env, request, poll.id),
    question: poll.question,
    createdAt: poll.created_at,
    expiresAt: poll.expires_at,
    closed: isOver(poll),
    total: counts.reduce((a, b) => a + b, 0),
    options: options.map((o, i) => ({ title: o.title, garmentIds: o.garmentIds, votes: counts[i] ?? 0 })),
  };
}

/** GET /v1/polls – eigene Abstimmungen (neueste zuerst). */
export async function listPolls(request: Request, env: Env, user: User): Promise<Response> {
  gate(env, user);
  const { results } = await env.DB.prepare(`SELECT ${POLL_COLUMNS} FROM polls WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`).bind(user.id).all<PollRow>();
  const polls = await Promise.all(results.map(async (p) => pollOut(env, request, p, await countsOf(env, p))));
  return json(200, { polls });
}

async function ownPoll(env: Env, user: User, id: string): Promise<PollRow> {
  gate(env, user);
  const poll = await loadPoll(env, id);
  if (!poll || poll.user_id !== user.id) throw new HttpError(404, 'not_found_error', 'Diese Abstimmung gibt es nicht mehr.');
  return poll;
}

/** GET /v1/polls/<id> – Ergebnis (nur für die Erstellerin). */
export async function getPoll(request: Request, env: Env, user: User, id: string): Promise<Response> {
  const poll = await ownPoll(env, user, id);
  return json(200, { poll: pollOut(env, request, poll, await countsOf(env, poll)) });
}

async function removePollImages(env: Env, poll: Pick<PollRow, 'id' | 'user_id' | 'image_count'>): Promise<void> {
  const keys = Array.from({ length: poll.image_count }, (_, n) => imageKey(poll.user_id, poll.id, n));
  if (keys.length) await env.BACKUP.delete(keys);
}

/** DELETE /v1/polls/<id> – sofort löschen (Bilder, Stimmen, Zeile). */
export async function deletePoll(env: Env, user: User, id: string): Promise<Response> {
  const poll = await ownPoll(env, user, id);
  await removePollImages(env, poll);
  await env.DB.batch([env.DB.prepare('DELETE FROM poll_votes WHERE poll_id = ?').bind(id), env.DB.prepare('DELETE FROM polls WHERE id = ?').bind(id)]);
  return json(200, { deleted: true });
}

/** Zeitjob: abgelaufene Abstimmungen schließen (Bilder und Stimmen weg) und alte Endstände entfernen. */
export async function runPollJobs(env: Env, now = Date.now()): Promise<{ closed: number; removed: number }> {
  const { results } = await env.DB.prepare(`SELECT ${POLL_COLUMNS} FROM polls WHERE closed = 0 AND expires_at <= ? LIMIT 100`).bind(now).all<PollRow>();
  for (const poll of results) {
    const counts = await countsOf(env, poll);
    await removePollImages(env, poll);
    await env.DB.batch([
      env.DB.prepare('UPDATE polls SET closed = 1, counts = ? WHERE id = ?').bind(JSON.stringify(counts), poll.id),
      env.DB.prepare('DELETE FROM poll_votes WHERE poll_id = ?').bind(poll.id),
    ]);
  }
  const removed = await env.DB.prepare('DELETE FROM polls WHERE closed = 1 AND expires_at <= ?').bind(now - POLL.keepResultsDays * 86_400_000).run();
  // Tageszähler älter als zwei Tage braucht niemand mehr.
  await env.DB.prepare('DELETE FROM counters WHERE key = ? AND period < ?').bind(POLLS_CREATED, createdDay(now - 2 * 86_400_000)).run();
  return { closed: results.length, removed: removed.meta.changes ?? 0 };
}

/** POST /v1/admin/polls/run {now?} – Zeitjob von Hand (Tests, Support); nur mit ADMIN_TOKEN. */
export async function adminRunPollJobs(request: Request, env: Env): Promise<Response> {
  const given = request.headers.get('authorization') ?? '';
  if (!env.ADMIN_TOKEN || !safeEqual(given, `Bearer ${env.ADMIN_TOKEN}`)) throw new HttpError(401, 'authentication_error', 'Nicht erlaubt.');
  const { body } = await readJson<{ now?: number }>(request, 1000).catch(() => ({ body: {} as { now?: number } }));
  return json(200, await runPollJobs(env, typeof body.now === 'number' ? body.now : Date.now()));
}

/** Konto löschen: Abstimmungen und Einladungen des Kontos (Bilder entfernt deleteAccount über das R2-Präfix). */
export function deleteAccountStatements(env: Env, userId: string): D1PreparedStatement[] {
  return [
    env.DB.prepare('DELETE FROM poll_votes WHERE poll_id IN (SELECT id FROM polls WHERE user_id = ?)').bind(userId),
    env.DB.prepare('DELETE FROM polls WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM referral_codes WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM referrals WHERE invitee_id = ?').bind(userId),
  ];
}

// ── Öffentliche Seite ───────────────────────────────────────────────────────────

const PAGE_HEADERS: Record<string, string> = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
};

const COOKIE = 'ksv';

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function cookieOf(request: Request): string | null {
  const raw = request.headers.get('cookie') ?? '';
  const match = raw.match(/(?:^|;\s*)ksv=([\w-]{16,64})/);
  return match ? match[1] : null;
}

const voterHash = (pollId: string, voter: string) => sha256(`vote:${pollId}:${voter}`);

/** HMAC-SHA-256 mit geheimem Zusatz: IP-Hashes lassen sich ohne das Secret nicht durchprobieren. */
export async function pepperedHash(env: Env, text: string): Promise<string> {
  const secret = env.POLL_IP_SECRET || env.ANTHROPIC_API_KEY || '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`polls:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const ipHash = (env: Env, request: Request, pollId: string) => pepperedHash(env, `pollip:${pollId}:${request.headers.get('cf-connecting-ip') ?? 'local'}`);

/** Bereits abgestimmt? Liefert die gewählte Option. */
async function myVote(env: Env, request: Request, pollId: string): Promise<number | null> {
  const voter = cookieOf(request);
  if (!voter) return null;
  const row = await env.DB.prepare('SELECT option FROM poll_votes WHERE poll_id = ? AND voter_hash = ?').bind(pollId, await voterHash(pollId, voter)).first<{ option: number }>();
  return row ? row.option : null;
}

const STYLE = `
:root{--bg:#F6F5F2;--card:#fff;--tile:#F3F2EE;--text:#141414;--muted:#6B6A66;--faint:#A6A49F;--border:#E8E6E1;--accent:#141414;--hl:#8A6A3F;--hlbg:#F3EDE3;--like:#2F6B4A}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%}
body{background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,"Segoe UI","Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased;min-height:100vh}
.wrap{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;max-width:720px;margin:0 auto;padding:max(20px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(28px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
.wrap.wide{max-width:1040px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:28px}
.brand{font:600 11px/1 system-ui,-apple-system,sans-serif;letter-spacing:.22em;text-transform:uppercase}
.pill{font-size:12px;color:var(--hl);background:var(--hlbg);border-radius:999px;padding:6px 12px;white-space:nowrap}
.kicker{font:600 11px/1.2 system-ui,-apple-system,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--hl);margin-bottom:8px}
h1{font-family:"DM Serif Display","Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;font-weight:400;font-size:clamp(28px,7.4vw,40px);line-height:1.12;letter-spacing:-.01em;overflow-wrap:anywhere}
.lead{color:var(--muted);margin:10px 0 22px;max-width:34em}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@media(max-width:759px){.grid.n3>:last-child{grid-column:1/-1;justify-self:center;width:calc(50% - 6px)}}
@media(min-width:760px){.grid.n3{grid-template-columns:repeat(3,minmax(0,1fr))}.grid.n4{grid-template-columns:repeat(4,minmax(0,1fr))}.grid{gap:18px}}
.card{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--border);border-radius:16px;overflow:hidden;text-align:left;font:inherit;color:inherit;width:100%;box-shadow:0 1px 3px rgba(20,20,20,.06)}
button.card{cursor:pointer;transition:transform .12s ease,box-shadow .12s ease;-webkit-tap-highlight-color:transparent}
button.card:hover{box-shadow:0 8px 24px rgba(20,20,20,.10)}
button.card:active{transform:scale(.98)}
button.card:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.tile{position:relative;aspect-ratio:3/4;background:var(--tile)}
.tile img{position:absolute;object-fit:contain;display:block}
.letter{position:absolute;top:10px;left:10px;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.92);display:flex;align-items:center;justify-content:center;font:600 13px/1 system-ui,-apple-system,sans-serif;box-shadow:0 1px 3px rgba(20,20,20,.12)}
.meta{padding:12px 12px 0;flex:1}
.title{font-weight:600;font-size:14px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cta{margin:12px;min-height:44px;border-radius:999px;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:14px;letter-spacing:.01em}
.res{padding:10px 12px 14px}
.bar{height:6px;border-radius:999px;background:var(--tile);overflow:hidden;margin:8px 0 8px}
.bar i{display:block;height:100%;background:var(--faint);border-radius:999px}
.lead-opt .bar i{background:var(--accent)}
.nums{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.pct{font-family:"DM Serif Display","Iowan Old Style",Palatino,Georgia,serif;font-size:24px;line-height:1}
.cnt{font-size:12px;color:var(--muted)}
.mine{position:absolute;top:10px;right:10px;background:var(--like);color:#fff;font-size:11px;font-weight:600;border-radius:999px;padding:5px 9px;letter-spacing:.02em}
.mine-card{border-color:var(--like);box-shadow:0 0 0 1px var(--like)}
.note{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px 16px;margin:0 0 18px;font-size:14px}
.trust{margin:28px 0 22px;padding-top:18px;border-top:1px solid var(--border);color:var(--muted);font-size:13px;display:grid;gap:6px}
.trust b{color:var(--text);font-weight:600}
footer{margin-top:auto;padding-top:22px;display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:var(--faint)}
footer a{color:var(--muted);text-decoration:none;padding:12px 0;margin:-12px 0}
footer a:hover{text-decoration:underline}
.again{margin-top:18px;text-align:center;font-size:14px}
.again a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;color:var(--text);text-decoration:underline;text-underline-offset:3px}
.center{text-align:center;padding:12vh 0 32px}
.center .lead{margin-left:auto;margin-right:auto}
.mark{width:56px;height:56px;border-radius:50%;background:var(--hlbg);color:var(--hl);display:flex;align-items:center;justify-content:center;margin:0 auto 18px;font-family:Georgia,serif;font-size:26px}
`;

/** Nur echte Links (legalReady); ohne sie gibt es keine öffentliche Abstimmungsseite. */
function legalLinks(env: Env): string {
  if (!legalReady(env)) return '';
  return `<a href="${esc(env.LEGAL_IMPRINT_URL!.trim())}" rel="noopener">Impressum</a><a href="${esc(env.LEGAL_PRIVACY_URL!.trim())}" rel="noopener">Datenschutz</a>`;
}

function page(env: Env, opts: { title: string; body: string; wide?: boolean; head?: string; status?: number; headers?: Record<string, string> }): Response {
  const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#F6F5F2"><meta name="robots" content="noindex,nofollow">
<title>${esc(opts.title)}</title>${opts.head ?? ''}
<style>${STYLE}</style></head>
<body><main class="wrap${opts.wide ? ' wide' : ''}">
${opts.body}
<footer><span>Tuckly</span>${legalLinks(env)}</footer>
</main></body></html>`;
  return new Response(html, { status: opts.status ?? 200, headers: { ...PAGE_HEADERS, ...(opts.headers ?? {}) } });
}

function messagePage(env: Env, status: number, title: string, text: string, mark = '–'): Response {
  return page(env, {
    status,
    title,
    body: `<header class="top"><span class="brand">Tuckly</span></header><div class="center"><div class="mark" aria-hidden="true">${mark}</div><h1>${esc(title)}</h1><p class="lead">${esc(text)}</p></div>`,
  });
}

/** Funktion an, aber Impressum/Datenschutz fehlen noch: freundlich vertrösten statt Seite ohne Pflichtangaben. */
const unavailablePage = (env: Env) =>
  messagePage(env, 503, 'Noch nicht verfügbar', 'Abstimmungen gibt es hier bald. Schau gern später noch einmal vorbei.', '…');

const goneTitle = 'Diese Abstimmung ist beendet';
const goneText = 'Abstimmungen laufen sieben Tage, danach werden Bilder und Stimmen gelöscht. Danke, dass du vorbeischaust!';
const missingTitle = 'Abstimmung nicht gefunden';
const missingText = 'Vielleicht wurde sie schon gelöscht, oder im Link fehlt ein Zeichen. Frag am besten kurz nach.';

/** Öffentliche Abstimmung laden; liefert sonst die passende Hinweisseite. */
async function publicPoll(env: Env, id: string): Promise<PollRow | Response> {
  const poll = await loadPoll(env, id);
  if (!poll || !pollsEnabledFor(env, poll.user_id)) return messagePage(env, 404, missingTitle, missingText, '?');
  if (!legalReady(env)) return unavailablePage(env);
  if (isOver(poll)) return messagePage(env, 410, goneTitle, goneText, '♡');
  return poll;
}

function collage(poll: PollRow, option: PollOptionInput, letter: string, badge = ''): string {
  const imgs = option.slots
    .map(
      (s) =>
        `<img src="/p/${poll.id}/img/${s.img}" alt="" loading="lazy" decoding="async" style="left:${s.left}%;top:${s.top}%;width:${s.width}%;height:${s.height}%">`,
    )
    .join('');
  return `<div class="tile">${imgs}<span class="letter" aria-hidden="true">${letter}</span>${badge}</div>`;
}

/** GET /p/<id> – Seite zum Abstimmen bzw. (nach der eigenen Stimme) Ergebnis. */
export async function pollPage(request: Request, env: Env, id: string): Promise<Response> {
  const poll = await publicPoll(env, id);
  if (poll instanceof Response) return poll;
  const options = JSON.parse(poll.options) as PollOptionInput[];
  const mine = await myVote(env, request, poll.id);
  const url = new URL(request.url);
  // „Stimme ändern“: dieselbe Auswahl wie beim ersten Mal, die bisherige Wahl ist markiert.
  const changing = mine !== null && url.searchParams.get('aendern') === '1';
  const notice = url.searchParams.get('e') === 'limit' ? '<p class="note" role="status">Aus diesem Netz wurde schon sehr oft abgestimmt. Danke trotzdem!</p>' : '';
  const n = options.length;
  const left = pollTimeLeft(poll.expires_at);
  const head = `
<meta property="og:title" content="${esc(poll.question)}">
<meta property="og:description" content="Tipp auf deinen Favoriten – ohne App, ohne Anmeldung.">`;

  let main: string;
  if (mine === null || changing) {
    const cards = options
      .map((o, i) => {
        const letter = OPTION_LETTERS[i];
        const own = changing && i === mine;
        return `<button class="card${own ? ' mine-card' : ''}" type="submit" name="option" value="${i}" aria-label="Für Outfit ${letter} stimmen: ${esc(o.title)}${own ? ' (bisher deine Wahl)' : ''}">${collage(poll, o, letter, own ? '<span class="mine">Bisher</span>' : '')}<div class="meta"><span class="title">${esc(o.title)}</span></div><span class="cta" aria-hidden="true">Für ${letter} stimmen</span></button>`;
      })
      .join('');
    main = `<p class="kicker">${changing ? 'Stimme ändern' : 'Deine Meinung zählt'}</p>
<h1>${esc(poll.question)}</h1>
<p class="lead">${changing ? 'Tipp auf dein neues Lieblings-Outfit. Deine Stimme zählt weiter nur einmal.' : 'Tipp auf das Outfit, das dir am besten gefällt. Danach siehst du, wie die anderen abgestimmt haben.'}</p>
${notice}<form method="post" action="/p/${poll.id}/vote" class="grid n${n}">${cards}</form>${changing ? `<p class="again"><a href="/p/${poll.id}">Abbrechen</a></p>` : ''}`;
  } else {
    const r = pollResults(await countsOf(env, poll));
    const cards = options
      .map((o, i) => {
        const letter = OPTION_LETTERS[i];
        const lead = r.leaders.includes(i);
        const own = i === mine;
        return `<div class="card${lead ? ' lead-opt' : ''}${own ? ' mine-card' : ''}">${collage(poll, o, letter, own ? '<span class="mine">Deine Wahl</span>' : '')}<div class="meta"><span class="title">${esc(o.title)}</span></div><div class="res"><div class="bar" role="img" aria-label="${r.percents[i]} Prozent"><i style="width:${r.percents[i]}%"></i></div><div class="nums"><span class="pct">${r.percents[i]} %</span><span class="cnt">${votesLabel(r.counts[i])}</span></div></div></div>`;
      })
      .join('');
    main = `<p class="kicker">Danke für deine Stimme</p>
<h1>${esc(poll.question)}</h1>
<p class="lead">${votesLabel(r.total)} bisher. Das Ergebnis sieht auch die Person, die gefragt hat – deinen Namen nicht.</p>
${notice}<div class="grid n${n}">${cards}</div>
<p class="again"><a href="/p/${poll.id}?aendern=1">Stimme ändern</a></p>`;
  }

  const body = `<header class="top"><span class="brand">Tuckly</span><span class="pill">${esc(left === 'beendet' ? left : `Läuft ${left}`)}</span></header>
${main}
<section class="trust" aria-label="Datenschutz">
<span><b>Anonym.</b> Wir speichern keine Namen. Ein Cookie merkt sich nur, dass du hier schon abgestimmt hast.</span>
<span><b>Nach 7 Tagen gelöscht.</b> Bilder und Stimmen verschwinden dann automatisch.</span>
</section>`;
  return page(env, { title: `${poll.question} – Abstimmung`, body, wide: n > 2, head });
}

/** GET /p/<id>/img/<n> – Teil-Bild einer laufenden Abstimmung. */
export async function pollImage(env: Env, id: string, n: number): Promise<Response> {
  const poll = await loadPoll(env, id);
  if (!poll || !pollsEnabledFor(env, poll.user_id) || !legalReady(env) || isOver(poll) || n < 0 || n >= poll.image_count) {
    return new Response('Nicht gefunden', { status: 404 });
  }
  const object = await env.BACKUP.get(imageKey(poll.user_id, poll.id, n));
  if (!object) return new Response('Nicht gefunden', { status: 404 });
  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType ?? 'image/png',
      'cache-control': 'private, max-age=600',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
      'cross-origin-resource-policy': 'cross-origin',
    },
  });
}

/** IP-Bremse für Stimmen (alle Abstimmungen, je Stunde), wie bei den Code-Eingaben. */
async function voteBrake(request: Request, env: Env): Promise<boolean> {
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return true;
  const hour = new Date().toISOString().slice(0, 13);
  const row = await env.DB.prepare(
    `INSERT INTO signups (ip_hash, day, count) VALUES (?1, ?2, 1)
     ON CONFLICT (ip_hash, day) DO UPDATE SET count = count + 1 RETURNING count`,
  )
    .bind(await pepperedHash(env, `vote:${hour}:${ip}`), `vote:${hour}`)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= POLL.votesPerIpHour;
}

type VoteResult = 'ok' | 'already' | 'changed' | 'limit';

/**
 * POST /p/<id>/vote – Formular (option=<n>, Antwort: zurück zur Seite) oder JSON ({option}, Antwort: Ergebnis).
 * Eine Stimme je Browser (mit demselben Cookie lässt sie sich ändern); höchstens POLL.votesPerIp je Netz und
 * Abstimmung. Bei „limit“ gibt es keine Zahlen (sonst ließe sich das Ergebnis ohne Stimme ablesen).
 */
export async function pollVote(request: Request, env: Env, id: string): Promise<Response> {
  const wantsJson = (request.headers.get('content-type') ?? '').includes('application/json');
  const poll = await loadPoll(env, id);
  if (!poll || !pollsEnabledFor(env, poll.user_id)) {
    return wantsJson ? json(404, { type: 'error', error: { type: 'not_found_error', message: missingTitle } }) : messagePage(env, 404, missingTitle, missingText, '?');
  }
  if (!legalReady(env)) {
    return wantsJson ? json(503, { type: 'error', error: { type: 'polls_unavailable', message: 'Abstimmungen sind noch nicht verfügbar.' } }) : unavailablePage(env);
  }
  if (isOver(poll)) return wantsJson ? json(410, { type: 'error', error: { type: 'poll_closed', message: goneTitle } }) : messagePage(env, 410, goneTitle, goneText, '♡');

  const raw = (await request.text().catch(() => '')).slice(0, 200);
  let option: number;
  if (wantsJson) {
    try {
      option = Number((JSON.parse(raw) as { option?: unknown }).option);
    } catch {
      option = Number.NaN;
    }
  } else {
    option = Number(new URLSearchParams(raw).get('option'));
  }
  const count = (JSON.parse(poll.options) as unknown[]).length;
  if (!Number.isInteger(option) || option < 0 || option >= count) {
    return wantsJson ? json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Ungültige Auswahl.' } }) : Response.redirect(new URL(`/p/${id}`, request.url).toString(), 303);
  }

  let voter = cookieOf(request);
  const fresh = !voter;
  voter ??= randomToken('', 18);
  const vHash = await voterHash(poll.id, voter);
  const iHash = await ipHash(env, request, poll.id);

  let result: VoteResult;
  const existing = await env.DB.prepare('SELECT option FROM poll_votes WHERE poll_id = ? AND voter_hash = ?').bind(poll.id, vHash).first<{ option: number }>();
  if (existing && existing.option === option) result = 'already';
  else if (existing && !(await voteBrake(request, env))) result = 'limit';
  else if (existing) {
    // Meinung geändert: dieselbe Stimme, andere Option (zählt nicht doppelt, keine neue Netz-Stimme).
    await env.DB.prepare('UPDATE poll_votes SET option = ?, at = ? WHERE poll_id = ? AND voter_hash = ?').bind(option, Date.now(), poll.id, vHash).run();
    result = 'changed';
  } else {
    const fromIp = await env.DB.prepare('SELECT COUNT(*) AS n FROM poll_votes WHERE poll_id = ? AND ip_hash = ?').bind(poll.id, iHash).first<{ n: number }>();
    if ((fromIp?.n ?? 0) >= POLL.votesPerIp || !(await voteBrake(request, env))) result = 'limit';
    else {
      await env.DB.prepare('INSERT OR IGNORE INTO poll_votes (poll_id, voter_hash, ip_hash, option, at) VALUES (?, ?, ?, ?, ?)')
        .bind(poll.id, vHash, iHash, option, Date.now())
        .run();
      result = 'ok';
    }
  }

  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  const cookie = `${COOKIE}=${voter}; Path=/p/; Max-Age=${(POLL.ttlDays + 1) * 86_400}; HttpOnly; SameSite=Lax${secure}`;
  const headers: Record<string, string> = result === 'limit' && fresh ? {} : { 'set-cookie': cookie };
  if (wantsJson) {
    if (result === 'limit') return json(429, { result }, headers);
    const r = pollResults(await countsOf(env, poll));
    return json(200, { result, counts: r.counts, total: r.total }, headers);
  }
  const target = `/p/${id}${result === 'limit' ? '?e=limit' : ''}`;
  return new Response(null, { status: 303, headers: { location: target, 'cache-control': 'no-store', ...headers } });
}

// ── Einladungsbonus ─────────────────────────────────────────────────────────────

function referralCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(REFERRAL.codeLength));
  return [...bytes].map((b) => REFERRAL_ALPHABET[b % REFERRAL_ALPHABET.length]).join('');
}

async function ensureCode(env: Env, user: User): Promise<string> {
  const known = await env.DB.prepare('SELECT code FROM referral_codes WHERE user_id = ?').bind(user.id).first<{ code: string }>();
  if (known) return known.code;
  for (let i = 0; i < 5; i++) {
    const code = referralCode();
    const res = await env.DB.prepare('INSERT OR IGNORE INTO referral_codes (user_id, code, created_at) VALUES (?, ?, ?)').bind(user.id, code, Date.now()).run();
    if (res.meta.changes) return code;
    const again = await env.DB.prepare('SELECT code FROM referral_codes WHERE user_id = ?').bind(user.id).first<{ code: string }>();
    if (again) return again.code;
  }
  throw new HttpError(500, 'api_error', 'Code konnte nicht erstellt werden. Bitte später erneut versuchen.');
}

/** Gutschriften der Einladenden auf Lebenszeit (counters, Periode „lifetime“). Bleibt, auch wenn Eingeladene ihr Konto löschen. */
const REFERRAL_CREDITS = 'referralCredits';

/**
 * Bonus gutschreiben, sobald die Eingeladene genug eigene Teile hat und ihr Konto mindestens
 * REFERRAL.minAccountAgeHours alt ist (einmal). Die Einladende bekommt höchstens REFERRAL.maxCreditsPerInviter
 * Gutschriften auf Lebenszeit – gezählt im Zähler, nicht an den Einladungszeilen (die beim Löschen der
 * Eingeladenen verschwinden). Läuft beim Abruf von /v1/me und /v1/referral, also auch Tage später.
 */
export async function settleReferral(env: Env, user: User): Promise<void> {
  if (!pollsEnabledFor(env, user.id) || !legalReady(env)) return;
  const row = await env.DB.prepare('SELECT inviter_id, credited_at FROM referrals WHERE invitee_id = ?').bind(user.id).first<{ inviter_id: string; credited_at: number | null }>();
  if (!row || row.credited_at) return;
  if (!referralDue({ garments: await activeItems(env, user.id), credited: false, inviteeCreatedAt: user.createdAt })) return;
  const res = await env.DB.prepare('UPDATE referrals SET credited_at = ? WHERE invitee_id = ? AND credited_at IS NULL').bind(Date.now(), user.id).run();
  if (!res.meta.changes) return;
  await grantBonusTryOns(env, user.id, REFERRAL.bonusTryOns);
  const present = await env.DB.prepare('SELECT 1 AS x FROM users WHERE id = ?').bind(row.inviter_id).first();
  if (present && (await increment(env, row.inviter_id, REFERRAL_CREDITS, 'lifetime', REFERRAL.maxCreditsPerInviter))) {
    await grantBonusTryOns(env, row.inviter_id, REFERRAL.bonusTryOns);
  }
}

async function referralOut(env: Env, user: User): Promise<Record<string, unknown>> {
  const code = await ensureCode(env, user);
  const stats = await env.DB.prepare(
    `SELECT SUM(CASE WHEN credited_at IS NOT NULL THEN 1 ELSE 0 END) AS credited, SUM(CASE WHEN credited_at IS NULL THEN 1 ELSE 0 END) AS pending
     FROM referrals WHERE inviter_id = ?`,
  )
    .bind(user.id)
    .first<{ credited: number | null; pending: number | null }>();
  const own = await env.DB.prepare('SELECT credited_at FROM referrals WHERE invitee_id = ?').bind(user.id).first<{ credited_at: number | null }>();
  const garments = own && !own.credited_at ? await activeItems(env, user.id) : 0;
  const inWindow = Date.now() - user.createdAt <= REFERRAL.redeemWindowDays * 86_400_000;
  const credits = await counter(env, user.id, REFERRAL_CREDITS, 'lifetime');
  return {
    code,
    bonusTryOns: REFERRAL.bonusTryOns,
    minGarments: REFERRAL.minGarments,
    invited: stats?.credited ?? 0,
    pendingInvites: stats?.pending ?? 0,
    /** Eigene Gutschriften erreicht: weitere Einladungen bringen der Freundin noch den Bonus, mir nicht mehr. */
    maxCredits: REFERRAL.maxCreditsPerInviter,
    capReached: credits >= REFERRAL.maxCreditsPerInviter,
    redeemed: own
      ? { status: own.credited_at ? 'credited' : 'pending', garments, ...(own.credited_at ? {} : { readyAt: referralReadyAt(user.createdAt) }) }
      : null,
    canRedeem: !own && inWindow,
    appUrl: env.APP_URL || null,
    // Eingeladene: 1 Monat Plus gratis über das Einladungs-Angebot im Store (Google: Angebot mit Tag „einladung“,
    // Apple: Angebotscode). Die App zeigt es nur, solange noch nichts bezahlt wurde und der Store es anbietet.
    giftMonth: env.REFERRAL_GIFT_MONTH === '1',
    inviteOffer: own ? { iosCode: env.INVITE_OFFER_CODE_IOS || null, appleAppId: env.APPLE_APP_ID || null } : null,
  };
}

/** GET /v1/referral – eigener Code, Stand der Einladungen, eingelöster Code. */
export async function referralInfo(env: Env, user: User): Promise<Response> {
  gate(env, user);
  await settleReferral(env, user);
  return json(200, await referralOut(env, user));
}

/** POST /v1/referral/redeem {code} – Einladungscode einlösen (einmal je Konto und Gerät). */
export async function redeemReferral(request: Request, env: Env, user: User): Promise<Response> {
  gate(env, user);
  await codeAttemptBrake(request, env);
  const { body } = await readJson<{ code?: unknown }>(request, 1000);
  const code = normalizeReferralCode(body.code);
  const unknown = new HttpError(404, 'referral_unknown', 'Diesen Code gibt es nicht. Bitte noch einmal prüfen.');
  if (!isReferralCodeShape(code)) throw unknown;
  const owner = await env.DB.prepare(
    `SELECT c.user_id, u.device_hash FROM referral_codes c JOIN users u ON u.id = c.user_id WHERE c.code = ?`,
  )
    .bind(code)
    .first<{ user_id: string; device_hash: string | null }>();
  if (!owner) throw unknown;
  const me = await env.DB.prepare('SELECT device_hash FROM users WHERE id = ?').bind(user.id).first<{ device_hash: string | null }>();
  const device = me?.device_hash ?? null;
  const [already, used] = await Promise.all([
    env.DB.prepare('SELECT 1 AS x FROM referrals WHERE invitee_id = ?').bind(user.id).first(),
    device ? env.DB.prepare('SELECT 1 AS x FROM referral_devices WHERE hash = ?').bind(device).first() : Promise.resolve(null),
  ]);
  const denial = referralDenial({
    inviterId: owner.user_id,
    inviteeId: user.id,
    inviteeCreatedAt: user.createdAt,
    alreadyRedeemed: !!already,
    inviteeDevice: device,
    inviterDevice: owner.device_hash,
    deviceUsed: !!used,
  });
  if (denial) throw new HttpError(409, `referral_${denial}`, REFERRAL_DENIAL_MESSAGE[denial], { reason: denial });
  const now = Date.now();
  const claim = await env.DB.prepare('INSERT OR IGNORE INTO referral_devices (hash, at) VALUES (?, ?)').bind(device, now).run();
  if (!claim.meta.changes) throw new HttpError(409, 'referral_device_used', REFERRAL_DENIAL_MESSAGE.device_used, { reason: 'device_used' });
  await env.DB.prepare('INSERT INTO referrals (invitee_id, inviter_id, created_at) VALUES (?, ?, ?)').bind(user.id, owner.user_id, now).run();
  await settleReferral(env, user);
  return json(200, await referralOut(env, user));
}

/** Routen unter /v1/polls und /v1/referral (angemeldet). */
export function pollsApiRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response> | Response | null {
  if (method === 'GET' && path === '/v1/polls/status') return pollsStatus(env, user);
  if (path === '/v1/polls') {
    if (method === 'GET') return listPolls(request, env, user);
    if (method === 'POST') return createPoll(request, env, user);
  }
  const one = path.match(/^\/v1\/polls\/([\w-]{6,24})$/);
  if (one && method === 'GET') return getPoll(request, env, user, one[1]);
  if (one && method === 'DELETE') return deletePoll(env, user, one[1]);
  if (method === 'GET' && path === '/v1/referral') return referralInfo(env, user);
  if (method === 'POST' && path === '/v1/referral/redeem') return redeemReferral(request, env, user);
  return null;
}

/** Öffentliche Routen /p/<id>, /p/<id>/img/<n>, /p/<id>/vote (ohne Anmeldung). */
export function pollsPublicRoute(request: Request, env: Env, path: string, method: string): Promise<Response> | null {
  const m = path.match(/^\/p\/([\w-]{1,32})(?:\/(vote|img\/(\d{1,2})))?\/?$/);
  if (!m) return null;
  const [, id, sub, n] = m;
  if (!sub && (method === 'GET' || method === 'HEAD')) return pollPage(request, env, id);
  if (sub === 'vote' && method === 'POST') return pollVote(request, env, id);
  if (n !== undefined && method === 'GET') return pollImage(env, id, Number(n));
  return null;
}

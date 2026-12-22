// Postet freigegebene Beiträge aus beitraege.json zur geplanten Zeit auf Instagram (@tuckly.de).
// Offizielle Schnittstelle „Instagram API mit Instagram-Login“ (graph.instagram.com). Sie kennt keinen Zeitplan,
// deshalb läuft dieser Worker alle 5 Minuten. Ein Beitrag wandert über mehrere Läufe: anlegen → verarbeiten → posten → live.
import beitraege from './beitraege.json';
import { berlinDay, checkQueue, containerFields, duePosts, type Post, type Queue } from './queue';

interface Env {
  DB: D1Database;
  /** Zugang aus dem Meta-Dashboard (60 Tage gültig). Der Worker verlängert ihn selbst und legt ihn verschlüsselt in D1 ab. */
  INSTAGRAM_TOKEN?: string;
  ADMIN_TOKEN?: string;
  ALERT_WEBHOOK_URL?: string;
  GRAPH_URL: string;
  /** Nur Tests: ersetzt beitraege.json. */
  TEST_QUEUE?: string;
}

interface Row {
  id: string;
  state: string;
  container: string | null;
  attempts: number;
  updated_at: number;
}

const DAY = 86_400_000;
const MAX_ATTEMPTS = 3;
/** So lange darf Instagram ein Video verarbeiten, bevor neu angelegt wird. */
const PROCESSING_LIMIT = 60 * 60_000;

class GraphError extends Error {}

/** Fehlertexte ohne Zugang: Meta wiederholt in Meldungen teils die Anfrage. */
const safe = (text: string) => text.replace(/(access_token=)[^&\s"]+/g, '$1…').replace(/\bIG[A-Za-z0-9_-]{20,}/g, '…').slice(0, 300);

async function graph<T>(env: Env, token: string, path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${env.GRAPH_URL}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: { message?: string; code?: number } }) | null;
  if (!res.ok || !data || data.error) throw new GraphError(safe(`${res.status} ${data?.error?.code ?? ''} ${data?.error?.message ?? 'keine Antwort'}`));
  return data;
}

async function alert(env: Env, text: string): Promise<void> {
  console.error(text);
  if (!env.ALERT_WEBHOOK_URL) return;
  await fetch(env.ALERT_WEBHOOK_URL, { method: 'POST', body: `Tuckly Instagram: ${text}` }).catch(() => undefined);
}

// ── Zugang ──────────────────────────────────────────────────────────────────

const bytes = (s: string) => new TextEncoder().encode(s);
const b64 = (a: Uint8Array) => btoa(String.fromCharCode(...a));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const sha = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(s)));
const aesKey = async (secret: string) =>
  crypto.subtle.importKey('raw', await sha(`ig-key|${secret}`), 'AES-GCM', false, ['encrypt', 'decrypt']);

async function seal(secret: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(secret), bytes(text));
  return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}

async function open(secret: string, sealed: string): Promise<string> {
  const [iv, data] = sealed.split('.');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(secret), unb64(data)));
}

/** Aktueller Zugang; verlängert ihn wöchentlich. Meta erlaubt das erst 24 Stunden nach dem Ausstellen. */
async function getToken(env: Env, now: number): Promise<{ token: string; expiresAt: number | null } | null> {
  const secret = env.INSTAGRAM_TOKEN?.trim();
  if (!secret) return null;
  const seed = b64((await sha(`ig-seed|${secret}`)).slice(0, 12));
  const row = await env.DB.prepare('SELECT seed, token, refreshed_at, expires_at FROM ig_token WHERE id = 1')
    .first<{ seed: string; token: string; refreshed_at: number; expires_at: number | null }>();
  const save = async (token: string, refreshedAt: number, expiresAt: number | null) =>
    env.DB.prepare('INSERT OR REPLACE INTO ig_token (id, seed, token, refreshed_at, expires_at) VALUES (1, ?, ?, ?, ?)')
      .bind(seed, await seal(secret, token), refreshedAt, expiresAt).run();
  if (!row || row.seed !== seed) {
    await save(secret, now, null);
    return { token: secret, expiresAt: null };
  }
  const token = await open(secret, row.token);
  // Der erste Zugang wird nach einem Tag verlängert (dann ist auch das Ablaufdatum bekannt), danach wöchentlich.
  const age = now - row.refreshed_at;
  if (age < (row.expires_at ? 7 * DAY : DAY + 3600_000)) return { token, expiresAt: row.expires_at };
  try {
    const next = await graph<{ access_token: string; expires_in: number }>(
      env, token, `/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
    const expiresAt = now + next.expires_in * 1000;
    await save(next.access_token, now, expiresAt);
    return { token: next.access_token, expiresAt };
  } catch (e) {
    // Morgen noch einmal; der alte Zugang gilt ja noch Wochen.
    await env.DB.prepare('UPDATE ig_token SET refreshed_at = ? WHERE id = 1').bind(now - (row.expires_at ? 6 : 0) * DAY).run();
    await alert(env, `Zugang ließ sich nicht verlängern (${(e as Error).message}).`);
    return { token, expiresAt: row.expires_at };
  }
}

// ── Beiträge ────────────────────────────────────────────────────────────────

const loadQueue = (env: Env): Queue => (env.TEST_QUEUE ? JSON.parse(env.TEST_QUEUE) : (beitraege as Queue));

const setState = (env: Env, id: string, state: string, now: number, extra: { container?: string | null; error?: string | null } = {}) =>
  env.DB.prepare('UPDATE ig_posts SET state = ?, updated_at = ?, container = COALESCE(?, container), error = ? WHERE id = ?')
    .bind(state, now, extra.container ?? null, extra.error ?? null, id).run();

async function fail(env: Env, row: Row, now: number, error: string): Promise<void> {
  const final = row.attempts >= MAX_ATTEMPTS;
  await setState(env, row.id, final ? 'fehler' : 'anlegen', now, { error });
  if (final) await alert(env, `Beitrag ${row.id} nicht veröffentlicht: ${error}`);
}

/** Lädt die Medien zu Instagram. Hier ist noch nichts öffentlich, ein Fehler darf also gefahrlos wiederholt werden. */
async function createContainer(env: Env, token: string, post: Post, row: Row, now: number): Promise<void> {
  await env.DB.prepare('UPDATE ig_posts SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run();
  try {
    const children: string[] = [];
    if (post.art === 'karussell')
      for (const image_url of post.medien)
        children.push((await graph<{ id: string }>(env, token, '/me/media', { image_url, is_carousel_item: true })).id);
    const { id } = await graph<{ id: string }>(env, token, '/me/media', containerFields(post, children));
    await setState(env, row.id, 'verarbeiten', now, { container: id });
  } catch (e) {
    await fail(env, { ...row, attempts: row.attempts + 1 }, now, (e as Error).message);
  }
}

async function markLive(env: Env, token: string, id: string, mediaId: string | null, now: number): Promise<void> {
  await env.DB.prepare("UPDATE ig_posts SET state = 'live', media_id = ?, published_at = ?, updated_at = ?, error = NULL WHERE id = ?")
    .bind(mediaId, now, now, id).run();
  if (!mediaId) return;
  const media = await graph<{ permalink?: string }>(env, token, `/${mediaId}?fields=permalink`).catch(() => null);
  if (media?.permalink) await env.DB.prepare('UPDATE ig_posts SET permalink = ? WHERE id = ?').bind(media.permalink, id).run();
}

/** Fragt den Container ab und veröffentlicht ihn. Der Status sagt auch nach einem Abbruch sicher, ob er schon live ist. */
async function advance(env: Env, token: string, row: Row, now: number): Promise<void> {
  try {
    const { status_code: status } = await graph<{ status_code: string }>(env, token, `/${row.container}?fields=status_code`);
    if (status === 'PUBLISHED') return await markLive(env, token, row.id, null, now);
    if (status === 'ERROR' || status === 'EXPIRED') return await fail(env, row, now, `Instagram meldet ${status} für das Medium`);
    if (status !== 'FINISHED') {
      if (now - row.updated_at > PROCESSING_LIMIT) await fail(env, row, now, 'Verarbeitung dauert zu lange');
      return;
    }
    await env.DB.prepare("UPDATE ig_posts SET state = 'posten' WHERE id = ?").bind(row.id).run();
    const { id } = await graph<{ id: string }>(env, token, '/me/media_publish', { creation_id: row.container });
    await markLive(env, token, row.id, id, now);
  } catch (e) {
    // Zustand bleibt: Der nächste Lauf fragt zuerst den Status ab, so entsteht kein doppelter Beitrag.
    const error = (e as Error).message;
    await env.DB.prepare('UPDATE ig_posts SET error = ? WHERE id = ?').bind(error, row.id).run();
    if (now - row.updated_at > PROCESSING_LIMIT) {
      await setState(env, row.id, 'fehler', now, { error });
      await alert(env, `Beitrag ${row.id} hängt: ${error}. Bitte im Profil nachsehen, ob er live ist.`);
    }
  }
}

export async function run(env: Env, now: number): Promise<void> {
  const queue = loadQueue(env);
  const access = await getToken(env, now);
  if (!access || queue.pausiert) return;
  const errors = checkQueue(queue);
  if (errors.length) return alert(env, `beitraege.json fehlerhaft: ${errors[0]}`);

  const rows = (await env.DB.prepare('SELECT id, state, container, attempts, updated_at, published_at FROM ig_posts').all<Row & { published_at: number | null }>()).results;
  const { due, missed } = duePosts(queue, new Set(rows.map((r) => r.id)), now);
  for (const p of missed) {
    await env.DB.prepare("INSERT OR IGNORE INTO ig_posts (id, state, updated_at) VALUES (?, 'verpasst', ?)").bind(p.id, now).run();
    await alert(env, `Beitrag ${p.id} verpasst (geplant ${p.zeit}).`);
  }

  // Tagesgrenze: heute veröffentlichte plus gerade laufende Beiträge.
  const active: Row[] = rows.filter((r) => ['anlegen', 'verarbeiten', 'posten'].includes(r.state));
  const today = rows.filter((r) => r.published_at && berlinDay(r.published_at) === berlinDay(now)).length;
  for (const p of due.slice(0, Math.max(0, queue.hoechstensProTag - today - active.length))) {
    const { meta } = await env.DB.prepare("INSERT OR IGNORE INTO ig_posts (id, state, updated_at) VALUES (?, 'anlegen', ?)").bind(p.id, now).run();
    if (meta.changes) active.push({ id: p.id, state: 'anlegen', container: null, attempts: 0, updated_at: now });
  }

  for (const row of active) {
    const post = queue.beitraege.find((p) => p.id === row.id);
    // Aus der Datei genommen oder Freigabe entzogen: nicht mehr veröffentlichen.
    if (!post?.freigegeben) await setState(env, row.id, 'fehler', now, { error: 'Freigabe zurückgezogen' });
    else if (row.state === 'anlegen') await createContainer(env, access.token, post, row, now);
    else await advance(env, access.token, row, now);
  }
}

// ── Stand und Zahlen (Workflow „Instagram: Stand“) ──────────────────────────

const METRICS = 'views,reach,likes,comments,shares,saved,total_interactions';

async function status(env: Env, now: number): Promise<unknown> {
  const queue = loadQueue(env);
  const posts = (await env.DB.prepare('SELECT * FROM ig_posts ORDER BY updated_at DESC LIMIT 100').all()).results;
  const base = { verbunden: false, pausiert: queue.pausiert, hoechstensProTag: queue.hoechstensProTag, geplant: queue.beitraege.length, beitraege: posts };
  const access = await getToken(env, now);
  if (!access) return { ...base, fehler: 'Secret INSTAGRAM_TOKEN fehlt' };
  try {
    const konto = await graph<Record<string, unknown>>(env, access.token, '/me?fields=username,account_type,followers_count,media_count');
    const limit = await graph<unknown>(env, access.token, '/me/content_publishing_limit?fields=quota_usage').catch((e: Error) => ({ fehler: e.message }));
    const live = posts.filter((p) => p.media_id).slice(0, 20);
    const zahlen = await Promise.all(live.map(async (p) => ({
      id: p.id,
      werte: await graph<{ data: { name: string; values: { value: number }[] }[] }>(env, access.token, `/${p.media_id}/insights?metric=${METRICS}`)
        .then((r) => Object.fromEntries(r.data.map((d) => [d.name, d.values?.[0]?.value])))
        .catch((e: Error) => ({ fehler: e.message })),
    })));
    return { ...base, verbunden: true, zugangBis: access.expiresAt && new Date(access.expiresAt).toISOString(), konto, limit, zahlen };
  } catch (e) {
    return { ...base, fehler: (e as Error).message };
  }
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env, Date.now()));
  },
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (path === '/health') return new Response('ok');
    const given = await sha(req.headers.get('authorization') ?? '');
    const expected = await sha(`Bearer ${env.ADMIN_TOKEN}`);
    if (!env.ADMIN_TOKEN || !given.every((b, i) => b === expected[i])) return new Response('nicht gefunden', { status: 404 });
    if (path === '/status') return Response.json(await status(env, Date.now()));
    return new Response('nicht gefunden', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

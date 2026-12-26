import { ROLLOUT_RULES, rolloutLabel, ruleReady, streakDays, type DailyMetrics, type RolloutFeature, type RolloutRule } from '../../src/domain/rollout';

import { partnersReady } from './partners';
import { alert } from './guard';
import { HttpError, json, safeEqual, type Env } from './http';
import { stripeConfigured } from './stripe';

/**
 * Automatische Freischaltung (Regeln: src/domain/rollout.ts).
 *
 * - Aktive Konten: `users.last_seen_at` (authenticate, höchstens alle 6 Std. geschrieben), aktiv = letzte 30 Tage.
 * - Teile zum Verkaufen: die App meldet beim Schrank-Abgleich die Zahl aussortierter, noch nicht verkaufter Teile.
 * - Zeitjob (alle 15 Min., wirkt einmal je UTC-Tag): Tageswerte speichern, Regeln prüfen. Erfüllt → Funktion in
 *   `rollout_state` einschalten (wirkt ohne Deploy) und Nachricht an ALERT_WEBHOOK_URL. Fehlt eine Voraussetzung,
 *   die nur der Betreiber einrichten kann (Marktplatz: Stripe-Schlüssel), nur einmal Nachricht, Funktion bleibt aus.
 * - ROLLOUT_AUTO = "0": nur prüfen und melden, nie selbst einschalten. Ausschalten von Hand: POST /v1/admin/rollout.
 */

export const ACTIVE_DAYS = 30;
const SEEN_EVERY_MS = 6 * 3600_000;
const DAY = 86_400_000;

/** Letzten Kontakt merken (höchstens alle 6 Std. ein Schreibzugriff). */
export async function touchLastSeen(env: Env, userId: string, lastSeen: number | null | undefined, now = Date.now()): Promise<void> {
  if (lastSeen && now - lastSeen < SEEN_EVERY_MS) return;
  try {
    await env.DB.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').bind(now, userId).run();
  } catch (e) {
    console.error('last_seen', e);
  }
}

/** Zahl aussortierter, noch nicht verkaufter Teile laut App (für die Marktplatz-Schwelle). */
export async function recordForSale(env: Env, userId: string, forSale: unknown): Promise<void> {
  if (typeof forSale !== 'number' || !Number.isFinite(forSale)) return;
  const n = Math.max(0, Math.min(500, Math.round(forSale)));
  await env.DB.prepare('UPDATE users SET for_sale = ? WHERE id = ? AND for_sale != ?').bind(n, userId, n).run();
}

/** Aktive Konten (letzte `days` Tage) und deren Teile zum Verkaufen. */
export async function activeUsers(env: Env, days = ACTIVE_DAYS, now = Date.now()): Promise<{ active: number; forSale: number }> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(for_sale), 0) AS s FROM users WHERE last_seen_at >= ?')
    .bind(now - days * DAY)
    .first<{ n: number; s: number }>();
  return { active: row?.n ?? 0, forSale: row?.s ?? 0 };
}

// ── Laufzeit-Schalter ─────────────────────────────────────────────────────────

const CACHE_MS = 60_000;
let cache: { at: number; enabled: Set<string> } | null = null;

/** Ist die Funktion automatisch eingeschaltet? (Je Worker-Instanz eine Minute zwischengespeichert.) */
export async function rolloutEnabled(env: Env, feature: RolloutFeature, now = Date.now()): Promise<boolean> {
  if (!cache || now - cache.at > CACHE_MS) {
    try {
      const { results } = await env.DB.prepare('SELECT feature FROM rollout_state WHERE enabled_at IS NOT NULL').all<{ feature: string }>();
      cache = { at: now, enabled: new Set(results.map((r) => r.feature)) };
    } catch {
      cache = { at: now, enabled: new Set() };
    }
  }
  return cache.enabled.has(feature);
}

function resetCache(): void {
  cache = null;
}

/** Was nur der Betreiber einrichten kann; leer = alles da. */
async function missingFor(env: Env, feature: RolloutFeature): Promise<string[]> {
  switch (feature) {
    case 'market':
      return [!stripeConfigured(env) && 'STRIPE_SECRET_KEY', !env.STRIPE_WEBHOOK_SECRET && 'STRIPE_WEBHOOK_SECRET'].filter((x): x is string => !!x);
    case 'partners':
      return (await partnersReady(env)) ? [] : ['mindestens ein Shop-Partner mit aktuellen Produkten (docs/shop-partner.md)'];
  }
}

/** Ist die Funktion schon fest per Schalter an (dann gibt es nichts freizuschalten)? */
function alreadyOn(env: Env, feature: RolloutFeature): boolean {
  switch (feature) {
    case 'market':
      return env.MARKET_ENABLED === '1';
    case 'partners':
      return env.PARTNERS_ENABLED === '1';
  }
}

// ── Zeitjob ───────────────────────────────────────────────────────────────────

export interface RolloutResult {
  day: string;
  measured: boolean;
  enabled: RolloutFeature[];
  notified: RolloutFeature[];
}

/** Einmal je UTC-Tag: Tageswerte speichern, Regeln prüfen, ggf. einschalten und melden. */
export async function runRolloutJobs(env: Env, now = Date.now(), force = false): Promise<RolloutResult> {
  const day = new Date(now).toISOString().slice(0, 10);
  const result: RolloutResult = { day, measured: false, enabled: [], notified: [] };
  const done = await env.DB.prepare('SELECT day FROM rollout_metrics WHERE day = ?').bind(day).first();
  if (done && !force) return result;
  const { active, forSale } = await activeUsers(env, ACTIVE_DAYS, now);
  await env.DB.prepare('INSERT INTO rollout_metrics (day, mau, for_sale, at) VALUES (?, ?, ?, ?) ON CONFLICT (day) DO UPDATE SET mau = excluded.mau, for_sale = excluded.for_sale, at = excluded.at')
    .bind(day, active, forSale, now)
    .run();
  result.measured = true;
  // Alte Tageswerte nach einem Jahr weg.
  await env.DB.prepare('DELETE FROM rollout_metrics WHERE day < ?').bind(new Date(now - 366 * DAY).toISOString().slice(0, 10)).run();

  const { results } = await env.DB.prepare('SELECT day, mau, for_sale AS forSale FROM rollout_metrics WHERE day >= ? ORDER BY day DESC')
    .bind(new Date(now - 60 * DAY).toISOString().slice(0, 10))
    .all<DailyMetrics>();
  for (const rule of ROLLOUT_RULES) {
    const r = await checkRule(env, rule, results, now);
    if (r === 'enabled') result.enabled.push(rule.feature);
    if (r === 'notified') result.notified.push(rule.feature);
  }
  return result;
}

async function checkRule(env: Env, rule: RolloutRule, history: DailyMetrics[], now: number): Promise<'enabled' | 'notified' | null> {
  if (alreadyOn(env, rule.feature) || !ruleReady(rule, history)) return null;
  const state = await env.DB.prepare('SELECT enabled_at, notified_at, detail FROM rollout_state WHERE feature = ?')
    .bind(rule.feature)
    .first<{ enabled_at: number | null; notified_at: number | null; detail: string | null }>();
  // Von Hand ausgeschaltet: bleibt aus, bis es jemand von Hand wieder einschaltet.
  if (state?.enabled_at || state?.detail === 'von Hand aus') return null;
  const latest = history[0];
  const label = rolloutLabel(rule.feature);
  const sale = rule.minForSale ? { value: ` und ${latest.forSale} Teile zum Verkaufen`, min: ` / ${rule.minForSale}` } : { value: '', min: '' };
  const facts = `${latest.mau} aktive Konten (30 Tage)${sale.value}, seit ${streakDays(rule, history)} Tagen über der Schwelle (${rule.minMau}${sale.min}).`;
  const missing = await missingFor(env, rule.feature);
  if (missing.length || env.ROLLOUT_AUTO === '0') {
    // Nur melden, einmal je Woche, solange es nicht eingeschaltet ist.
    if (state?.notified_at && now - state.notified_at < 7 * DAY) return null;
    await env.DB.prepare('INSERT INTO rollout_state (feature, notified_at, detail) VALUES (?, ?, ?) ON CONFLICT (feature) DO UPDATE SET notified_at = excluded.notified_at, detail = excluded.detail')
      .bind(rule.feature, now, missing.length ? `fehlt: ${missing.join(', ')}` : 'ROLLOUT_AUTO=0')
      .run();
    const why = missing.length ? `Zum Einschalten fehlen noch: ${missing.join(', ')}. Danach schaltet sich die Funktion beim nächsten Tageslauf selbst ein.` : 'Automatik ist aus (ROLLOUT_AUTO = "0"). Einschalten über POST /v1/admin/rollout.';
    await alert(env, `Tuckly: ${label} bereit`, `${facts} ${why}`);
    return 'notified';
  }
  await env.DB.prepare('INSERT INTO rollout_state (feature, enabled_at, notified_at, detail) VALUES (?, ?, ?, ?) ON CONFLICT (feature) DO UPDATE SET enabled_at = excluded.enabled_at, notified_at = excluded.notified_at, detail = excluded.detail')
    .bind(rule.feature, now, now, 'automatisch')
    .run();
  resetCache();
  await alert(env, `Tuckly: ${label} ist jetzt an`, `${facts} Automatisch eingeschaltet. Ausschalten: POST /v1/admin/rollout {"feature":"${rule.feature}","enabled":false}.`);
  return 'enabled';
}

// ── Verwaltung ────────────────────────────────────────────────────────────────

function requireAdmin(request: Request, env: Env): void {
  const given = request.headers.get('authorization') ?? '';
  if (!env.ADMIN_TOKEN || !safeEqual(given, `Bearer ${env.ADMIN_TOKEN}`)) throw new HttpError(401, 'authentication_error', 'Nicht erlaubt.');
}

/**
 * GET /v1/admin/rollout – Stand: Regeln, letzte Tageswerte, Schalter.
 * POST /v1/admin/rollout {feature, enabled} – von Hand ein/aus; {run: true} – Tageslauf sofort (auch erneut am selben Tag).
 */
export async function adminRollout(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  if (request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as { feature?: string; enabled?: boolean; run?: boolean };
    if (body.run) return json(200, await runRolloutJobs(env, Date.now(), true));
    const rule = ROLLOUT_RULES.find((r) => r.feature === body.feature);
    if (!rule || typeof body.enabled !== 'boolean') throw new HttpError(400, 'invalid_request_error', 'feature und enabled nötig.');
    const now = Date.now();
    await env.DB.prepare('INSERT INTO rollout_state (feature, enabled_at, detail) VALUES (?, ?, ?) ON CONFLICT (feature) DO UPDATE SET enabled_at = excluded.enabled_at, detail = excluded.detail')
      .bind(rule.feature, body.enabled ? now : null, body.enabled ? 'von Hand' : 'von Hand aus')
      .run();
    resetCache();
  }
  const [{ results: metrics }, { results: state }] = await Promise.all([
    env.DB.prepare('SELECT day, mau, for_sale AS forSale FROM rollout_metrics ORDER BY day DESC LIMIT 14').all<DailyMetrics>(),
    env.DB.prepare('SELECT feature, enabled_at AS enabledAt, notified_at AS notifiedAt, detail FROM rollout_state').all(),
  ]);
  return json(200, {
    rules: await Promise.all(ROLLOUT_RULES.map(async (r) => ({ ...r, streak: streakDays(r, metrics), alreadyOn: alreadyOn(env, r.feature), missing: await missingFor(env, r.feature) }))),
    metrics,
    state,
    auto: env.ROLLOUT_AUTO !== '0',
  });
}

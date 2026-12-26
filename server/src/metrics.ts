import {
  dayKey,
  evaluateKpis,
  EUR_PER_USD,
  FUNNEL,
  IMAGE_KINDS,
  median,
  METRIC_THRESHOLDS,
  NEAR_LIMIT_SHARE,
  planBucket,
  sanitizeEvents,
  type MetricAlert,
  type MetricKpis,
  type PlanBucket,
  type ServerEvent,
} from '../../src/domain/metrics';

import { toUser, type User } from './auth';
import { creditStatus, guardConfig, type GuardConfig } from './guard';
import { BONUS_AVATARS, BONUS_AVATARS_USED, BONUS_TRY_ONS, BONUS_TRY_ONS_USED, quotaList, quotaPeriods, type QuotaCounts } from './quota';
import { json, readJson, requireAdmin, type Env } from './http';

/**
 * Nutzungsmessung: anonym, auf dem eigenen Server, ohne Werbe-Tracker und ohne Inhalte.
 *
 * - Die App meldet Schritte (`POST /v1/metrics`, Namen in src/domain/metrics.ts), nur mit Zustimmung im Profil.
 * - Der Server trägt selbst ein: aktive Tage (bei `/v1/me`), Kontoanlage, Probezeit, Zahlung, Kündigung,
 *   Ablauf, Rückkehr und Erlös (RevenueCat-Webhook, billing.ts).
 * - Auswertung: `GET /v1/admin/metrics` (JSON, mit `?format=html` als Seite), täglich über den Workflow
 *   „Kennzahlen täglich“ auf den Zweig `kennzahlen` gelegt; Schwellen und Warnungen in `evaluateKpis`.
 * - Test- und Altkonten zählen nirgends mit (`isTestAccount`): vor `METRICS_SINCE` angelegt, Entwickler-Konto,
 *   Testkauf (Sandbox) oder Prüfer-Code. Sie werden nur ausgeblendet, nie gelöscht.
 * - Nutzung im Detail (`buildUsage`): Funktionen je Nutzerin (metric_use), Bilder und Teile je Nutzerin, nah am Limit
 *   (Kontingent-Zähler und Kostenkonto, die es für Kontingente und Kostenschutz ohnehin gibt), Zeit bis zum Schritt.
 * Alles mit Konto-Bezug (metric_marks, metric_active, metric_use) fällt mit dem Konto weg; metric_daily sind reine Summen.
 */

const DAY = 86_400_000;
/** Aktive Tage so lange aufheben (Wiederkehr über ein Jahr). */
const ACTIVE_KEEP_DAYS = 400;

/** Kennzeichen in metric_marks: Testkonto (kein Schritt des Trichters). */
const TEST_MARK = 'test';

/** Beginn der Zählung (`METRICS_SINCE`, UTC-Tag JJJJ-MM-TT); leer oder ungültig = alles zählt. */
function countingSince(env: Env): number {
  const raw = (env.METRICS_SINCE ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? Date.parse(`${raw}T00:00:00Z`) || 0 : 0;
}

/** Konto dauerhaft als Testkonto kennzeichnen (Testkauf, Prüfer-Code). */
export async function markTestAccount(env: Env, userId: string, at = Date.now()): Promise<void> {
  await env.DB.prepare('INSERT OR IGNORE INTO metric_marks (user_id, name, at) VALUES (?, ?, ?)')
    .bind(userId, TEST_MARK, at)
    .run()
    .catch((e) => console.error('metrics', e));
}

/** Gehört das Konto nicht in die Kennzahlen? Tagessummen haben keinen Konto-Bezug, darum schon beim Zählen prüfen. */
async function isTestAccount(env: Env, userId: string): Promise<boolean> {
  if ((await guardConfig(env)).devAccounts.includes(userId)) return true;
  const row = await env.DB.prepare('SELECT 1 AS hit FROM users WHERE id = ?1 AND created_at < ?2 UNION ALL SELECT 1 FROM metric_marks WHERE user_id = ?1 AND name = ?3 LIMIT 1')
    .bind(userId, countingSince(env), TEST_MARK)
    .first();
  return !!row;
}

const upsertDaily = (env: Env, day: string, name: string, kind: string, bucket: string, n: number) =>
  env.DB.prepare(
    `INSERT INTO metric_daily (day, name, kind, bucket, n) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (day, name, kind, bucket) DO UPDATE SET n = n + excluded.n`,
  ).bind(day, name, kind, bucket, n);

/** Konto war heute aktiv (bei `/v1/me`); beim ersten Mal auch die Kontoanlage zählen. */
export async function recordActive(env: Env, user: User, now = Date.now()): Promise<void> {
  try {
    const [, signup] = await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO metric_active (day, user_id, bucket) VALUES (?, ?, ?)').bind(dayKey(now), user.id, planBucket(user)),
      env.DB.prepare(`INSERT OR IGNORE INTO metric_marks (user_id, name, at) VALUES (?, 'signup', ?)`).bind(user.id, user.createdAt),
    ]);
    if (signup.meta.changes && !(await isTestAccount(env, user.id))) await upsertDaily(env, dayKey(user.createdAt), 'signup', '', '', 1).run();
  } catch (e) {
    // Messung darf nie den eigentlichen Aufruf stören.
    console.error('metrics', e);
  }
}

/** POST /v1/metrics {events: [{name, kind?, at?}]} – Schritte aus der App (unbekannte fallen still weg). */
export async function postMetrics(request: Request, env: Env, user: User): Promise<Response> {
  const { body } = await readJson<{ events?: unknown }>(request, 20_000);
  const events = sanitizeEvents(body.events);
  if (events.length) {
    const bucket = planBucket(user);
    const counts = !(await isTestAccount(env, user.id));
    await env.DB.batch(
      events.flatMap((e) => [
        env.DB.prepare('INSERT OR IGNORE INTO metric_marks (user_id, name, at) VALUES (?, ?, ?)').bind(user.id, e.name, e.at),
        ...(counts
          ? [
              upsertDaily(env, dayKey(e.at!), e.name, e.kind ?? '', bucket, 1),
              env.DB.prepare('INSERT OR IGNORE INTO metric_use (day, user_id, name) VALUES (?, ?, ?)').bind(dayKey(e.at!), user.id, e.name),
            ]
          : []),
      ]),
    );
  }
  await recordActive(env, user);
  return json(200, { accepted: events.length });
}

/** Ereignis vom Server selbst (Webhook): erstes Mal je Konto merken, je Tag zählen. Liefert, ob es das erste Mal war. */
export async function recordServerEvent(env: Env, userId: string, name: ServerEvent, opts: { at?: number; kind?: string; bucket?: PlanBucket } = {}): Promise<boolean> {
  const at = opts.at ?? Date.now();
  try {
    const counts = !(await isTestAccount(env, userId));
    const [mark] = await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO metric_marks (user_id, name, at) VALUES (?, ?, ?)').bind(userId, name, at),
      ...(counts ? [upsertDaily(env, dayKey(at), name, opts.kind ?? '', opts.bucket ?? '', 1)] : []),
    ]);
    return !!mark.meta.changes;
  } catch (e) {
    console.error('metrics', e);
    return false;
  }
}

/** Erlös (netto, USD) je Tag und Stufe; Erstattungen negativ. Testkonten bringen kein echtes Geld. */
export async function recordRevenue(env: Env, userId: string, usd: number, plan: string, at = Date.now()): Promise<void> {
  if (!usd || (await isTestAccount(env, userId))) return;
  await upsertDaily(env, dayKey(at), 'revenue', '', plan, usd)
    .run()
    .catch((e) => console.error('metrics', e));
}

/** Webhook-Ereignis von RevenueCat in Kennzahlen übersetzen (nach der Verbuchung in billing.ts). */
export async function recordBilling(env: Env, e: { type: string; userId: string; at: number; net: number; plan?: string; trial: boolean; active: boolean }): Promise<void> {
  // Testkonto: nichts zählen (Testkäufe laufen im Zeitraffer durch Probezeit, Verlängerungen und Ablauf).
  if (await isTestAccount(env, e.userId)) return;
  if (e.net !== 0) await recordRevenue(env, e.userId, e.net, e.plan ?? '', e.at);
  if (e.net < 0) await recordServerEvent(env, e.userId, 'refund', { at: e.at, kind: e.plan });
  if (e.type === 'INITIAL_PURCHASE' && e.trial) await recordServerEvent(env, e.userId, 'trial_start', { at: e.at, kind: e.plan, bucket: 'trial' });
  if (e.active && e.net > 0) {
    const first = await recordServerEvent(env, e.userId, 'paid', { at: e.at, kind: e.plan, bucket: 'paid' });
    if (!first) {
      // Schon einmal bezahlt: Rückkehr, wenn das Abo seit der letzten Zahlung abgelaufen war, sonst Verlängerung.
      const marks = await all<{ name: string; at: number }>(env, `SELECT name, at FROM metric_marks WHERE user_id = ? AND name IN ('expire', 'return')`, e.userId);
      const lastExpire = marks.find((m) => m.name === 'expire')?.at ?? 0;
      const lastReturn = marks.find((m) => m.name === 'return')?.at ?? 0;
      if (lastExpire > lastReturn) {
        await env.DB.prepare(`INSERT INTO metric_marks (user_id, name, at) VALUES (?, 'return', ?) ON CONFLICT (user_id, name) DO UPDATE SET at = excluded.at`).bind(e.userId, e.at).run();
        await upsertDaily(env, dayKey(e.at), 'return', e.plan ?? '', 'paid', 1).run();
      } else await upsertDaily(env, dayKey(e.at), 'renewal', e.plan ?? '', 'paid', 1).run();
    }
  }
  if (e.type === 'CANCELLATION') await recordServerEvent(env, e.userId, 'cancel', { at: e.at, kind: e.plan, bucket: 'paid' });
  if (e.type === 'EXPIRATION') {
    // Letzten Ablauf merken (für „Rückkehr“), nicht nur den ersten.
    await env.DB.prepare(`INSERT INTO metric_marks (user_id, name, at) VALUES (?, 'expire', ?) ON CONFLICT (user_id, name) DO UPDATE SET at = excluded.at`).bind(e.userId, e.at).run();
    await upsertDaily(env, dayKey(e.at), 'expire', e.plan ?? '', '', 1).run();
  }
}

/** Zum Löschen des Kontos (auth.ts). */
export function deleteMetricStatements(env: Env, userId: string): D1PreparedStatement[] {
  return [
    env.DB.prepare('DELETE FROM metric_marks WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM metric_active WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM metric_use WHERE user_id = ?').bind(userId),
  ];
}

/** Zeitjob: alte aktive Tage entfernen. */
export async function runMetricJobs(env: Env, now = Date.now()): Promise<void> {
  const old = dayKey(now - ACTIVE_KEEP_DAYS * DAY);
  await env.DB.batch([env.DB.prepare('DELETE FROM metric_active WHERE day < ?').bind(old), env.DB.prepare('DELETE FROM metric_use WHERE day < ?').bind(old)]);
}

// ── Auswertung ─────────────────────────────────────────────────────────────────────

/** Montag der Woche aus einem ms-Zeitstempel (SQLite). */
const WEEK_SQL = (col: string) => `date(${col} / 1000, 'unixepoch', 'weekday 0', '-6 days')`;
/** Gruppe nach dem heutigen Stand des Kontos (für Kosten ohne passenden aktiven Tag). */
const BUCKET_SQL = (now: number) =>
  `CASE WHEN u.plan = 'free' OR (u.plan_expires_at IS NOT NULL AND u.plan_expires_at <= ${Math.floor(now)}) THEN 'free' WHEN u.store_trial = 1 THEN 'trial' ELSE 'paid' END`;

const r2 = (v: number) => Math.round(v * 100) / 100;
const share = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : null);

export interface CohortRow {
  week: string;
  accounts: number;
  /** Anteil (0–1) je Schritt. */
  steps: Record<string, number | null>;
  /** Wieder aktiv an Tag 7–13 bzw. 28–34 (null = Kohorte noch zu jung). */
  d7: number | null;
  d28: number | null;
}

export interface MetricsReport {
  generatedAt: number;
  days: number;
  accounts: { total: number; new1: number; new7: number; new30: number };
  /** Test- und Altkonten, die in keiner anderen Zahl stecken; `since` = Beginn der Zählung (leer = von Anfang an). */
  hidden: { accounts: number; aiCostEurTotal: number; since: string };
  now: { paying: number; storeTrial: number; byPlan: Record<string, number> };
  active: { dau: number; wau: number; mau: number; byBucket30: Record<string, number>; daily: { day: string; total: number; free: number; trial: number; paid: number }[] };
  funnel: { window: { step: string; label: string; users: number; share: number | null }[]; lifetime: { step: string; label: string; users: number; share: number | null }[] };
  cohorts: CohortRow[];
  money: {
    revenueEur30: number;
    revenueEurTotal: number;
    aiCostEur30: Record<string, number>;
    aiCostEurTotal: number;
    conversion: number | null;
    profitPerInstallEur: number | null;
    costPerFreeUserEur30: number | null;
    revenuePerPayingEur30: number | null;
  };
  events30: Record<string, number>;
  nudges30: { kind: string; sent: number; opened: number; openRate: number | null }[];
  offers30: { kind: string; seen: number }[];
  referrals: { created30: number; credited30: number; paid30: number; total: number; paidTotal: number };
  guard: { creditHits30: number; creditHitsPaid30: number; brakeEvents24h: number };
  usage: UsageReport;
  kpis: MetricKpis;
  alerts: MetricAlert[];
  thresholds: typeof METRIC_THRESHOLDS;
}

/** Durchschnitt und Median je aktiver Nutzerin (30 Tage), getrennt nach Gruppe. */
export interface PerUserStat {
  key: string;
  label: string;
  byBucket: Record<string, { users: number; avg: number | null; median: number | null; max: number }>;
}

export interface UsageReport {
  /** Funktionen in 30 Tagen: wie viele Nutzerinnen, wie oft, Anteil an den Aktiven (Schritte aus der App). */
  features: { name: string; users: number; count: number; days: number; share: number | null }[];
  /** KI-Aufrufe je Art in 30 Tagen. */
  ai: { kind: string; users: number; calls: number; costEur: number }[];
  /** Bilder und Teile je aktiver Nutzerin (30 Tage). */
  perUser: PerUserStat[];
  /** Je Kontingent und Gruppe: Konten mit Grenze, davon ≥ 80 % und am Limit. Kostenkonto als Schlüssel `credit`. */
  nearLimit: { key: string; byBucket: Record<string, { users: number; near: number; full: number }> }[];
  /** Aktive Konten mit mindestens einem Kontingent ≥ 80 %, je Gruppe. */
  nearAny: Record<string, number>;
  /** Mediane Stunden von der Anlage bis zum Schritt (Konten, die ihn erreicht haben). */
  timeTo: { step: string; label: string; users: number; medianHours: number | null }[];
  /** Für das Kostenkonto nur so viele Konten geprüft (die mit den höchsten Kosten); 0 = alle. */
  creditSampled: number;
}

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0) || 0);

async function all<T = Row>(env: Env, sql: string, ...binds: unknown[]): Promise<T[]> {
  return (await env.DB.prepare(sql).bind(...binds).all<T>()).results ?? [];
}
async function one<T = Row>(env: Env, sql: string, ...binds: unknown[]): Promise<T> {
  return ((await env.DB.prepare(sql).bind(...binds).first<T>()) ?? {}) as T;
}

/** Bericht über die letzten `days` Tage (Trichter, Tageswerte) plus Gesamtwerte und Wochen-Kohorten. */
export async function buildReport(env: Env, now = Date.now(), days = 30): Promise<MetricsReport> {
  const since = now - days * DAY;
  const start = countingSince(env);
  const startDay = dayKey(start);
  // Nur echte Konten; überall statt `users` verwenden. Konto-IDs kommen aus der Konfiguration, darum streng prüfen.
  const dev = (await guardConfig(env)).devAccounts.filter((id) => /^[\w-]+$/.test(id));
  const USERS = `(SELECT * FROM users r WHERE r.created_at >= ${start} AND r.id NOT IN (${dev.map((id) => `'${id}'`).join(',')})
    AND NOT EXISTS (SELECT 1 FROM metric_marks t WHERE t.user_id = r.id AND t.name = '${TEST_MARK}'))`;
  const REAL = `user_id IN (SELECT id FROM ${USERS})`;
  // Tagessummen haben keinen Konto-Bezug: erst ab Beginn der Zählung.
  const dailyFrom = (at: number) => (dayKey(at) > startDay ? dayKey(at) : startDay);
  const d1 = now - DAY;
  const d7 = now - 7 * DAY;
  const d30 = now - 30 * DAY;
  const today = dayKey(now);
  const yesterday = dayKey(now - DAY);

  const acc = await one(env, `SELECT COUNT(*) AS total, SUM(created_at >= ?) AS new1, SUM(created_at >= ?) AS new7, SUM(created_at >= ?) AS new30 FROM ${USERS}`, d1, d7, d30);
  const plans = await all<{ plan: string; store_trial: number; n: number }>(
    env,
    `SELECT plan, store_trial, COUNT(*) AS n FROM ${USERS} WHERE plan != 'free' AND (plan_expires_at IS NULL OR plan_expires_at > ?) GROUP BY plan, store_trial`,
    now,
  );
  const byPlan: Record<string, number> = {};
  let paying = 0;
  let storeTrial = 0;
  for (const p of plans) {
    if (p.store_trial) storeTrial += p.n;
    else {
      paying += p.n;
      byPlan[p.plan] = (byPlan[p.plan] ?? 0) + p.n;
    }
  }

  // Aktive
  const dailyRows = await all<{ day: string; bucket: string; n: number }>(env, `SELECT day, bucket, COUNT(*) AS n FROM metric_active WHERE day >= ? AND ${REAL} GROUP BY day, bucket ORDER BY day`, dayKey(since));
  const dailyMap = new Map<string, { day: string; total: number; free: number; trial: number; paid: number }>();
  for (let t = since + DAY; t <= now; t += DAY) dailyMap.set(dayKey(t), { day: dayKey(t), total: 0, free: 0, trial: 0, paid: 0 });
  for (const r of dailyRows) {
    const d = dailyMap.get(r.day) ?? { day: r.day, total: 0, free: 0, trial: 0, paid: 0 };
    d.total += r.n;
    if (r.bucket === 'free' || r.bucket === 'trial' || r.bucket === 'paid') d[r.bucket] += r.n;
    dailyMap.set(r.day, d);
  }
  const daily = [...dailyMap.values()].sort((a, b) => a.day.localeCompare(b.day));
  const distinct = async (from: number, bucket?: string) =>
    num((await one(env, `SELECT COUNT(DISTINCT user_id) AS n FROM metric_active WHERE day >= ? AND ${REAL} ${bucket ? 'AND bucket = ?' : ''}`, dayKey(from), ...(bucket ? [bucket] : []))).n);
  const wau = await distinct(now - 6 * DAY);
  const mau = await distinct(now - 29 * DAY);
  const byBucket30: Record<string, number> = {};
  for (const b of ['free', 'trial', 'paid']) byBucket30[b] = await distinct(now - 29 * DAY, b);
  const dauOf = (day: string) => daily.find((d) => d.day === day)?.total ?? 0;
  const prev7 = Array.from({ length: 7 }, (_, i) => dauOf(dayKey(now - (i + 2) * DAY)));

  // Trichter
  const funnelFor = async (from: number) => {
    const total = num((await one(env, `SELECT COUNT(*) AS n FROM ${USERS} WHERE created_at >= ?`, from)).n);
    const rows = await all<{ name: string; n: number }>(env, `SELECT m.name, COUNT(*) AS n FROM metric_marks m JOIN ${USERS} u ON u.id = m.user_id WHERE u.created_at >= ? GROUP BY m.name`, from);
    const by = new Map(rows.map((r) => [r.name, r.n]));
    return FUNNEL.map(({ step, label }) => {
      const users = step === 'signup' ? total : (by.get(step) ?? 0);
      return { step, label, users, share: share(users, total) };
    });
  };

  // Kohorten (8 Wochen)
  const cohortFrom = now - 8 * 7 * DAY;
  const sizes = await all<{ wk: string; n: number }>(env, `SELECT ${WEEK_SQL('created_at')} AS wk, COUNT(*) AS n FROM ${USERS} WHERE created_at >= ? GROUP BY wk ORDER BY wk`, cohortFrom);
  const cohortSteps = ['items_1', 'items_5', 'first_outfit', 'studio_open', 'offer_seen', 'trial_start', 'paid'];
  const marks = await all<{ wk: string; name: string; n: number }>(
    env,
    `SELECT ${WEEK_SQL('u.created_at')} AS wk, m.name, COUNT(*) AS n FROM ${USERS} u JOIN metric_marks m ON m.user_id = u.id
     WHERE u.created_at >= ? AND m.name IN (${cohortSteps.map(() => '?').join(',')}) GROUP BY wk, m.name`,
    cohortFrom,
    ...cohortSteps,
  );
  const back = (from: number, to: number) =>
    all<{ wk: string; n: number }>(
      env,
      `SELECT ${WEEK_SQL('u.created_at')} AS wk, COUNT(DISTINCT u.id) AS n FROM ${USERS} u JOIN metric_active a ON a.user_id = u.id
       WHERE u.created_at >= ? AND a.day >= date(u.created_at / 1000, 'unixepoch', '+${from} days') AND a.day <= date(u.created_at / 1000, 'unixepoch', '+${to} days')
       GROUP BY wk`,
      cohortFrom,
    );
  const [back7, back28] = await Promise.all([back(7, 13), back(28, 34)]);
  const cohorts: CohortRow[] = sizes.map(({ wk, n }) => {
    const weekStart = Date.parse(`${wk}T00:00:00Z`);
    const steps: Record<string, number | null> = {};
    for (const s of cohortSteps) steps[s] = share(marks.find((m) => m.wk === wk && m.name === s)?.n ?? 0, n);
    // Erst auswerten, wenn alle Konten der Woche das Zeitfenster ganz hinter sich haben.
    const ripe = (endDay: number) => weekStart + (7 + endDay) * DAY <= now;
    return {
      week: wk,
      accounts: n,
      steps,
      d7: ripe(14) ? share(back7.find((b) => b.wk === wk)?.n ?? 0, n) : null,
      d28: ripe(35) ? share(back28.find((b) => b.wk === wk)?.n ?? 0, n) : null,
    };
  });

  // Geld
  const rev30 = num((await one(env, `SELECT SUM(n) AS n FROM metric_daily WHERE name = 'revenue' AND day >= ?`, dailyFrom(d30))).n);
  const revAll = num((await one(env, `SELECT SUM(n) AS n FROM metric_daily WHERE name = 'revenue' AND day >= ?`, startDay)).n);
  const costRows = await all<{ b: string; usd: number; users: number }>(
    env,
    `SELECT COALESCE(a.bucket, ${BUCKET_SQL(now)}) AS b, SUM(g.cost_usd) AS usd, COUNT(DISTINCT g.user_id) AS users
     FROM usage g JOIN ${USERS} u ON u.id = g.user_id
     LEFT JOIN metric_active a ON a.user_id = g.user_id AND a.day = date(g.at / 1000, 'unixepoch')
     WHERE g.at >= ? GROUP BY b`,
    d30,
  );
  const aiCostEur30: Record<string, number> = { free: 0, trial: 0, paid: 0 };
  for (const c of costRows) aiCostEur30[c.b] = r2(num(c.usd) * EUR_PER_USD);
  const costAll = num((await one(env, `SELECT SUM(cost_usd) AS n FROM usage WHERE ${REAL}`)).n);
  const everything = await one(env, 'SELECT (SELECT COUNT(*) FROM users) AS accounts, (SELECT SUM(cost_usd) FROM usage) AS usd');

  // Ereignisse (30 Tage)
  const evRows = await all<{ name: string; kind: string; n: number }>(env, 'SELECT name, kind, SUM(n) AS n FROM metric_daily WHERE day >= ? GROUP BY name, kind', dailyFrom(d30));
  const events30: Record<string, number> = {};
  for (const e of evRows) if (e.name !== 'revenue') events30[e.name] = (events30[e.name] ?? 0) + num(e.n);
  const kinds = new Set(evRows.filter((e) => e.name === 'nudge_sent' || e.name === 'nudge_open').map((e) => e.kind));
  const nudges30 = [...kinds].sort().map((kind) => {
    const sent = num(evRows.find((e) => e.name === 'nudge_sent' && e.kind === kind)?.n);
    const opened = num(evRows.find((e) => e.name === 'nudge_open' && e.kind === kind)?.n);
    return { kind: kind || '?', sent, opened, openRate: share(opened, sent) };
  });
  const offers30 = evRows.filter((e) => e.name === 'offer_seen').map((e) => ({ kind: e.kind || '?', seen: num(e.n) })).sort((a, b) => b.seen - a.seen);

  const refs = await one(
    env,
    'SELECT COUNT(*) AS total, SUM(created_at >= ?1) AS c30, SUM(credited_at >= ?1) AS cr30, SUM(paid_at >= ?1) AS p30, SUM(paid_at IS NOT NULL) AS paid FROM referrals WHERE created_at >= ?2',
    d30,
    start,
  );

  const hits = await one(env, `SELECT COUNT(DISTINCT user_id) AS n, COUNT(DISTINCT CASE WHEN type = 'cap_credit' THEN user_id END) AS paid FROM guard_events WHERE type IN ('cap_credit', 'cap_creditTrial') AND at >= ? AND ${REAL}`, d30);
  const brake = await one(env, `SELECT SUM(type = 'alert') AS alerts, MAX(type = 'paused') AS paused FROM guard_events WHERE at >= ? AND type IN ('alert', 'paused')`, d1);

  // Kennzahlen für den Check
  const matured = await one(
    env,
    `SELECT COUNT(*) AS n, SUM(EXISTS (SELECT 1 FROM metric_marks m WHERE m.user_id = u.id AND m.name = 'paid')) AS paid FROM ${USERS} u WHERE u.created_at < ?`,
    now - 14 * DAY,
  );
  const young = await one(
    env,
    `SELECT COUNT(*) AS n, SUM(NOT EXISTS (SELECT 1 FROM metric_marks m WHERE m.user_id = u.id AND m.name = 'items_1')
       AND NOT EXISTS (SELECT 1 FROM garments g WHERE g.user_id = u.id)) AS none FROM ${USERS} u WHERE u.created_at >= ? AND u.created_at < ?`,
    d30,
    now - 2 * DAY,
  );
  const usage = await buildUsage(env, { USERS, REAL, now, from30: dailyFrom(d30), mau, byBucket30 });
  const kpis: MetricKpis = {
    paidActive30: byBucket30.paid,
    nearLimitPaid: usage.nearAny.paid ?? 0,
    maturedAccounts: num(matured.n),
    maturedPaid: num(matured.paid),
    freeActive30: byBucket30.free,
    freeCostEur30: aiCostEur30.free,
    paying,
    creditHits30: num(hits.n),
    cancels30: events30.cancel ?? 0,
    dauLastDay: dauOf(yesterday),
    dauPrev7Avg: prev7.reduce((a, b) => a + b, 0) / 7,
    youngAccounts: num(young.n),
    youngNoItem: num(young.none),
    brakeEvents24h: num(brake.alerts) + num(brake.paused),
  };
  const total = num(acc.total);

  return {
    generatedAt: now,
    days,
    accounts: { total, new1: num(acc.new1), new7: num(acc.new7), new30: num(acc.new30) },
    hidden: {
      accounts: num(everything.accounts) - total,
      aiCostEurTotal: r2((num(everything.usd) - costAll) * EUR_PER_USD),
      since: start ? startDay : '',
    },
    now: { paying, storeTrial, byPlan },
    active: { dau: dauOf(today), wau, mau, byBucket30, daily },
    funnel: { window: await funnelFor(since), lifetime: await funnelFor(0) },
    cohorts,
    money: {
      revenueEur30: r2(rev30 * EUR_PER_USD),
      revenueEurTotal: r2(revAll * EUR_PER_USD),
      aiCostEur30,
      aiCostEurTotal: r2(costAll * EUR_PER_USD),
      conversion: share(kpis.maturedPaid, kpis.maturedAccounts),
      profitPerInstallEur: total ? r2(((revAll - costAll) * EUR_PER_USD) / total) : null,
      costPerFreeUserEur30: byBucket30.free ? r2(aiCostEur30.free / byBucket30.free) : null,
      revenuePerPayingEur30: paying ? r2((rev30 * EUR_PER_USD) / paying) : null,
    },
    events30,
    nudges30,
    offers30,
    referrals: { created30: num(refs.c30), credited30: num(refs.cr30), paid30: num(refs.p30), total: num(refs.total), paidTotal: num(refs.paid) },
    guard: { creditHits30: num(hits.n), creditHitsPaid30: num(hits.paid), brakeEvents24h: kpis.brakeEvents24h },
    usage,
    kpis,
    alerts: evaluateKpis(kpis),
    thresholds: METRIC_THRESHOLDS,
  };
}

const BUCKETS = ['free', 'trial', 'paid'] as const;
const QUOTA_KEYS = ['items', 'newItems', 'shopPhotos', 'tryOns', 'avatars', 'styleChat'] as const;
/** Höchstens so viele Konten einzeln auf ihr Kostenkonto prüfen (je eine Abfrage). */
const CREDIT_SAMPLE = 150;
const TIME_STEPS = ['items_1', 'items_5', 'first_outfit', 'studio_open', 'offer_seen', 'trial_start', 'paid'];

/** Nutzung im Detail für die Preis- und Funktionsplanung (nur echte Konten, aktiv in den letzten 30 Tagen). */
async function buildUsage(
  env: Env,
  c: { USERS: string; REAL: string; now: number; from30: string; mau: number; byBucket30: Record<string, number> },
): Promise<UsageReport> {
  const { USERS, REAL, now, from30 } = c;
  const d30 = now - 30 * DAY;

  // Gruppe je Konto = Stand am letzten aktiven Tag im Zeitraum.
  const act = await all<{ user_id: string; bucket: string }>(env, `SELECT user_id, bucket FROM metric_active WHERE day >= ? AND ${REAL} ORDER BY day`, from30);
  const bucketOf = new Map<string, string>();
  for (const a of act) bucketOf.set(a.user_id, a.bucket);
  const activeIds = [...bucketOf.keys()];
  const ACTIVE = `user_id IN (SELECT DISTINCT user_id FROM metric_active WHERE day >= '${from30.replace(/[^\d-]/g, '')}' AND ${REAL})`;

  // Funktionen
  const useRows = await all<{ name: string; users: number; days: number }>(
    env,
    `SELECT name, COUNT(DISTINCT user_id) AS users, COUNT(*) AS days FROM metric_use WHERE day >= ? AND ${REAL} GROUP BY name`,
    from30,
  );
  const cntRows = await all<{ name: string; n: number }>(env, `SELECT name, SUM(n) AS n FROM metric_daily WHERE day >= ? AND name != 'revenue' GROUP BY name`, from30);
  const features = useRows
    .map((u) => ({ name: u.name, users: num(u.users), days: num(u.days), count: num(cntRows.find((r) => r.name === u.name)?.n), share: share(num(u.users), c.mau) }))
    .sort((a, b) => b.users - a.users || b.count - a.count);

  // KI-Aufrufe je Art
  const aiRows = await all<{ kind: string; users: number; calls: number; usd: number }>(
    env,
    `SELECT kind, COUNT(DISTINCT user_id) AS users, COUNT(*) AS calls, SUM(cost_usd) AS usd FROM usage WHERE at >= ? AND ${REAL} GROUP BY kind ORDER BY calls DESC`,
    d30,
  );
  const ai = aiRows.map((r) => ({ kind: r.kind, users: num(r.users), calls: num(r.calls), costEur: r2(num(r.usd) * EUR_PER_USD) }));

  // Bilder und Teile je aktiver Nutzerin (Konten ohne Aufruf zählen mit 0)
  const perKind = await all<{ user_id: string; kind: string; n: number }>(
    env,
    `SELECT user_id, kind, COUNT(*) AS n FROM usage WHERE at >= ? AND kind IN (${Object.keys(IMAGE_KINDS).map(() => '?').join(',')}) AND ${ACTIVE} GROUP BY user_id, kind`,
    d30,
    ...Object.keys(IMAGE_KINDS),
  );
  const newItems = await all<{ user_id: string; n: number }>(env, `SELECT user_id, COUNT(*) AS n FROM garments WHERE created_at >= ? AND shop = 0 AND ${ACTIVE} GROUP BY user_id`, d30);
  const items = await all<{ user_id: string; n: number }>(env, `SELECT user_id, COUNT(*) AS n FROM garments WHERE deleted_at IS NULL AND ${ACTIVE} GROUP BY user_id`);
  const stat = (key: string, label: string, valueOf: (id: string) => number): PerUserStat => {
    const byBucket: PerUserStat['byBucket'] = {};
    for (const b of BUCKETS) {
      const vals = activeIds.filter((id) => bucketOf.get(id) === b).map(valueOf);
      byBucket[b] = { users: vals.length, avg: vals.length ? r2(vals.reduce((x, y) => x + y, 0) / vals.length) : null, median: median(vals), max: vals.length ? Math.max(...vals) : 0 };
    }
    return { key, label, byBucket };
  };
  const kindCount = (kinds: string[]) => (id: string) => perKind.filter((r) => r.user_id === id && kinds.includes(r.kind)).reduce((x, r) => x + num(r.n), 0);
  const perUser: PerUserStat[] = [
    stat('images', 'Bilder gesamt', kindCount(Object.keys(IMAGE_KINDS))),
    stat('try-on', IMAGE_KINDS['try-on'], kindCount(['try-on'])),
    stat('garment-fit', IMAGE_KINDS['garment-fit'], kindCount(['garment-fit'])),
    stat('shop-photo', IMAGE_KINDS['shop-photo'], kindCount(['shop-photo'])),
    stat('avatar', 'Modell (vorn + hinten)', kindCount(['avatar', 'avatar-back'])),
    stat('new-items', 'Neue Teile', (id) => num(newItems.find((r) => r.user_id === id)?.n)),
    stat('items', 'Teile im Schrank', (id) => num(items.find((r) => r.user_id === id)?.n)),
  ];

  // Nah am Limit: dieselbe Rechnung wie die Anzeige in der App (quotaList), nur gesammelt gelesen.
  const userRows = await all<Parameters<typeof toUser>[0]>(env, `SELECT * FROM ${USERS} u WHERE u.id IN (SELECT user_id FROM metric_active WHERE day >= ?)`, from30);
  const counters = await all<{ user_id: string; key: string; period: string; count: number }>(
    env,
    `SELECT user_id, key, period, count FROM counters WHERE ${ACTIVE} AND key IN ('newItems', 'shopPhotos', 'tryOns', 'avatars', 'styleChat', ?, ?, ?, ?)`,
    BONUS_TRY_ONS,
    BONUS_TRY_ONS_USED,
    BONUS_AVATARS,
    BONUS_AVATARS_USED,
  );
  const cnt = new Map(counters.map((r) => [`${r.user_id}|${r.key}|${r.period}`, num(r.count)]));
  const empty = () => Object.fromEntries(BUCKETS.map((b) => [b, { users: 0, near: 0, full: 0 }])) as Record<string, { users: number; near: number; full: number }>;
  const near = new Map<string, Record<string, { users: number; near: number; full: number }>>([...QUOTA_KEYS, 'credit'].map((k) => [k, empty()]));
  const nearUsers = new Set<string>();
  // Familie über den Partner (withFamilyPlan) wird hier nicht aufgelöst: diese Konten zählen mit ihrer eigenen Stufe.
  const users = userRows.map((row) => toUser(row, env, now));
  for (const u of users) {
    const b = bucketOf.get(u.id);
    if (!b || !near.get('items')![b]) continue;
    const p = quotaPeriods(u);
    const get = (key: string, period: string) => cnt.get(`${u.id}|${key}|${period}`) ?? 0;
    const counts: QuotaCounts = {
      items: num(items.find((r) => r.user_id === u.id)?.n),
      newItems: get('newItems', p.newItems),
      shopPhotos: get('shopPhotos', 'lifetime'),
      tryOns: get('tryOns', p.tryOns),
      avatars: get('avatars', p.avatars),
      styleChat: get('styleChat', p.styleChat),
      bonusTryOns: get(BONUS_TRY_ONS, 'lifetime'),
      bonusTryOnsUsed: get(BONUS_TRY_ONS_USED, 'lifetime'),
      bonusAvatars: get(BONUS_AVATARS, 'lifetime'),
      bonusAvatarsUsed: get(BONUS_AVATARS_USED, 'lifetime'),
    };
    for (const q of quotaList(u, counts)) {
      if (q.limit == null || q.limit <= 0) continue;
      const cell = near.get(q.key)![b];
      cell.users++;
      if (q.used >= q.limit * NEAR_LIMIT_SHARE) {
        cell.near++;
        nearUsers.add(u.id);
      }
      if (q.used >= q.limit) cell.full++;
    }
  }

  // Kostenkonto: nur die Konten mit den höchsten Kosten einzeln prüfen (der Rest ist weit weg vom Rahmen).
  const config: GuardConfig = await guardConfig(env);
  const spent = await all<{ id: string; n: number }>(
    env,
    `SELECT substr(key, 7) AS id, n FROM guard_counters WHERE win = 'life' AND key LIKE 'usd:u:%' AND substr(key, 7) IN (SELECT DISTINCT user_id FROM metric_active WHERE day >= ? AND ${REAL}) ORDER BY n DESC LIMIT ${CREDIT_SAMPLE}`,
    from30,
  );
  const minLimit = Math.min(config.freeLifetimeUsd, config.trialLifetimeUsd, config.testerLifetimeUsd);
  const credit = near.get('credit')!;
  for (const b of BUCKETS) credit[b].users = c.byBucket30[b] ?? 0;
  for (const s of spent) {
    const u = users.find((x) => x.id === s.id);
    const b = u && bucketOf.get(u.id);
    if (!u || !b || !credit[b] || num(s.n) < minLimit * NEAR_LIMIT_SHARE) continue;
    const st = await creditStatus(env, config, u);
    if (st.limitUsd > 0 && st.spentUsd >= st.limitUsd * NEAR_LIMIT_SHARE) {
      credit[b].near++;
      nearUsers.add(u.id);
    }
    if (st.limitUsd > 0 && st.spentUsd >= st.limitUsd) credit[b].full++;
  }
  const nearAny: Record<string, number> = { free: 0, trial: 0, paid: 0 };
  for (const id of nearUsers) {
    const b = bucketOf.get(id);
    if (b && b in nearAny) nearAny[b]++;
  }

  // Zeit bis zum Schritt (Konten seit Beginn der Zählung)
  const steps = await all<{ name: string; h: number }>(
    env,
    `SELECT m.name, (m.at - u.created_at) / 3600000.0 AS h FROM metric_marks m JOIN ${USERS} u ON u.id = m.user_id WHERE m.name IN (${TIME_STEPS.map(() => '?').join(',')}) AND m.at >= u.created_at`,
    ...TIME_STEPS,
  );
  const timeTo = TIME_STEPS.map((step) => {
    const hs = steps.filter((r) => r.name === step).map((r) => num(r.h));
    const m = median(hs);
    return { step, label: FUNNEL.find((f) => f.step === step)?.label ?? step, users: hs.length, medianHours: m == null ? null : Math.round(m * 10) / 10 };
  });

  return { features, ai, perUser, nearLimit: [...near].map(([key, byBucket]) => ({ key, byBucket })), nearAny, timeTo, creditSampled: spent.length >= CREDIT_SAMPLE ? CREDIT_SAMPLE : 0 };
}

/** GET /v1/admin/metrics?days=30&format=html|md – Auswertung (nur mit ADMIN_TOKEN); ohne format JSON. */
export async function adminMetrics(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const url = new URL(request.url);
  const days = Math.min(90, Math.max(7, Number(url.searchParams.get('days')) || 30));
  const report = await buildReport(env, Date.now(), days);
  if (url.searchParams.get('format') === 'md') return new Response(renderMarkdown(report), { headers: { 'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store' } });
  if (url.searchParams.get('format') === 'html') {
    return new Response(renderHtml(report), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
        'x-robots-tag': 'noindex, nofollow',
      },
    });
  }
  return json(200, report, { 'cache-control': 'no-store' });
}

// ── Darstellung (Markdown für den täglichen Bericht, HTML für den Browser) ───────────────

const fmtPct = (v: number | null) => (v == null ? '–' : `${Math.round(v * 1000) / 10} %`);
const fmtEur = (v: number | null) => (v == null ? '–' : `${v.toFixed(2).replace('.', ',')} €`);

const QUOTA_LABEL: Record<string, string> = {
  items: 'Teile im Schrank',
  newItems: 'Neue Aufnahmen',
  shopPhotos: 'Shop-Fotos',
  tryOns: 'Anprobe-Fotos',
  avatars: 'Modell-Wechsel',
  styleChat: 'Stil-Chat',
  credit: 'Kostenkonto',
};
const fmtNum = (v: number | null) => (v == null ? '–' : String(Math.round(v * 10) / 10).replace('.', ','));
const fmtHours = (h: number | null) => (h == null ? '–' : h < 1 ? `${Math.round(h * 60)} Min.` : h < 48 ? `${fmtNum(h)} Std.` : `${fmtNum(h / 24)} Tage`);

/** Abschnitte „Nutzung im Detail“ (für Preise und Funktionen). */
function renderUsageMarkdown(u: UsageReport | undefined, lines: string[]): void {
  if (!u) return;
  lines.push('', '## Funktionen (30 Tage)', '');
  if (u.features.length) {
    lines.push('| Schritt | Nutzerinnen | Anteil an Aktiven | Tage mit Nutzung | Anzahl |', '|---|---:|---:|---:|---:|');
    for (const f of u.features) lines.push(`| ${f.name} | ${f.users} | ${fmtPct(f.share)} | ${f.days} | ${f.count} |`);
  } else lines.push('Noch keine Schritte gemeldet.');
  if (u.ai.length) {
    lines.push('', '## KI-Aufrufe je Art (30 Tage)', '', '| Art | Nutzerinnen | Aufrufe | Kosten |', '|---|---:|---:|---:|');
    for (const a of u.ai) lines.push(`| ${a.kind} | ${a.users} | ${a.calls} | ${fmtEur(a.costEur)} |`);
  }
  lines.push('', '## Je aktiver Nutzerin (30 Tage): Durchschnitt / Median / Höchstwert', '', '| | kostenlos | Probezeit | zahlend |', '|---|---|---|---|');
  for (const p of u.perUser) {
    const cell = (b: string) => {
      const v = p.byBucket[b];
      return v && v.users ? `${fmtNum(v.avg)} / ${fmtNum(v.median)} / ${v.max}` : '–';
    };
    lines.push(`| ${p.label} | ${cell('free')} | ${cell('trial')} | ${cell('paid')} |`);
  }
  lines.push('', '## Nah am Limit (aktive Konten, 80 % oder mehr / ganz voll)', '', '| Kontingent | kostenlos | Probezeit | zahlend |', '|---|---|---|---|');
  for (const q of u.nearLimit) {
    const cell = (b: string) => {
      const v = q.byBucket[b];
      return v && v.users ? `${v.near} / ${v.full} von ${v.users}` : '–';
    };
    lines.push(`| ${QUOTA_LABEL[q.key] ?? q.key} | ${cell('free')} | ${cell('trial')} | ${cell('paid')} |`);
  }
  lines.push(`| Mindestens eins ≥ 80 % | ${u.nearAny.free ?? 0} | ${u.nearAny.trial ?? 0} | ${u.nearAny.paid ?? 0} |`);
  if (u.creditSampled) lines.push('', `Kostenkonto: nur die ${u.creditSampled} Konten mit den höchsten KI-Kosten geprüft.`);
  lines.push('', '## Zeit bis zum Schritt (Median ab Kontoanlage)', '', '| Schritt | Konten | Median |', '|---|---:|---:|');
  for (const t of u.timeTo) lines.push(`| ${t.label} | ${t.users} | ${fmtHours(t.medianHours)} |`);
}

/** Bericht als Markdown (gleiche Inhalte wie die HTML-Seite; der Workflow legt ihn als BERICHT.md ab). */
export function renderMarkdown(r: MetricsReport): string {
  const lines: string[] = [];
  const stamp = new Date(r.generatedAt).toISOString().slice(0, 16).replace('T', ' ');
  lines.push(`# Tuckly Kennzahlen (${stamp} UTC)`, '');
  if (r.alerts.length) {
    lines.push('## ⚠️ Auffällig', '');
    for (const a of r.alerts) lines.push(`- ${a.text}`);
  } else lines.push('## ✅ Alles im Rahmen', '', 'Keine Schwelle überschritten (oder noch zu wenig Daten für eine Aussage).');
  lines.push('', '## Überblick', '');
  lines.push('| Kennzahl | Wert |', '|---|---|');
  lines.push(`| Konten gesamt | ${r.accounts.total} |`, `| Neu (24 Std. / 7 / 30 Tage) | ${r.accounts.new1} / ${r.accounts.new7} / ${r.accounts.new30} |`);
  lines.push(`| Aktiv heute / 7 Tage / 30 Tage | ${r.active.dau} / ${r.active.wau} / ${r.active.mau} |`);
  lines.push(`| Aktiv 30 Tage: kostenlos / Probezeit / zahlend | ${r.active.byBucket30.free} / ${r.active.byBucket30.trial} / ${r.active.byBucket30.paid} |`);
  lines.push(`| Zahlend jetzt | ${r.now.paying} (${Object.entries(r.now.byPlan).map(([p, n]) => `${p} ${n}`).join(', ') || '–'}) |`, `| Probezeit im Store | ${r.now.storeTrial} |`);
  lines.push(`| Umwandlung (Konten > 14 Tage) | ${fmtPct(r.money.conversion)} |`);
  lines.push(`| Erlös netto 30 Tage / gesamt | ${fmtEur(r.money.revenueEur30)} / ${fmtEur(r.money.revenueEurTotal)} |`);
  lines.push(`| KI-Kosten 30 Tage (kostenlos / Probe / zahlend) | ${fmtEur(r.money.aiCostEur30.free)} / ${fmtEur(r.money.aiCostEur30.trial)} / ${fmtEur(r.money.aiCostEur30.paid)} |`);
  lines.push(`| Kosten je aktiver Gratisnutzerin (30 Tage) | ${fmtEur(r.money.costPerFreeUserEur30)} |`);
  lines.push(`| Erlös je Zahlender (30 Tage) | ${fmtEur(r.money.revenuePerPayingEur30)} |`);
  lines.push(`| Gewinn je Installation (gesamt) | ${fmtEur(r.money.profitPerInstallEur)} |`);
  lines.push(`| Kündigungen / Rückkehr (30 Tage) | ${r.events30.cancel ?? 0} / ${r.events30.return ?? 0} |`);
  lines.push(`| Kostenkonto-Treffer (30 Tage, davon zahlend) | ${r.guard.creditHits30} (${r.guard.creditHitsPaid30}) |`);
  lines.push(`| Einladungen 30 Tage (angenommen / bezahlt) | ${r.referrals.created30} (${r.referrals.credited30} / ${r.referrals.paid30}) |`);
  if (r.hidden.accounts) {
    const since = r.hidden.since ? ` Gezählt wird ab ${r.hidden.since}.` : '';
    lines.push('', `Nicht mitgezählt: ${r.hidden.accounts} Test- und Altkonten (KI-Kosten bisher ${fmtEur(r.hidden.aiCostEurTotal)}) und Testkäufe.${since}`);
  }
  lines.push('', `## Trichter (Konten der letzten ${r.days} Tage)`, '', '| Schritt | Konten | Anteil |', '|---|---:|---:|');
  for (const f of r.funnel.window) lines.push(`| ${f.label} | ${f.users} | ${fmtPct(f.share)} |`);
  lines.push('', '## Kohorten nach Woche der Anlage', '', '| Woche | Konten | 1 Teil | 5 Teile | Outfit | Studio | Angebot | Probe | Bezahlt | Tag 7 | Tag 28 |', '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const c of r.cohorts) {
    const s = c.steps;
    lines.push(`| ${c.week} | ${c.accounts} | ${fmtPct(s.items_1)} | ${fmtPct(s.items_5)} | ${fmtPct(s.first_outfit)} | ${fmtPct(s.studio_open)} | ${fmtPct(s.offer_seen)} | ${fmtPct(s.trial_start)} | ${fmtPct(s.paid)} | ${fmtPct(c.d7)} | ${fmtPct(c.d28)} |`);
  }
  if (r.nudges30.length) {
    lines.push('', '## Hinweise (30 Tage)', '', '| Art | zugestellt | geöffnet | Quote |', '|---|---:|---:|---:|');
    for (const n of r.nudges30) lines.push(`| ${n.kind} | ${n.sent} | ${n.opened} | ${fmtPct(n.openRate)} |`);
  }
  if (r.offers30.length) {
    lines.push('', '## Abo-Angebote gesehen (30 Tage, nach Ort)', '', '| Ort | gesehen |', '|---|---:|');
    for (const o of r.offers30) lines.push(`| ${o.kind} | ${o.seen} |`);
  }
  renderUsageMarkdown(r.usage, lines);
  lines.push('', `## Tagesaktive (${r.days} Tage)`, '', '| Tag | gesamt | kostenlos | Probe | zahlend |', '|---|---:|---:|---:|---:|');
  for (const d of [...r.active.daily].reverse().slice(0, 14)) lines.push(`| ${d.day} | ${d.total} | ${d.free} | ${d.trial} | ${d.paid} |`);
  lines.push('', '_Anonym gezählt auf dem eigenen Server (keine Werbe-Tracker). Schwellen: src/domain/metrics.ts._');
  return lines.join('\n') + '\n';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Sehr einfache Seite: Markdown-Tabellen in HTML. */
export function renderHtml(r: MetricsReport): string {
  const md = renderMarkdown(r).split('\n');
  const out: string[] = [];
  let table: string[][] | null = null;
  const flush = () => {
    if (!table) return;
    const [head, , ...rows] = table;
    out.push(`<table><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`);
    table = null;
  };
  for (const line of md) {
    if (line.startsWith('|')) {
      (table ??= []).push(line.slice(1, -1).split('|').map((c) => c.trim()));
      continue;
    }
    flush();
    if (line.startsWith('# ')) out.push(`<h1>${esc(line.slice(2))}</h1>`);
    else if (line.startsWith('## ')) out.push(`<h2>${esc(line.slice(3))}</h2>`);
    else if (line.startsWith('- ')) out.push(`<p class="warn">${esc(line.slice(2))}</p>`);
    else if (line.trim()) out.push(`<p>${esc(line.replace(/_/g, ''))}</p>`);
  }
  flush();
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tuckly Kennzahlen</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:24px auto;max-width:960px;padding:0 16px;color:#222}table{border-collapse:collapse;margin:8px 0 20px;width:100%}th,td{border-bottom:1px solid #e5e5e5;padding:6px 8px;text-align:left}td:not(:first-child),th:not(:first-child){text-align:right}.warn{background:#fff4e5;border-left:4px solid #f59e0b;padding:8px 12px}h2{margin-top:28px}</style></head><body>${out.join('\n')}</body></html>`;
}


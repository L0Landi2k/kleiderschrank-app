import { claudeCostUsd, imageCost, type UsageKind } from '../../src/domain/costs';
import { TRY_ON_CHECK_MAX_TOKENS } from '../../src/domain/tryOnCheck';
import { PLAN_IDS, PLANS, periodKey, planEconomics, type PlanId } from '../../src/domain/plans';

import type { User } from './auth';
import { HttpError, json, readJson, requireAdmin, sha256, type Env } from './http';

/**
 * Kostenschutz: Kein Konto und kein Angreifer darf unbegrenzte KI-Kosten verursachen,
 * auch wenn das Anbieter-Guthaben später automatisch aufgeladen wird.
 *
 * Schichten (zusätzlich zu den Kontingenten in quota.ts):
 * 1. Anfrage-Prüfung: nur erlaubte Felder, begrenzte Ausgabe, Bild- und Textmenge (validateClaude/validateGemini).
 * 2. Anfragen je Minute/Stunde je Konto und je IP-Adresse.
 * 3. Ausgabendeckel in US-Dollar je Konto (Tag/Monat), für alle Testkonten zusammen (Tag) und global (Tag = Notbremse).
 *    Vor dem Aufruf wird die Obergrenze der möglichen Kosten reserviert (parallel abgeschickte Anfragen können den
 *    Deckel so nicht überholen), danach auf die echten Kosten korrigiert.
 * 4. Kostenkonto: Über die ganze Lebenszeit eines Kontos darf die KI höchstens `trialLifetimeUsd` (unser
 *    Einsatz für eine neue Kundin; ohne Abo nur `freeLifetimeUsd`) plus `creditShare` × Nettoerlös (was nach MwSt. und Store-Gebühr bei uns ankommt)
 *    kosten. So zahlen wir bei keinem Abo drauf, egal wie viel jemand nutzt. Nicht verbrauchtes Budget spart sich an.
 * 5. Auffälligkeiten in guard_events, Warnungen an ALERT_WEBHOOK_URL (ntfy, Discord, Slack oder beliebiger Empfänger).
 *
 * Für die Entwicklung: Alle Grenzwerte haben Standardwerte hier, lassen sich per Variable GUARD_CONFIG (JSON) und zur
 * Laufzeit ohne Deploy über POST /v1/admin/guard ändern. Entwickler-Konten (devAccounts bzw. GUARD_DEV_ACCOUNTS) haben
 * hohe eigene Deckel und keine Anfragebremse. `enabled: false` schaltet Deckel und Bremsen ab (Ausgaben werden weiter
 * gezählt), `paused: true` stoppt alle KI-Aufrufe (Not-Aus).
 */

export interface GuardConfig {
  /** false = Deckel und Bremsen aus (Notfall-Override); Ausgaben werden trotzdem gezählt. */
  enabled: boolean;
  /** true = alle KI-Aufrufe gestoppt (Not-Aus). */
  paused: boolean;
  /** Entwickler-Konten laufen auch bei Not-Aus weiter. */
  pauseExemptsDevs: boolean;
  /** Notbremse: Ausgaben aller Konten zusammen je Tag (UTC). */
  globalDayUsd: number;
  /** Alle Konten in der Testphase zusammen je Tag (Schutz gegen massenhaft angelegte Konten). */
  trialDayUsd: number;
  /** Je Konto und Tag bzw. Monat, nach Stufe. */
  userDayUsd: Record<PlanId, number>;
  userMonthUsd: Record<PlanId, number>;
  /** Entwickler-/Test-Konten (Konto-IDs): eigene, hohe Deckel, keine Anfragebremse, keine Testphasen-Grenze. */
  devAccounts: string[];
  devDayUsd: number;
  devMonthUsd: number;
  /** KI-Anfragen je Konto. */
  userPerMinute: number;
  userPerHour: number;
  /** KI-Anfragen je IP-Adresse (mehrere Konten im selben WLAN zusammen). */
  ipPerMinute: number;
  /** Neue Konten je IP-Adresse und Tag, ab denen das Anlegen ganz abgelehnt wird (Testphase-Bremse siehe auth.ts). */
  signupsPerIpDay: number;
  /** Höchstwert für max_tokens (Claude) bzw. maxOutputTokens (Gemini). */
  maxOutputTokens: number;
  /** Bilder je Anfrage. */
  maxImages: number;
  /** Text je Anfrage (Zeichen, ohne Bilddaten). */
  maxTextChars: number;
  /** Erlaubte Bildgrößen der Bildmodelle (imageConfig.imageSize); ohne Angabe = 1K. */
  imageSizes: string[];
  /** Bild-KI ohne Bild (z. B. Inhaltsfilter) gibt das Kontingent zurück – höchstens so oft je Konto und Tag. */
  refundsPerDay: number;
  /** Kostenkonto: Anteil des Nettoerlöses, den die KI je Konto höchstens kosten darf (0,5 = 50 %). */
  creditShare: number;
  /** Kostenkonto: Startguthaben jedes Kontos (Testphase); gilt auch nach dem Kauf weiter, wird nicht doppelt gewährt. */
  trialLifetimeUsd: number;
  /** Kostenkonto der kostenlosen Stufe: so viel darf ein Konto ohne Abo über die Lebenszeit höchstens kosten. */
  freeLifetimeUsd: number;
  /** Kostenkonto je Tester-Konto im Pilottest (review.ts): fester Rahmen, Testkäufe zählen nicht dazu. */
  testerLifetimeUsd: number;
  /** Warnung, wenn die globalen Tagesausgaben diese Anteile von globalDayUsd erreichen. */
  alertThresholds: number[];
}

/**
 * Standardwerte. Die Konto-Deckel liegen über dem, was eine Nutzerin im Rahmen ihrer Kontingente
 * realistisch an einem Tag/Monat verbraucht (Teil komplett ca. 17 Cent, Anprobe 4 Cent), aber weit
 * unter „unbegrenzt“.
 */
export const GUARD_DEFAULTS: GuardConfig = {
  enabled: true,
  paused: false,
  pauseExemptsDevs: true,
  globalDayUsd: 40,
  trialDayUsd: 15,
  userDayUsd: { free: 3, plus: 10, premium: 15, family: 10 },
  userMonthUsd: { free: 6, plus: 30, premium: 50, family: 30 },
  devAccounts: [],
  devDayUsd: 40,
  devMonthUsd: 300,
  userPerMinute: 30,
  userPerHour: 600,
  ipPerMinute: 300,
  signupsPerIpDay: 60,
  maxOutputTokens: 8000,
  maxImages: 12,
  maxTextChars: 200_000,
  imageSizes: ['1K'],
  refundsPerDay: 15,
  creditShare: 0.5,
  trialLifetimeUsd: 3.5,
  freeLifetimeUsd: 1.5,
  testerLifetimeUsd: 12,
  alertThresholds: [0.5, 0.8, 1],
};

// ---------------------------------------------------------------------------
// Grenzwerte laden: Standard ← GUARD_CONFIG (Variable) ← guard_config (D1, zur Laufzeit)

type Overrides = Partial<Record<keyof GuardConfig, unknown>>;

function merge(base: GuardConfig, over: Overrides): GuardConfig {
  const out: GuardConfig = { ...base, userDayUsd: { ...base.userDayUsd }, userMonthUsd: { ...base.userMonthUsd } };
  for (const key of Object.keys(over) as (keyof GuardConfig)[]) {
    const value = over[key];
    const current = base[key];
    if (value == null || !(key in base)) continue;
    if (typeof current === 'boolean' && typeof value === 'boolean') (out as unknown as Record<string, unknown>)[key] = value;
    else if (typeof current === 'number' && typeof value === 'number' && Number.isFinite(value) && value >= 0) (out as unknown as Record<string, unknown>)[key] = value;
    else if (key === 'userDayUsd' || key === 'userMonthUsd') {
      if (typeof value !== 'object') continue;
      for (const plan of PLAN_IDS) {
        const v = (value as Record<string, unknown>)[plan];
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[key][plan] = v;
      }
    } else if (key === 'devAccounts' || key === 'imageSizes') {
      if (Array.isArray(value)) out[key] = value.filter((v): v is string => typeof v === 'string' && v.length <= 64);
    } else if (key === 'alertThresholds') {
      if (Array.isArray(value)) out[key] = value.filter((v): v is number => typeof v === 'number' && v > 0 && v <= 10).sort((a, b) => a - b);
    }
  }
  return out;
}

function parseJson(text: string | undefined | null): Overrides {
  if (!text) return {};
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Overrides) : {};
  } catch {
    console.error('Kostenschutz: GUARD_CONFIG ist kein gültiges JSON');
    return {};
  }
}

let cache: { at: number; config: GuardConfig } | null = null;
const CACHE_MS = 30_000;

async function storedOverrides(env: Env): Promise<Overrides> {
  try {
    const row = await env.DB.prepare('SELECT json FROM guard_config WHERE id = 1').first<{ json: string }>();
    return parseJson(row?.json);
  } catch {
    return {};
  }
}

export async function guardConfig(env: Env): Promise<GuardConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.config;
  let config = merge(GUARD_DEFAULTS, parseJson(env.GUARD_CONFIG));
  const fromEnv = (env.GUARD_DEV_ACCOUNTS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  config = merge(config, await storedOverrides(env));
  config.devAccounts = [...new Set([...config.devAccounts, ...fromEnv])];
  cache = { at: Date.now(), config };
  return config;
}

// ---------------------------------------------------------------------------
// Zähler

const MINUTE = 60_000;
const HOUR = 3600_000;
const DAY = 86400_000;

const dayWin = (now: number) => new Date(now).toISOString().slice(0, 10);
const monthWin = (now: number) => periodKey(now);

/** Betrag hinzufügen, sofern das Limit danach nicht überschritten ist (atomar). */
async function addCapped(env: Env, key: string, win: string, amount: number, limit: number, expiresAt: number): Promise<boolean> {
  const res = await env.DB.prepare(
    `INSERT INTO guard_counters (key, win, n, expires_at) SELECT ?1, ?2, ?3, ?5 WHERE ?3 <= ?4
     ON CONFLICT (key, win) DO UPDATE SET n = n + excluded.n WHERE n + excluded.n <= ?4`,
  )
    .bind(key, win, amount, limit, expiresAt)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

function addStatement(env: Env, key: string, win: string, amount: number, expiresAt: number) {
  return env.DB.prepare(
    `INSERT INTO guard_counters (key, win, n, expires_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (key, win) DO UPDATE SET n = n + excluded.n RETURNING n`,
  ).bind(key, win, amount, expiresAt);
}

async function read(env: Env, key: string, win: string): Promise<number> {
  const row = await env.DB.prepare('SELECT n FROM guard_counters WHERE key = ? AND win = ?').bind(key, win).first<{ n: number }>();
  return row?.n ?? 0;
}

/** Marke setzen; true nur beim ersten Mal im Zeitfenster (für „nur einmal melden“). */
async function firstTime(env: Env, key: string, win: string, expiresAt: number): Promise<boolean> {
  const res = await env.DB.prepare('INSERT OR IGNORE INTO guard_counters (key, win, n, expires_at) VALUES (?, ?, 1, ?)').bind(key, win, expiresAt).run();
  return (res.meta.changes ?? 0) > 0;
}

// ---------------------------------------------------------------------------
// Auffälligkeiten und Warnungen

export async function logEvent(env: Env, type: string, userId: string | null, ipHash: string | null, detail: string, onceKey?: string): Promise<boolean> {
  try {
    const now = Date.now();
    if (onceKey && !(await firstTime(env, `once:${type}:${onceKey}`, `h${Math.floor(now / HOUR)}`, now + 2 * HOUR))) return false;
    await env.DB.prepare('INSERT INTO guard_events (at, type, user_id, ip_hash, detail) VALUES (?, ?, ?, ?, ?)')
      .bind(now, type, userId, ipHash, detail.slice(0, 500))
      .run();
    return true;
  } catch (e) {
    console.error('Kostenschutz: Ereignis nicht gespeichert', e);
    return false;
  }
}

/** Warnung an den Betreiber: Protokoll, Tabelle und (falls gesetzt) ALERT_WEBHOOK_URL. */
export async function alert(env: Env, title: string, text: string): Promise<void> {
  console.error(`[Kostenschutz] ${title}: ${text}`);
  await logEvent(env, 'alert', null, null, `${title}: ${text}`);
  const url = env.ALERT_WEBHOOK_URL;
  if (!url) return;
  try {
    const message = `${title}\n${text}`;
    const body = /discord(app)?\.com\/api\/webhooks/.test(url)
      ? JSON.stringify({ content: message })
      : /hooks\.slack\.com/.test(url)
        ? JSON.stringify({ text: message })
        : text;
    const headers: Record<string, string> = /discord|slack/.test(url)
      ? { 'content-type': 'application/json' }
      : { 'content-type': 'text/plain; charset=utf-8', title: /^[\x20-\x7e]*$/.test(title) ? title : 'Kleiderschrank Kostenschutz', priority: 'high', tags: 'warning' };
    await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(5000) });
  } catch (e) {
    console.error('Kostenschutz: Warnung nicht zugestellt', e);
  }
}

// ---------------------------------------------------------------------------
// Fehler

function guardError(message: string, retryAfterSec: number, extra: Record<string, unknown> = {}): HttpError {
  // x-should-retry: Das Anthropic-SDK der App wiederholt dann nicht automatisch.
  return new HttpError(429, 'rate_limit_error', message, { guard: true, ...extra }, { 'retry-after': String(retryAfterSec), 'x-should-retry': 'false' });
}

const MSG = {
  paused: 'Die KI macht gerade eine kurze Pause. Bitte versuche es später noch einmal.',
  global: 'Die KI ist gerade stark ausgelastet. Bitte versuche es später noch einmal.',
  trial: 'Die KI ist heute für Testkonten ausgelastet. Bitte versuche es morgen noch einmal – mit Plus oder Premium geht es sofort weiter.',
  userDay: 'Du hast heute schon sehr viel erzeugt. Morgen geht es weiter.',
  userMonth: 'Du hast diesen Monat außergewöhnlich viel erzeugt. Ab dem Monatsersten geht es weiter.',
  creditTrial: 'Dein Testkontingent für KI-Bilder ist aufgebraucht. Mit Plus oder Premium geht es sofort weiter.',
  credit: 'Dein KI-Kontingent für diesen Abrechnungszeitraum ist aufgebraucht. Mit der nächsten Verlängerung geht es weiter.',
  rate: 'Zu viele Anfragen in kurzer Zeit. Bitte kurz warten und erneut versuchen.',
};

// ---------------------------------------------------------------------------
// Ablauf je KI-Aufruf

export interface Spend {
  /** Echte Kosten melden (0 = Aufruf gescheitert). Korrigiert die Reservierung. */
  finish(actualUsd: number): Promise<void>;
}

async function ipHashOf(request: Request | null, now: number): Promise<string | null> {
  const ip = request?.headers.get('cf-connecting-ip');
  return ip ? sha256(`gip:${dayWin(now)}:${ip}`) : null;
}

export const isDev = (config: GuardConfig, userId: string) => config.devAccounts.includes(userId);

// ---------------------------------------------------------------------------
// Kostenkonto

const LIFE = 'life';
const FOREVER = 100 * 365 * 86400_000;

/** Nettoerlös des aktuellen Abos für einen Abrechnungszeitraum (Mindestwert, falls noch keine Kaufmeldung da ist). */
function planNetUsd(user: User): number {
  if (user.plan === 'free') return 0;
  const e = planEconomics(PLANS[user.plan]);
  return user.billingPeriod === 'month' ? e.netMonthUsd : e.netYearUsd;
}

/** Nettoerlös gutschreiben (negativ = Erstattung). `eventId` verhindert doppelte Buchung bei wiederholten Meldungen. */
export async function addCredit(env: Env, userId: string, usd: number, eventId?: string): Promise<boolean> {
  if (!Number.isFinite(usd) || usd === 0) return false;
  const now = Date.now();
  if (eventId && !(await firstTime(env, `credit:evt:${eventId}`, LIFE, now + FOREVER))) return false;
  await addStatement(env, `credit:u:${userId}`, LIFE, usd, now + FOREVER).run();
  return true;
}

export interface CreditStatus {
  /** Gebuchter Nettoerlös (USD). */
  earnedUsd: number;
  /** Erlaubte KI-Kosten über die Lebenszeit. */
  limitUsd: number;
  /** Bisherige KI-Kosten über die Lebenszeit. */
  spentUsd: number;
}

/** Guthaben je Extra-Anprobe (Bild plus Prüfung, aufgerundet). */
const FREE_BONUS_TRY_ON_USD = 0.06;

export async function creditStatus(env: Env, config: GuardConfig, user: User): Promise<CreditStatus> {
  const [earned, spent] = await Promise.all([read(env, `credit:u:${user.id}`, LIFE), read(env, `usd:u:${user.id}`, LIFE)]);
  // Pilottest: fester Rahmen, unabhängig von der Stufe und von Testkäufen (dort fließt kein Geld).
  if (user.testerUntil) return { earnedUsd: earned, limitUsd: config.testerLifetimeUsd, spentUsd: spent };
  // Ohne Abo: kleines festes Guthaben. Gratis-Probezeit im Store: Startguthaben, aber noch kein Mindestwert aus dem
  // Abo-Preis (es ist noch kein Geld geflossen). Bezahlt: Startguthaben plus Anteil am Nettoerlös.
  if (user.plan === 'free') {
    // Extra-Anproben aus Einladungen sind versprochen und müssen einlösbar bleiben.
    const bonus = await env.DB.prepare("SELECT count FROM counters WHERE user_id = ? AND key = 'bonusTryOns' AND period = 'lifetime'").bind(user.id).first<{ count: number }>();
    const bonusUsd = (bonus?.count ?? 0) * FREE_BONUS_TRY_ON_USD;
    return { earnedUsd: earned, limitUsd: config.freeLifetimeUsd + bonusUsd + config.creditShare * Math.max(0, earned), spentUsd: spent };
  }
  if (user.plan === 'family') {
    // Familie: ein Kostenkonto für beide Erwachsenen. Verdient hat das zahlende Konto, ausgegeben haben beide zusammen.
    const other =
      user.sharedFrom ??
      (
        await env.DB.prepare('SELECT o.user_id AS id FROM household_members me JOIN household_members o ON o.household_id = me.household_id AND o.user_id != me.user_id WHERE me.user_id = ?')
          .bind(user.id)
          .first<{ id: string }>()
      )?.id;
    if (other) {
      const [payerEarned, otherSpent] = await Promise.all([user.sharedFrom ? read(env, `credit:u:${other}`, LIFE) : earned, read(env, `usd:u:${other}`, LIFE)]);
      const base = user.storeTrial ? payerEarned : Math.max(payerEarned, planNetUsd(user));
      // Die zweite Person bringt ihr kleines Startguthaben der kostenlosen Stufe mit (das hat sie evtl. schon verbraucht).
      const total = config.trialLifetimeUsd + config.freeLifetimeUsd + config.creditShare * Math.max(0, base);
      return { earnedUsd: payerEarned, limitUsd: Math.max(0, total - otherSpent), spentUsd: spent };
    }
  }
  const base = user.storeTrial ? earned : Math.max(earned, planNetUsd(user));
  return { earnedUsd: earned, limitUsd: config.trialLifetimeUsd + config.creditShare * Math.max(0, base), spentUsd: spent };
}

/**
 * Vor jedem KI-Aufruf: Not-Aus, Anfragebremse, Ausgabendeckel. Reserviert `estimateUsd` (Obergrenze der Kosten)
 * und liefert `finish`, das auf die echten Kosten korrigiert.
 */
export async function guardBegin(env: Env, user: User, request: Request | null, kind: UsageKind, estimateUsd: number, ctx?: ExecutionContext): Promise<Spend> {
  const config = await guardConfig(env);
  const now = Date.now();
  const dev = isDev(config, user.id);
  const ipHash = await ipHashOf(request, now);
  const trial = (user.plan === 'free' || user.storeTrial) && !dev;
  const background = (p: Promise<unknown>) => (ctx ? ctx.waitUntil(p) : p);

  if (config.paused && !(dev && config.pauseExemptsDevs)) {
    await logEvent(env, 'paused', user.id, ipHash, kind, `${user.id}`);
    throw guardError(MSG.paused, 600, { reason: 'paused' });
  }

  // Anfragebremse (zählt auch abgelehnte Versuche)
  if (config.enabled && !dev) {
    const m = `m${Math.floor(now / MINUTE)}`;
    const h = `h${Math.floor(now / HOUR)}`;
    const statements = [addStatement(env, `rq:u:${user.id}`, m, 1, now + 2 * MINUTE), addStatement(env, `rq:u:${user.id}`, h, 1, now + 2 * HOUR)];
    if (ipHash) statements.push(addStatement(env, `rq:ip:${ipHash}`, m, 1, now + 2 * MINUTE));
    const results = await env.DB.batch<{ n: number }>(statements);
    const [perMin, perHour, perIp] = results.map((r) => r.results?.[0]?.n ?? 0);
    const over = perMin > config.userPerMinute ? 'user_minute' : perHour > config.userPerHour ? 'user_hour' : ipHash && perIp > config.ipPerMinute ? 'ip_minute' : null;
    if (over) {
      await logEvent(env, 'rate_limit', user.id, ipHash, `${over} (${kind})`, `${user.id}:${over}`);
      throw guardError(MSG.rate, over === 'user_hour' ? 600 : 60, { reason: over });
    }
  }

  // Ausgaben reservieren (atomar je Topf; bei Ablehnung die schon reservierten Töpfe zurücknehmen)
  const est = Math.max(0, estimateUsd);
  const day = dayWin(now);
  const month = monthWin(now);
  const credit = dev ? null : await creditStatus(env, config, user);
  const pots: { key: string; win: string; limit: number; expires: number; reason: keyof typeof MSG }[] = [
    { key: `usd:u:${user.id}`, win: day, limit: dev ? config.devDayUsd : config.userDayUsd[user.plan], expires: now + 3 * DAY, reason: 'userDay' },
    { key: `usd:u:${user.id}`, win: month, limit: dev ? config.devMonthUsd : config.userMonthUsd[user.plan], expires: now + 40 * DAY, reason: 'userMonth' },
    ...(credit ? [{ key: `usd:u:${user.id}`, win: LIFE, limit: credit.limitUsd, expires: now + FOREVER, reason: (user.plan === 'free' || user.storeTrial ? 'creditTrial' : 'credit') as keyof typeof MSG }] : []),
    ...(trial ? [{ key: 'usd:trial', win: day, limit: config.trialDayUsd, expires: now + 40 * DAY, reason: 'trial' as const }] : []),
    { key: 'usd:global', win: day, limit: config.globalDayUsd, expires: now + 400 * DAY, reason: 'global' },
  ];
  const taken: typeof pots = [];
  for (const pot of pots) {
    const ok = config.enabled ? await addCapped(env, pot.key, pot.win, est, pot.limit, pot.expires) : (await addStatement(env, pot.key, pot.win, est, pot.expires).run(), true);
    if (ok) {
      taken.push(pot);
      continue;
    }
    if (taken.length) await env.DB.batch(taken.map((p) => addStatement(env, p.key, p.win, -est, p.expires)));
    const spent = await read(env, pot.key, pot.win);
    const detail = `${pot.reason}: ${spent.toFixed(2)} von ${pot.limit} USD (${kind}, Reserve ${est.toFixed(3)})`;
    if (pot.reason === 'global' || pot.reason === 'trial') {
      if (await firstTime(env, `alert:trip:${pot.reason}`, day, now + 3 * DAY)) {
        background(alert(env, pot.reason === 'global' ? 'Notbremse: KI-Aufrufe gestoppt' : 'Testkonten-Deckel erreicht', `Tagesausgaben ${spent.toFixed(2)} USD, Grenze ${pot.limit} USD. Ab 0 Uhr UTC läuft es wieder; erhöhen per /v1/admin/guard.`));
      }
      await logEvent(env, `cap_${pot.reason}`, user.id, ipHash, detail, `${user.id}:${pot.reason}`);
    } else if (pot.reason === 'credit' || pot.reason === 'creditTrial') {
      // Erwartetes Verhalten (Kostenkonto leer), keine Warnung.
      await logEvent(env, `cap_${pot.reason}`, user.id, ipHash, detail, `${user.id}:${pot.reason}`);
    } else if (await logEvent(env, `cap_${pot.reason}`, user.id, ipHash, detail, `${user.id}:${pot.reason}`)) {
      // Ein einzelnes Konto am Deckel ist ungewöhnlich: einmal je Stunde melden.
      background(alert(env, 'Konto am Kostendeckel', `${user.id} (${user.plan}) ${detail}`));
    }
    throw guardError(MSG[pot.reason], pot.reason === 'userMonth' || pot.reason === 'credit' || pot.reason === 'creditTrial' ? 86400 : 3600, { reason: pot.reason });
  }

  let done = false;
  return {
    async finish(actualUsd: number) {
      if (done) return;
      done = true;
      const actual = Number.isFinite(actualUsd) && actualUsd >= 0 ? actualUsd : est;
      const diff = actual - est;
      try {
        if (diff !== 0) await env.DB.batch(taken.map((p) => addStatement(env, p.key, p.win, diff, p.expires)));
        await checkThresholds(env, config, day, now, background);
      } catch (e) {
        console.error('Kostenschutz: Korrektur fehlgeschlagen', e);
      }
    },
  };
}

async function checkThresholds(env: Env, config: GuardConfig, day: string, now: number, background: (p: Promise<unknown>) => unknown): Promise<void> {
  if (!config.alertThresholds.length || config.globalDayUsd <= 0) return;
  const spent = await read(env, 'usd:global', day);
  for (const t of config.alertThresholds) {
    if (spent < t * config.globalDayUsd) break;
    if (await firstTime(env, `alert:global:${t}`, day, now + 3 * DAY)) {
      background(alert(env, `KI-Tagesausgaben bei ${Math.round(t * 100)} %`, `${spent.toFixed(2)} von ${config.globalDayUsd} USD heute (UTC). Ab 100 % stoppt die Notbremse alle KI-Aufrufe bis 0 Uhr UTC.`));
    }
  }
}

/** Bild-KI ohne Bild: Kontingent zurückgeben? Begrenzt je Konto und Tag, sonst ließe sich endlos kostenlos aufrufen. */
export async function allowRefund(env: Env, user: User): Promise<boolean> {
  const config = await guardConfig(env);
  if (!config.enabled || isDev(config, user.id)) return true;
  const now = Date.now();
  if (await addCapped(env, `refund:u:${user.id}`, dayWin(now), 1, config.refundsPerDay, now + 3 * DAY)) return true;
  await logEvent(env, 'refund_limit', user.id, null, `mehr als ${config.refundsPerDay} Bild-Aufrufe ohne Bild heute`, user.id);
  return false;
}

// ---------------------------------------------------------------------------
// Anfragen prüfen und Kosten nach oben abschätzen

class Rejected extends HttpError {
  constructor(public reason: string) {
    super(400, 'invalid_request_error', 'Anfrage nicht erlaubt.', { reason });
  }
}

/** Abgelehnte Anfragen als Auffälligkeit festhalten (je Konto und Grund höchstens einmal je Stunde). */
async function logged<T>(env: Env, user: User, check: () => Promise<T>): Promise<T> {
  try {
    return await check();
  } catch (e) {
    if (e instanceof Rejected) await logEvent(env, 'rejected', user.id, null, e.reason, `${user.id}:${e.reason.slice(0, 40)}`);
    throw e;
  }
}

const CLAUDE_KEYS = new Set(['model', 'max_tokens', 'messages', 'system', 'temperature', 'top_p', 'top_k', 'stop_sequences', 'metadata', 'output_config', 'thinking', 'tools', 'tool_choice', 'stream']);
const CLAUDE_BLOCKS_AS_TEXT = new Set(['text', 'tool_use', 'tool_result', 'thinking', 'redacted_thinking']);
/** Bild-Tokens je Bild (Claude skaliert große Bilder auf höchstens ca. 1600 Tokens). */
const CLAUDE_TOKENS_PER_IMAGE = 1600;

interface Size {
  chars: number;
  images: number;
}

function measureClaude(content: unknown, size: Size, fail: (r: string) => never): void {
  if (typeof content === 'string') {
    size.chars += content.length;
    return;
  }
  if (!Array.isArray(content)) fail('content');
  for (const block of content as Record<string, unknown>[]) {
    const type = block?.type;
    if (type === 'image') {
      const source = block.source as { type?: string } | undefined;
      if (source?.type !== 'base64') fail('image_source');
      size.images++;
    } else if (typeof type === 'string' && CLAUDE_BLOCKS_AS_TEXT.has(type)) {
      size.chars += type === 'text' ? String(block.text ?? '').length : JSON.stringify(block).length;
    } else fail(`block:${String(type).slice(0, 30)}`);
  }
}

/** Claude-Anfrage prüfen; liefert die Obergrenze der Kosten in US-Dollar. */
export function validateClaude(env: Env, user: User, body: Record<string, unknown>): Promise<number> {
  return logged(env, user, () => checkClaude(env, body));
}

async function checkClaude(env: Env, body: Record<string, unknown>): Promise<number> {
  const config = await guardConfig(env);
  const fail = (r: string): never => {
    throw new Rejected(`claude:${r}`);
  };
  for (const key of Object.keys(body)) if (!CLAUDE_KEYS.has(key)) fail(`field:${key.slice(0, 30)}`);
  if (body.stream) fail('stream');
  const maxTokens = body.max_tokens;
  if (typeof maxTokens !== 'number' || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > config.maxOutputTokens) fail('max_tokens');
  // Werkzeuge nur als eigene (custom) Werkzeuge; Server-Werkzeuge (Websuche, Code, …) kosten extra.
  if (body.tools !== undefined) {
    if (!Array.isArray(body.tools)) fail('tools');
    for (const tool of body.tools as Record<string, unknown>[]) if (tool?.type !== undefined && tool.type !== 'custom') fail('server_tool');
  }
  const oc = body.output_config;
  if (oc !== undefined && (typeof oc !== 'object' || oc === null || Object.keys(oc).some((k) => k !== 'effort' && k !== 'format'))) fail('output_config');
  const size: Size = { chars: 0, images: 0 };
  if (!Array.isArray(body.messages) || !body.messages.length) fail('messages');
  for (const m of body.messages as { content?: unknown }[]) measureClaude(m?.content, size, fail);
  if (body.system !== undefined) measureClaude(body.system, size, fail);
  if (body.tools) size.chars += JSON.stringify(body.tools).length;
  if (body.output_config) size.chars += JSON.stringify(body.output_config).length;
  if (size.images > config.maxImages) fail('images');
  if (size.chars > config.maxTextChars) fail('text');
  const inputTokens = Math.ceil(size.chars / 2.5) + size.images * CLAUDE_TOKENS_PER_IMAGE + 500;
  return claudeCostUsd(String(body.model), { input_tokens: inputTokens, output_tokens: maxTokens as number });
}

const GEMINI_KEYS = new Set(['contents', 'generationConfig', 'generation_config', 'systemInstruction', 'system_instruction', 'safetySettings', 'safety_settings']);
const GEMINI_GEN_KEYS = new Set(['responseModalities', 'response_modalities', 'imageConfig', 'image_config', 'temperature', 'topP', 'top_p', 'topK', 'top_k', 'seed', 'candidateCount', 'candidate_count', 'maxOutputTokens', 'max_output_tokens']);
/** Nur für die Anprobe-Prüfung (Text statt Bild): feste Antwortform. */
const GEMINI_CHECK_GEN_KEYS = new Set(['responseMimeType', 'responseSchema']);
/** Reserve für Text-/Denk-Ausgabe der Bildmodelle (Tokens). */
const GEMINI_TEXT_RESERVE = 4000;
/** Eingabe-Tokens je Bild (großzügig; hohe Auflösung). */
const GEMINI_TOKENS_PER_INPUT_IMAGE = 1300;

/** Gemini-Anfrage prüfen; liefert die Obergrenze der Kosten in US-Dollar. */
export function validateGemini(env: Env, user: User, model: string, body: Record<string, unknown>, textCheck = false): Promise<number> {
  return logged(env, user, () => checkGemini(env, model, body, textCheck));
}

async function checkGemini(env: Env, model: string, body: Record<string, unknown>, textCheck: boolean): Promise<number> {
  const config = await guardConfig(env);
  const fail = (r: string): never => {
    throw new Rejected(`gemini:${r}`);
  };
  for (const key of Object.keys(body)) if (!GEMINI_KEYS.has(key)) fail(`field:${key.slice(0, 30)}`);
  const gen = (body.generationConfig ?? body.generation_config ?? {}) as Record<string, unknown>;
  if (typeof gen !== 'object' || gen === null) fail('generationConfig');
  for (const key of Object.keys(gen)) if (!GEMINI_GEN_KEYS.has(key) && !(textCheck && GEMINI_CHECK_GEN_KEYS.has(key))) fail(`gen:${key.slice(0, 30)}`);
  const candidates = gen.candidateCount ?? gen.candidate_count;
  if (candidates !== undefined && candidates !== 1) fail('candidateCount');
  const maxOut = gen.maxOutputTokens ?? gen.max_output_tokens;
  if (maxOut !== undefined && (typeof maxOut !== 'number' || maxOut > config.maxOutputTokens)) fail('maxOutputTokens');
  const imageConfig = (gen.imageConfig ?? gen.image_config ?? {}) as Record<string, unknown>;
  if (typeof imageConfig !== 'object' || imageConfig === null) fail('imageConfig');
  for (const key of Object.keys(imageConfig)) if (!['aspectRatio', 'aspect_ratio', 'imageSize', 'image_size'].includes(key)) fail(`imageConfig:${key.slice(0, 30)}`);
  const imageSize = imageConfig.imageSize ?? imageConfig.image_size;
  if (imageSize !== undefined && !config.imageSizes.includes(String(imageSize))) fail('imageSize');

  const size: Size = { chars: 0, images: 0 };
  const measureParts = (parts: unknown) => {
    if (!Array.isArray(parts)) fail('parts');
    for (const part of parts as Record<string, unknown>[]) {
      if (typeof part?.text === 'string') size.chars += part.text.length;
      else if (part?.inlineData || part?.inline_data) size.images++;
      else fail('part');
      if (Object.keys(part).some((k) => !['text', 'inlineData', 'inline_data'].includes(k))) fail('part_field');
    }
  };
  if (!Array.isArray(body.contents) || !body.contents.length) fail('contents');
  for (const c of body.contents as { parts?: unknown }[]) measureParts(c?.parts);
  const system = (body.systemInstruction ?? body.system_instruction) as { parts?: unknown } | undefined;
  if (system) measureParts(system.parts);
  if (size.images > config.maxImages) fail('images');
  if (size.chars > config.maxTextChars) fail('text');
  if (textCheck) {
    if (typeof maxOut !== 'number' || maxOut > TRY_ON_CHECK_MAX_TOKENS) fail('maxOutputTokens');
    if (size.images !== 1) fail('images');
    const promptTokenCount = Math.ceil(size.chars / 2.5) + GEMINI_TOKENS_PER_INPUT_IMAGE + 300;
    return imageCost(model, { promptTokenCount, candidatesTokenCount: TRY_ON_CHECK_MAX_TOKENS }, 0, 1).costUsd;
  }

  const imageTokens = imageSize === '2K' ? 1680 : imageSize === '4K' ? 2520 : 1120;
  const promptTokenCount = Math.ceil(size.chars / 2.5) + size.images * GEMINI_TOKENS_PER_INPUT_IMAGE + 300;
  const textReserve = typeof maxOut === 'number' ? Math.min(maxOut, GEMINI_TEXT_RESERVE) : GEMINI_TEXT_RESERVE;
  return imageCost(
    model,
    { promptTokenCount, candidatesTokenCount: imageTokens + textReserve, candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: imageTokens }] },
    1,
    size.images,
  ).costUsd;
}

// ---------------------------------------------------------------------------
// Verwaltung (ADMIN_TOKEN): Stand ansehen, Grenzwerte zur Laufzeit ändern

/** GET /v1/admin/guard – Grenzwerte, heutige Ausgaben, teuerste Konten, letzte Auffälligkeiten. */
export async function adminGuardStatus(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const config = await guardConfig(env);
  const now = Date.now();
  const day = dayWin(now);
  const month = monthWin(now);
  const [global, trial, globalMonth, top, events, stored] = await Promise.all([
    read(env, 'usd:global', day),
    read(env, 'usd:trial', day),
    env.DB.prepare("SELECT SUM(n) AS n FROM guard_counters WHERE key = 'usd:global' AND win LIKE ?").bind(`${month}-%`).first<{ n: number | null }>(),
    env.DB.prepare("SELECT key, n FROM guard_counters WHERE key LIKE 'usd:u:%' AND win = ? ORDER BY n DESC LIMIT 20").bind(day).all<{ key: string; n: number }>(),
    env.DB.prepare('SELECT at, type, user_id, detail FROM guard_events ORDER BY at DESC LIMIT 50').all(),
    storedOverrides(env),
  ]);
  // ?user=u_… zeigt zusätzlich das Kostenkonto eines Kontos.
  const userId = new URL(request.url).searchParams.get('user');
  let account: Record<string, unknown> | undefined;
  if (userId) {
    const row = await env.DB.prepare('SELECT plan, billing_period, store_trial, tester_until FROM users WHERE id = ?').bind(userId).first<{ plan: string; billing_period: string | null; store_trial: number | null; tester_until: number | null }>();
    if (row) {
      const plan = (row.plan in PLANS ? row.plan : 'free') as PlanId;
      const u = { id: userId, plan, billingPeriod: row.billing_period === 'month' ? 'month' : row.billing_period ? 'year' : null, storeTrial: plan !== 'free' && !!row.store_trial, testerUntil: (row.tester_until ?? 0) > now ? row.tester_until : null } as User;
      account = { userId, plan, storeTrial: u.storeTrial, dev: isDev(config, userId), ...(await creditStatus(env, config, u)) };
    }
  }
  return json(200, {
    ...(account ? { account } : {}),
    config,
    overrides: stored,
    today: { day, globalUsd: global, trialUsd: trial, globalLimitUsd: config.globalDayUsd, trialLimitUsd: config.trialDayUsd },
    month: { month, globalUsd: globalMonth?.n ?? 0 },
    topUsersToday: top.results.map((r) => ({ userId: r.key.slice(6), usd: r.n })),
    events: events.results,
  });
}

/**
 * POST /v1/admin/guard {…} – Grenzwerte ohne Deploy ändern (werden mit den bestehenden zusammengeführt;
 * `null` entfernt einen Wert wieder). Beispiel: {"paused": true} oder {"globalDayUsd": 100, "devAccounts": ["u_…"]}.
 */
export async function adminGuardUpdate(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const { body } = await readJson<Record<string, unknown>>(request, 20_000);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'invalid_request_error', 'JSON-Objekt erwartet.');
  const unknown = Object.keys(body).filter((k) => !(k in GUARD_DEFAULTS));
  if (unknown.length) throw new HttpError(400, 'invalid_request_error', `Unbekannte Werte: ${unknown.join(', ')}`);
  const next: Record<string, unknown> = { ...(await storedOverrides(env)) };
  for (const [k, v] of Object.entries(body)) {
    if (v === null) delete next[k];
    else next[k] = v;
  }
  await env.DB.prepare('INSERT INTO guard_config (id, json, updated_at) VALUES (1, ?1, ?2) ON CONFLICT (id) DO UPDATE SET json = ?1, updated_at = ?2')
    .bind(JSON.stringify(next), Date.now())
    .run();
  cache = null;
  await logEvent(env, 'config', null, null, JSON.stringify(body));
  return json(200, { config: await guardConfig(env), overrides: next });
}

/** DELETE /v1/admin/guard – zurück auf Standard + GUARD_CONFIG. */
export async function adminGuardReset(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  await env.DB.prepare('DELETE FROM guard_config WHERE id = 1').run();
  cache = null;
  await logEvent(env, 'config', null, null, 'reset');
  return json(200, { config: await guardConfig(env) });
}

/** Zeitjob: abgelaufene Zähler und alte Ereignisse (90 Tage) entfernen. */
export async function runGuardJobs(env: Env): Promise<void> {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM guard_counters WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM guard_events WHERE at < ?').bind(now - 90 * DAY),
  ]);
}

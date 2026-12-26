import { friendsOnDeleteAccount } from './friends';
import { leaveHousehold } from './household';
import { PLANS, type BillingPeriod, type PlanId } from '../../src/domain/plans';

import { guardConfig, logEvent } from './guard';
import { HttpError, json, randomToken, readJson, sha256, type Env } from './http';
import { marketingDeleteStatement } from './marketing';
import { touchLastSeen } from './rollout';
import { deleteAccountStatements as pollStatements } from './polls';
import { deleteMetricStatements } from './metrics';
import { deleteRewardStatements } from './rewards';

/**
 * Anmeldung: Beim ersten Start legt die App ein anonymes Konto an und bekommt
 * ein Token (liegt im Geräte-Keystore). Für einen Gerätewechsel erzeugt sie
 * einen Wiederherstellungscode. Apple-/Google-Anmeldung kann später auf
 * dasselbe Konto aufsetzen.
 */

export interface User {
  id: string;
  plan: PlanId;
  billingPeriod: BillingPeriod | null;
  planExpiresAt: number | null;
  createdAt: number;
  /** Nur in der Testphase (Stufe „free“): Ende der Testphase. */
  trialEndsAt: number | null;
  /** Testphase vorbei und kein Abo: keine KI-Leistungen mehr. */
  trialExpired: boolean;
  /** Konto ist schon einem Gerät zugeordnet (einmalige Kontingente gelten je Gerät, auch nach Neuinstallation). */
  hasDevice: boolean;
  /** Gratis-Probezeit im Store läuft: Stufe aktiv, aber mit den kleineren Probe-Kontingenten. */
  storeTrial: boolean;
  /** Einstiegs-Probezeit ohne Store (endet von selbst in der kostenlosen Stufe). */
  introTrial: boolean;
  /** Gebuchte Kinderprofile (nur Stufe „family“ wertet sie aus). */
  familyChildren: number;
  /** Stufe „family“ kommt vom Partner im Haushalt (dessen Konto zahlt). */
  sharedFrom?: string;
  /** Geschenkmonat (Einladung, Partner) läuft bis hier: Plus mit Probezeit-Mengen, nur ohne eigenes Abo. */
  giftUntil: number | null;
  giftKind: string | null;
  /** Erste Zahlung des laufenden bezahlten Abos (Jahresabo-Angebot nach Monat 1 und 3). */
  paidSince: number | null;
  /** Ende des letzten bezahlten Abos (Rückhol-Angebot). */
  paidEndedAt: number | null;
  /** Pilottest: Tester-Zugang bis hier (Premium mit festem Kostenrahmen `testerLifetimeUsd`). */
  testerUntil: number | null;
}

interface UserRow {
  id: string;
  plan: string;
  billing_period: string | null;
  plan_expires_at: number | null;
  created_at: number;
  trial_started_at: number | null;
  device_hash: string | null;
  store_trial?: number | null;
  family_children?: number | null;
  gift_until?: number | null;
  gift_kind?: string | null;
  paid_since?: number | null;
  paid_ended_at?: number | null;
  last_seen_at?: number | null;
  tester_until?: number | null;
}

/**
 * Gültige Stufe: abgelaufene Abos fallen auf die dauerhaft kostenlose Stufe zurück.
 * `trialExpired` gibt es nur noch als Sperre für Massen-Anmeldungen von einer Adresse (Beginn 0): dort keine kostenlose KI.
 */
export function toUser(row: UserRow, env?: Pick<Env, 'AUTO_TRIAL_DAYS'>, now = Date.now()): User {
  const active = row.plan !== 'free' && row.plan in PLANS && (row.plan_expires_at == null || row.plan_expires_at > now);
  const blocked = row.trial_started_at === 0;
  // Einstiegs-Probezeit ohne Store (AUTO_TRIAL_DAYS): solange es noch keine Käufe gibt, testen neue Konten Plus mit den
  // kleinen Mengen der Probezeit; danach gilt die kostenlose Stufe. Je Gerät einmal (Beginn wandert mit dem Gerät).
  const days = Number(env?.AUTO_TRIAL_DAYS ?? 0);
  // Pilottest: ohne eigenes (Test-)Abo Premium; mit Abo gilt dessen Stufe, aber ohne die kleinen Probe-Mengen.
  const tester = !blocked && (row.tester_until ?? 0) > now;
  const introEnds = !tester && !active && !blocked && days > 0 ? (row.trial_started_at ?? row.created_at) + days * 86400_000 : 0;
  // Geschenkmonat (Einladung, Partner): wie die Einstiegs-Probezeit Plus mit kleinen Mengen, nur ohne eigenes Abo.
  const gift = !tester && !active && !blocked && (row.gift_until ?? 0) > now;
  const intro = introEnds > now || gift;
  const trialEnds = Math.max(introEnds, gift ? row.gift_until! : 0);
  return {
    id: row.id,
    plan: active ? (row.plan as PlanId) : tester ? 'premium' : intro ? 'plus' : 'free',
    billingPeriod: active ? ((row.billing_period as BillingPeriod | null) ?? 'month') : tester || intro ? 'year' : null,
    planExpiresAt: active ? row.plan_expires_at : tester ? row.tester_until! : intro ? trialEnds : null,
    createdAt: row.created_at,
    trialEndsAt: null,
    trialExpired: !active && blocked,
    hasDevice: !!row.device_hash,
    storeTrial: intro || (active && !tester && !!row.store_trial),
    introTrial: intro,
    familyChildren: row.family_children ?? 1,
    giftUntil: gift ? row.gift_until! : null,
    giftKind: gift ? (row.gift_kind ?? null) : null,
    paidSince: active && !row.store_trial ? (row.paid_since ?? null) : null,
    paidEndedAt: row.paid_ended_at ?? null,
    testerUntil: tester ? row.tester_until! : null,
  };
}

const USER_COLUMNS = 'id, plan, billing_period, plan_expires_at, created_at, trial_started_at, device_hash, store_trial, family_children, gift_until, gift_kind, paid_since, paid_ended_at, last_seen_at, tester_until';

/** Neue Konten je IP-Adresse und Tag, ab denen keine neue Testphase mehr vergeben wird (WLAN-Haushalte bleiben weit darunter). */
export const SIGNUPS_PER_IP_DAY = 20;

/** Geräte-Kennung der App (Android-ID bzw. Keychain-ID) gehasht; null bei fehlender oder ungültiger Angabe. */
async function deviceHash(device: unknown): Promise<string | null> {
  return typeof device === 'string' && /^[\w.:-]{8,128}$/.test(device) ? sha256(`device:${device}`) : null;
}

/**
 * Gerät dem Konto zuordnen. Hatte das Gerät schon eine Testphase (z. B. App neu installiert,
 * Konto gelöscht und neu angelegt), läuft die alte weiter, statt dass eine neue beginnt.
 * Liefert den gültigen Beginn der Testphase.
 */
async function claimTrial(env: Env, hash: string, start: number): Promise<number> {
  const known = await env.DB.prepare('SELECT trial_started_at FROM trial_devices WHERE hash = ?').bind(hash).first<{ trial_started_at: number }>();
  if (known) {
    await env.DB.prepare('UPDATE trial_devices SET accounts = accounts + 1 WHERE hash = ?').bind(hash).run();
    return Math.min(start, known.trial_started_at);
  }
  await env.DB.prepare('INSERT OR IGNORE INTO trial_devices (hash, trial_started_at) VALUES (?, ?)').bind(hash, start).run();
  return start;
}

/** Einmalige Kontingente (Neuaufnahmen, Shop-Fotos, Anproben) früherer Konten desselben Geräts übernehmen. */
async function inheritLifetimeCounters(env: Env, userId: string, hash: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO counters (user_id, key, period, count)
     SELECT ?1, key, 'lifetime', MAX(count) FROM counters
     WHERE period = 'lifetime' AND user_id IN (SELECT id FROM users WHERE device_hash = ?2 AND id != ?1)
     GROUP BY key
     ON CONFLICT (user_id, key, period) DO UPDATE SET count = MAX(count, excluded.count)`,
  )
    .bind(userId, hash)
    .run();
}

/** Bestehendes Konto (vor der Testphase angelegt) nachträglich seinem Gerät zuordnen. */
export async function linkDevice(env: Env, user: User, device: string | null): Promise<User> {
  if (user.hasDevice || !device) return user;
  const hash = await deviceHash(device);
  if (!hash) return user;
  const row = await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).bind(user.id).first<UserRow>();
  if (!row) return user;
  const start = await claimTrial(env, hash, row.trial_started_at ?? row.created_at);
  await env.DB.prepare('UPDATE users SET device_hash = ?, trial_started_at = ? WHERE id = ?').bind(hash, start, user.id).run();
  await inheritLifetimeCounters(env, user.id, hash);
  return toUser({ ...row, device_hash: hash, trial_started_at: start }, env);
}

export async function authenticate(request: Request, env: Env): Promise<User> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : (request.headers.get('x-api-key') ?? '').trim();
  if (!token.startsWith('ks_')) throw new HttpError(401, 'authentication_error', 'Nicht angemeldet.');
  const row = await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE token_hash = ?`).bind(await sha256(token)).first<UserRow>();
  if (!row) throw new HttpError(401, 'authentication_error', 'Anmeldung abgelaufen. Bitte die App neu starten.');
  // Aktive Konten für die automatische Freischaltung (rollout.ts).
  await touchLastSeen(env, row.id, row.last_seen_at);
  return withFamilyPlan(env, toUser(row, env));
}

/**
 * Familie gilt für beide Erwachsenen im Haushalt: Zahlt der Partner „family“, bekommt dieses Konto dieselbe Stufe
 * (eigene Mengen je Person, gemeinsames Kostenkonto, siehe `creditStatus`). Ein eigenes Premium- oder Familien-Abo geht vor.
 */
export async function withFamilyPlan(env: Env, user: User): Promise<User> {
  if (env.HOUSEHOLD_ENABLED === '0' || ((user.plan === 'premium' || user.plan === 'family') && !user.introTrial)) return user;
  const row = await env.DB.prepare(
    `SELECT ${USER_COLUMNS.split(', ')
      .map((c) => `u.${c}`)
      .join(', ')}
     FROM household_members me
     JOIN household_members o ON o.household_id = me.household_id AND o.user_id != me.user_id
     JOIN users u ON u.id = o.user_id
     WHERE me.user_id = ? AND u.plan = 'family'`,
  )
    .bind(user.id)
    .first<UserRow>();
  if (!row) return user;
  const payer = toUser(row);
  if (payer.plan !== 'family') return user;
  return { ...user, plan: 'family', billingPeriod: payer.billingPeriod, planExpiresAt: payer.planExpiresAt, storeTrial: payer.storeTrial, introTrial: false, trialExpired: false, familyChildren: payer.familyChildren, sharedFrom: payer.id };
}

export async function getUser(env: Env, id: string): Promise<User | null> {
  const row = await env.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).bind(id).first<UserRow>();
  return row ? withFamilyPlan(env, toUser(row, env)) : null;
}

/**
 * POST /v1/auth/anonymous {device?} – neues Konto mit Testphase.
 *
 * Schutz gegen endlose Testphasen mit immer neuen Konten:
 * - Geräte-Kennung: Ein Gerät bekommt nur einmal eine Testphase; neue Konten erben Beginn und
 *   einmalige Kontingente der früheren.
 * - IP-Bremse: Ab SIGNUPS_PER_IP_DAY neuen Konten am Tag von derselben Adresse startet die
 *   Testphase bereits beendet.
 * Ältere App-Versionen senden keine Geräte-Kennung; sie holen das beim nächsten Abruf von /v1/me nach.
 */
export async function createAnonymous(request: Request, env: Env): Promise<Response> {
  const raw = await request.text().catch(() => '');
  let device: unknown;
  if (raw.length > 0 && raw.length < 1000) {
    try {
      device = (JSON.parse(raw) as { device?: unknown }).device;
    } catch {
      // ohne Angabe weiter
    }
  }
  const now = Date.now();
  let trialStart = now;

  const ip = request.headers.get('cf-connecting-ip');
  if (ip) {
    const day = new Date(now).toISOString().slice(0, 10);
    const ipHash = await sha256(`ip:${day}:${ip}`);
    const row = await env.DB.prepare(
      `INSERT INTO signups (ip_hash, day, count) VALUES (?1, ?2, 1)
       ON CONFLICT (ip_hash, day) DO UPDATE SET count = count + 1 RETURNING count`,
    )
      .bind(ipHash, day)
      .first<{ count: number }>();
    const count = row?.count ?? 0;
    // Massenhaftes Anlegen von einer Adresse: ganz ablehnen (Grenze im Kostenschutz einstellbar).
    const { enabled, signupsPerIpDay } = await guardConfig(env);
    if (enabled && count > signupsPerIpDay) {
      await logEvent(env, 'signup_limit', null, ipHash, `${count} neue Konten heute`, ipHash);
      throw new HttpError(429, 'rate_limit_error', 'Von dieser Internetverbindung wurden heute zu viele Konten angelegt. Bitte morgen erneut versuchen.');
    }
    if (count > SIGNUPS_PER_IP_DAY) trialStart = 0;
  }

  const hash = await deviceHash(device);
  if (hash) trialStart = await claimTrial(env, hash, trialStart);

  const id = randomToken('u_', 12);
  const token = randomToken('ks_');
  await env.DB.prepare('INSERT INTO users (id, token_hash, created_at, trial_started_at, device_hash) VALUES (?, ?, ?, ?, ?)')
    .bind(id, await sha256(token), now, trialStart, hash)
    .run();
  if (hash) await inheritLifetimeCounters(env, id, hash);
  return json(201, { userId: id, token });
}

/** Versuche mit einem Wiederherstellungscode (Vorschau + Übernahme) je IP-Adresse und Stunde. */
export const CODE_TRIES_PER_IP_HOUR = 20;

/**
 * IP-Bremse für Code-Eingaben (Vorschau und Übernahme). Nutzt die Zähltabelle der Kontoanlage
 * mit eigenem Schlüssel je Stunde; ohne Adresse (lokal, Tests) keine Bremse.
 */
export async function codeAttemptBrake(request: Request, env: Env): Promise<void> {
  const ip = request.headers.get('cf-connecting-ip');
  if (!ip) return;
  const hour = new Date().toISOString().slice(0, 13);
  const row = await env.DB.prepare(
    `INSERT INTO signups (ip_hash, day, count) VALUES (?1, ?2, 1)
     ON CONFLICT (ip_hash, day) DO UPDATE SET count = count + 1 RETURNING count`,
  )
    .bind(await sha256(`code:${hour}:${ip}`), `code:${hour}`)
    .first<{ count: number }>();
  if ((row?.count ?? 0) > CODE_TRIES_PER_IP_HOUR) {
    throw new HttpError(429, 'rate_limit_error', 'Zu viele Versuche mit einem Code. Bitte versuche es in einer Stunde noch einmal.');
  }
}

/** Lesbarer Code ohne verwechselbare Zeichen, z. B. „K7QF-2M9X-HC4T-8RWA“. */
function recoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** POST /v1/auth/recovery-code – neuer Wiederherstellungscode (alter wird ungültig). */
export async function createRecoveryCode(env: Env, user: User): Promise<Response> {
  const code = recoveryCode();
  await env.DB.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').bind(await sha256(normalizeCode(code)), user.id).run();
  return json(200, { code });
}

/** POST /v1/auth/recover {code} – Konto auf neuem Gerät übernehmen; das alte Gerät wird abgemeldet. */
export async function recover(request: Request, env: Env): Promise<Response> {
  await codeAttemptBrake(request, env);
  const { body } = await readJson<{ code?: string }>(request, 1000);
  const code = normalizeCode(body.code ?? '');
  if (code.length !== 16) throw new HttpError(400, 'invalid_request_error', 'Der Code hat 16 Zeichen.');
  const row = await env.DB.prepare('SELECT id FROM users WHERE recovery_hash = ?').bind(await sha256(code)).first<{ id: string }>();
  if (!row) throw new HttpError(404, 'not_found_error', 'Dieser Code ist unbekannt.');
  const token = randomToken('ks_');
  await env.DB.prepare('UPDATE users SET token_hash = ? WHERE id = ?').bind(await sha256(token), row.id).run();
  return json(200, { userId: row.id, token });
}

/** DELETE /v1/me – Konto mit allen Daten löschen (Pflicht in beiden Stores). */
export async function deleteAccount(env: Env, user: User): Promise<Response> {
  // Haushalt verlassen (geteilter Schrank und Vorschläge weg), bevor das Konto verschwindet.
  await leaveHousehold(env, user.id);
  // Freunde, Gruppen, Fragen und Antworten.
  await friendsOnDeleteAccount(env, user.id);
  await env.DB.prepare('DELETE FROM family_docs WHERE scope = ?').bind(`u:${user.id}`).run();
  let cursor: string | undefined;
  do {
    const list = await env.BACKUP.list({ prefix: `${user.id}/`, cursor });
    if (list.objects.length) await env.BACKUP.delete(list.objects.map((o) => o.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM garments WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM counters WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM usage WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM ext_pair_codes WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM ext_tokens WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM shop_inbox WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM trip_inbox WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM feedback WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM backup_files WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM mail_aliases WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM mail_log WHERE user_id = ?').bind(user.id),
    // Marktplatz: Inserate verschwinden; Bestellungen und Sperren bleiben (Nachweis- und Aufbewahrungspflicht).
    env.DB.prepare("UPDATE listings SET status = 'removed' WHERE seller_id = ? AND status IN ('draft', 'active')").bind(user.id),
    // Abstimmungen und Einladungen (Bilder liegen unter <konto-id>/polls/ und sind oben schon weg).
    ...pollStatements(env, user.id),
    ...deleteRewardStatements(env, user.id),
    marketingDeleteStatement(env, user.id),
    ...deleteMetricStatements(env, user.id),
    // Zusatzkäufe: Käufe vergessen; verschenkte, noch offene Gutscheine bleiben für die Beschenkte einlösbar (ohne Konto-Bezug).
    env.DB.prepare('DELETE FROM extra_purchases WHERE user_id = ?').bind(user.id),
    env.DB.prepare("UPDATE gift_codes SET buyer_id = '' WHERE buyer_id = ?").bind(user.id),
    env.DB.prepare("UPDATE gift_codes SET redeemed_by = '' WHERE redeemed_by = ?").bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return json(200, { deleted: true });
}

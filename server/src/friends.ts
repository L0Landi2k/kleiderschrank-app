import {
  askExpiresAt,
  cleanAnswer,
  cleanFriendName,
  cleanGroupName,
  FRIENDS,
  publicOptions,
  SHARE_RULES_VERSION,
  validateAsk,
  type Answer,
  type Ask,
  type AskAnswer,
  type AskOption,
  type AskView,
  type FriendsOverview,
  type WornState,
} from '../../src/domain/friends';
import { INVITE_ALPHABET, normalizeInviteCode } from '../../src/domain/household';
import { cleanText } from '../../src/domain/polls';
import { hasOffensiveWords } from '../../src/domain/wordFilter';

import { codeAttemptBrake, type User } from './auth';
import { alert } from './guard';
import { HttpError, json, randomToken, readJson, requireAdmin, sha256, type Env } from './http';
import { decodeImage, legalReady } from './polls';
import { sendPush, type PushMessage } from './push';
import { decrement, increment } from './quota';

/**
 * Freunde, Gruppen und Outfit-Fragen (Regeln in src/domain/friends.ts).
 *
 * - Ausgeschaltet bis FRIENDS_ENABLED = "1" (oder Konto in FRIENDS_TESTERS): Status „aus“, die App zeigt nichts.
 * - Wer etwas schickt, antwortet oder sich verbindet, hat vorher einen Namen gewählt und den Teilen-Regeln zugestimmt.
 * - Freund ist, wer eine Einladung/Anfrage angenommen hat, und der verbundene Partner. Blockieren trennt beides.
 * - Fragen samt Bildern, Antworten und Link sind nach 7 Tagen weg (Zeitjob). Meldungen behalten nur einen Textauszug.
 * - Seite ohne App: friendsPage.ts (/f/<id>, /i/<code>). Mitteilungen: push.ts.
 */

const DAY = 86_400_000;

// ── Schalter ────────────────────────────────────────────────────────────────────

export function friendsEnabledFor(env: Env, userId: string | null): boolean {
  if (!legalReady(env)) return false;
  if (env.FRIENDS_ENABLED === '1') return true;
  if (!userId) return false;
  return (env.FRIENDS_TESTERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .includes(userId);
}

export function publicFriendsBase(env: Env, request: Request): string {
  return (env.FRIENDS_PUBLIC_URL || new URL(request.url).origin).replace(/\/+$/, '');
}

const bad = (message: string, reason: string, status = 400) => new HttpError(status, status === 404 ? 'not_found_error' : 'invalid_request_error', message, { reason });
const limit = (message: string, reason: string) => new HttpError(429, 'rate_limit_error', message, { reason });

// ── Menschen ────────────────────────────────────────────────────────────────────

export interface ProfileRow {
  user_id: string;
  name: string;
  rules: number;
  banned: number;
}

export const profileOf = (env: Env, userId: string) => env.DB.prepare('SELECT user_id, name, rules, banned FROM friend_profiles WHERE user_id = ?').bind(userId).first<ProfileRow>();

/** Name gewählt, Regeln bestätigt und nicht gesperrt – Voraussetzung für alles, was andere sehen. */
async function requireProfile(env: Env, user: User): Promise<ProfileRow> {
  const profile = await profileOf(env, user.id);
  if (!profile || profile.rules < SHARE_RULES_VERSION) throw bad('Wähle zuerst einen Namen und stimme den Regeln zu.', 'profile', 409);
  if (profile.banned) throw new HttpError(403, 'permission_error', 'Teilen ist für dieses Konto gesperrt. Schreib uns an support@tuckly.de.', { reason: 'banned' });
  return profile;
}

function cleanWords(text: string): string {
  if (hasOffensiveWords(text)) throw bad('Bitte formuliere das freundlicher.', 'words');
  return text;
}

async function blockedIds(env: Env, userId: string): Promise<Set<string>> {
  const { results } = await env.DB.prepare('SELECT blocked_id AS id FROM friend_blocks WHERE user_id = ?1 UNION SELECT user_id AS id FROM friend_blocks WHERE blocked_id = ?1').bind(userId).all<{ id: string }>();
  return new Set(results.map((r) => r.id));
}

interface FriendRow {
  id: string;
  name: string;
  partner: number;
}

/** Freunde (angenommen) und der verbundene Partner, ohne Blockierte. */
async function friendsOf(env: Env, userId: string): Promise<FriendRow[]> {
  const [{ results }, blocked] = await Promise.all([
    env.DB.prepare(
      `SELECT f.friend_id AS id, p.name AS name, 0 AS partner FROM friendships f JOIN friend_profiles p ON p.user_id = f.friend_id WHERE f.user_id = ?1
       UNION ALL
       SELECT o.user_id AS id, COALESCE(p.name, o.name) AS name, 1 AS partner
       FROM household_members me JOIN household_members o ON o.household_id = me.household_id AND o.user_id != me.user_id
       LEFT JOIN friend_profiles p ON p.user_id = o.user_id
       WHERE me.user_id = ?1`,
    )
      .bind(userId)
      .all<FriendRow>(),
    blockedIds(env, userId),
  ]);
  const byId = new Map<string, FriendRow>();
  for (const r of results) if (!blocked.has(r.id)) byId.set(r.id, { ...r, partner: Math.max(r.partner, byId.get(r.id)?.partner ?? 0) });
  return [...byId.values()].sort((a, b) => b.partner - a.partner || a.name.localeCompare(b.name));
}

async function befriend(env: Env, a: string, b: string): Promise<void> {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)').bind(a, b, now),
    env.DB.prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)').bind(b, a, now),
    env.DB.prepare('DELETE FROM friend_requests WHERE (from_user = ?1 AND to_user = ?2) OR (from_user = ?2 AND to_user = ?1)').bind(a, b),
  ]);
}

async function requireRoom(env: Env, userId: string, mine: boolean): Promise<void> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM friendships WHERE user_id = ?').bind(userId).first<{ n: number }>();
  if ((row?.n ?? 0) >= FRIENDS.maxFriends) throw bad(mine ? 'Mehr Freunde gehen nicht. Entferne zuerst jemanden.' : 'Diese Person hat schon zu viele Freunde in Tuckly.', mine ? 'full' : 'full_other', 409);
}

/** PUT /v1/friends/profile {name, rules} */
async function putProfile(request: Request, env: Env, user: User): Promise<void> {
  const { body } = await readJson<{ name?: unknown; rules?: unknown }>(request, 1000);
  const name = cleanFriendName(body.name);
  if (!name) throw bad('Bitte gib einen Namen an.', 'name');
  cleanWords(name);
  const known = await profileOf(env, user.id);
  const rules = body.rules === true ? SHARE_RULES_VERSION : (known?.rules ?? 0);
  if (rules < SHARE_RULES_VERSION) throw bad('Bitte stimme den Regeln fürs Teilen zu.', 'rules');
  await env.DB.prepare('INSERT INTO friend_profiles (user_id, name, rules, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET name = excluded.name, rules = excluded.rules')
    .bind(user.id, name, rules, Date.now())
    .run();
}

function newCode(): string {
  let code = '';
  while (code.length < FRIENDS.inviteCodeLength) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 256 - (256 % INVITE_ALPHABET.length) && code.length < FRIENDS.inviteCodeLength) code += INVITE_ALPHABET[b % INVITE_ALPHABET.length];
  }
  return code;
}

const inviteHash = (code: string) => sha256(`friend:${code}`);

/** POST /v1/friends/invites – Einladung für eine Person (Link und QR-Code). */
async function createInvite(request: Request, env: Env, user: User): Promise<Response> {
  await requireProfile(env, user);
  await requireRoom(env, user.id, true);
  const now = Date.now();
  await env.DB.prepare('DELETE FROM friend_invites WHERE user_id = ? AND expires_at <= ?').bind(user.id, now).run();
  const open = await env.DB.prepare('SELECT COUNT(*) AS n FROM friend_invites WHERE user_id = ?').bind(user.id).first<{ n: number }>();
  // Zu viele offene: die älteste verfällt, damit Einladen nie blockiert.
  if ((open?.n ?? 0) >= FRIENDS.maxOpenInvites) {
    await env.DB.prepare('DELETE FROM friend_invites WHERE code_hash IN (SELECT code_hash FROM friend_invites WHERE user_id = ? ORDER BY expires_at LIMIT 1)').bind(user.id).run();
  }
  const code = newCode();
  const expiresAt = now + FRIENDS.inviteTtlMs;
  await env.DB.prepare('INSERT INTO friend_invites (code_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await inviteHash(code), user.id, expiresAt).run();
  return json(201, { code, url: `${publicFriendsBase(env, request)}/i/${code}`, expiresAt });
}

export async function inviteOwner(env: Env, raw: string): Promise<{ userId: string; name: string; hash: string } | null> {
  const code = normalizeInviteCode(raw);
  if (code.length !== FRIENDS.inviteCodeLength) return null;
  const hash = await inviteHash(code);
  const row = await env.DB.prepare('SELECT i.user_id, p.name, p.banned FROM friend_invites i JOIN friend_profiles p ON p.user_id = i.user_id WHERE i.code_hash = ? AND i.expires_at > ?')
    .bind(hash, Date.now())
    .first<{ user_id: string; name: string; banned: number }>();
  return row && !row.banned && friendsEnabledFor(env, row.user_id) ? { userId: row.user_id, name: row.name, hash } : null;
}

const unknownInvite = () => bad('Diese Einladung ist abgelaufen oder wurde schon benutzt.', 'invite_unknown', 404);

/** GET /v1/friends/invites/<code> – wer lädt ein? (vor dem Zustimmen) */
async function peekInvite(request: Request, env: Env, user: User, code: string): Promise<Response> {
  await codeAttemptBrake(request, env);
  const owner = await inviteOwner(env, code);
  if (!owner || (await blockedIds(env, user.id)).has(owner.userId)) throw unknownInvite();
  if (owner.userId === user.id) throw bad('Das ist deine eigene Einladung. Schick sie einer anderen Person.', 'invite_own');
  const already = (await friendsOf(env, user.id)).some((f) => f.id === owner.userId);
  return json(200, { userId: owner.userId, name: owner.name, already });
}

/** POST /v1/friends/invites/<code>/accept */
async function acceptInvite(request: Request, env: Env, user: User, code: string): Promise<PushMessage | null> {
  await codeAttemptBrake(request, env);
  const me = await requireProfile(env, user);
  const owner = await inviteOwner(env, code);
  if (!owner || (await blockedIds(env, user.id)).has(owner.userId)) throw unknownInvite();
  if (owner.userId === user.id) throw bad('Das ist deine eigene Einladung. Schick sie einer anderen Person.', 'invite_own');
  await requireRoom(env, user.id, true);
  await requireRoom(env, owner.userId, false);
  // Einlösen in einem Schritt: Die Einladung gilt genau einmal.
  const used = await env.DB.prepare('DELETE FROM friend_invites WHERE code_hash = ? RETURNING user_id').bind(owner.hash).first();
  if (!used) throw unknownInvite();
  await befriend(env, user.id, owner.userId);
  return { to: [owner.userId], kind: 'friend', name: me.name, path: '/friends?tab=people' };
}

/** Teilen sich beide eine Gruppe, in der sie Mitglied sind? */
async function shareGroup(env: Env, a: string, b: string): Promise<boolean> {
  return !!(await env.DB.prepare(
    'SELECT 1 AS x FROM friend_group_members m JOIN friend_group_members o ON o.group_id = m.group_id AND o.user_id = ?2 AND o.joined_at IS NOT NULL WHERE m.user_id = ?1 AND m.joined_at IS NOT NULL LIMIT 1',
  )
    .bind(a, b)
    .first());
}

/** POST /v1/friends/requests {userId} – jemanden aus einer gemeinsamen Gruppe fragen. */
async function createRequest(request: Request, env: Env, user: User): Promise<PushMessage | null> {
  const me = await requireProfile(env, user);
  const { body } = await readJson<{ userId?: unknown }>(request, 500);
  const to = typeof body.userId === 'string' ? body.userId : '';
  if (!to || to === user.id || (await blockedIds(env, user.id)).has(to) || !(await shareGroup(env, user.id, to))) throw bad('Diese Person ist nicht erreichbar.', 'person', 404);
  if ((await friendsOf(env, user.id)).some((f) => f.id === to)) return null;
  // Hat die andere Person schon gefragt, ist das die Zustimmung.
  if (await env.DB.prepare('SELECT 1 AS x FROM friend_requests WHERE from_user = ? AND to_user = ?').bind(to, user.id).first()) {
    await acceptRequest(env, user, to);
    return null;
  }
  await requireRoom(env, user.id, true);
  const res = await env.DB.prepare('INSERT OR IGNORE INTO friend_requests (from_user, to_user, created_at) VALUES (?, ?, ?)').bind(user.id, to, Date.now()).run();
  return res.meta.changes ? { to: [to], kind: 'request', name: me.name, path: '/friends?tab=people' } : null;
}

async function acceptRequest(env: Env, user: User, from: string): Promise<void> {
  await requireProfile(env, user);
  await requireRoom(env, user.id, true);
  await requireRoom(env, from, false);
  const res = await env.DB.prepare('DELETE FROM friend_requests WHERE from_user = ? AND to_user = ?').bind(from, user.id).run();
  if (!res.meta.changes) throw bad('Diese Anfrage gibt es nicht mehr.', 'gone', 404);
  await befriend(env, user.id, from);
}

const unfriendStatements = (env: Env, a: string, b: string): D1PreparedStatement[] => [
  env.DB.prepare('DELETE FROM friendships WHERE (user_id = ?1 AND friend_id = ?2) OR (user_id = ?2 AND friend_id = ?1)').bind(a, b),
  env.DB.prepare('DELETE FROM friend_requests WHERE (from_user = ?1 AND to_user = ?2) OR (from_user = ?2 AND to_user = ?1)').bind(a, b),
  // Direkt geschickte Fragen verschwinden auf beiden Seiten; über eine gemeinsame Gruppe bleiben sie (außer blockiert).
  env.DB.prepare('DELETE FROM ask_recipients WHERE (user_id = ?1 AND ask_id IN (SELECT id FROM asks WHERE user_id = ?2)) OR (user_id = ?2 AND ask_id IN (SELECT id FROM asks WHERE user_id = ?1))').bind(a, b),
];

/** POST /v1/friends/blocks {userId} – beide sehen nichts mehr voneinander, die andere Person erfährt nichts. */
async function block(request: Request, env: Env, user: User): Promise<void> {
  const { body } = await readJson<{ userId?: unknown }>(request, 500);
  const id = typeof body.userId === 'string' ? body.userId : '';
  const known = id && id !== user.id ? await env.DB.prepare('SELECT name FROM friend_profiles WHERE user_id = ?').bind(id).first<{ name: string }>() : null;
  if (!known) throw bad('Diese Person ist nicht erreichbar.', 'person', 404);
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO friend_blocks (user_id, blocked_id, name, created_at) VALUES (?, ?, ?, ?)').bind(user.id, id, known.name, Date.now()),
    ...unfriendStatements(env, user.id, id),
  ]);
}

// ── Gruppen ─────────────────────────────────────────────────────────────────────

interface GroupMemberRow {
  group_id: string;
  group_name: string;
  owner_id: string;
  user_id: string;
  name: string;
  joined_at: number | null;
  inviter: string | null;
}

/** Alle Gruppen einer Person (Mitglied oder eingeladen) mit allen Mitgliedern. */
async function groupsOf(env: Env, userId: string): Promise<Map<string, GroupMemberRow[]>> {
  const { results } = await env.DB.prepare(
    `SELECT g.id AS group_id, g.name AS group_name, g.owner_id, m.user_id, COALESCE(p.name, h.name, '?') AS name, m.joined_at, ip.name AS inviter
     FROM friend_group_members mine
     JOIN friend_groups g ON g.id = mine.group_id
     JOIN friend_group_members m ON m.group_id = g.id
     LEFT JOIN friend_profiles p ON p.user_id = m.user_id
     LEFT JOIN household_members h ON h.user_id = m.user_id
     LEFT JOIN friend_profiles ip ON ip.user_id = m.invited_by
     WHERE mine.user_id = ? ORDER BY g.created_at, m.created_at`,
  )
    .bind(userId)
    .all<GroupMemberRow>();
  const out = new Map<string, GroupMemberRow[]>();
  for (const r of results) out.set(r.group_id, [...(out.get(r.group_id) ?? []), r]);
  return out;
}

async function pickFriends(env: Env, user: User, raw: unknown, max: number): Promise<FriendRow[]> {
  const ids = Array.isArray(raw) ? new Set(raw.filter((x): x is string => typeof x === 'string')) : new Set<string>();
  if (ids.size > max) throw bad(`Höchstens ${max} Personen.`, 'too_many');
  if (!ids.size) return [];
  const friends = (await friendsOf(env, user.id)).filter((f) => ids.has(f.id));
  if (friends.length !== ids.size) throw bad('Jemand davon ist nicht mehr mit dir verbunden. Bitte neu auswählen.', 'person', 409);
  return friends;
}

async function requireGroupRoom(env: Env, userId: string): Promise<void> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM friend_group_members WHERE user_id = ? AND joined_at IS NOT NULL').bind(userId).first<{ n: number }>();
  if ((row?.n ?? 0) >= FRIENDS.maxGroups) throw bad(`Mehr als ${FRIENDS.maxGroups} Gruppen gehen nicht.`, 'groups_full', 409);
}

const inviteToGroup = (env: Env, groupId: string, by: string, ids: string[]) =>
  ids.map((id) => env.DB.prepare('INSERT OR IGNORE INTO friend_group_members (group_id, user_id, invited_by, created_at) VALUES (?, ?, ?, ?)').bind(groupId, id, by, Date.now()));

/** POST /v1/friends/groups {name, members} */
async function createGroup(request: Request, env: Env, user: User): Promise<PushMessage | null> {
  const me = await requireProfile(env, user);
  const { body } = await readJson<{ name?: unknown; members?: unknown }>(request, 4000);
  const name = cleanGroupName(body.name);
  if (!name) throw bad('Bitte gib der Gruppe einen Namen.', 'name');
  cleanWords(name);
  const members = await pickFriends(env, user, body.members, FRIENDS.maxGroupMembers - 1);
  if (!members.length) throw bad('Wähle mindestens eine Person.', 'members');
  await requireGroupRoom(env, user.id);
  const id = randomToken('g_', 9);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO friend_groups (id, owner_id, name, created_at) VALUES (?, ?, ?, ?)').bind(id, user.id, name, now),
    env.DB.prepare('INSERT INTO friend_group_members (group_id, user_id, created_at, joined_at) VALUES (?, ?, ?, ?)').bind(id, user.id, now, now),
    ...inviteToGroup(env, id, user.id, members.map((m) => m.id)),
  ]);
  return { to: members.map((m) => m.id), kind: 'group', name: me.name, text: name, path: '/friends?tab=people' };
}

async function groupFor(env: Env, user: User, id: string): Promise<{ rows: GroupMemberRow[]; mine: GroupMemberRow }> {
  const rows = (await groupsOf(env, user.id)).get(id);
  const mine = rows?.find((m) => m.user_id === user.id);
  if (!rows || !mine) throw bad('Diese Gruppe gibt es nicht mehr.', 'gone', 404);
  return { rows, mine };
}

/** PATCH /v1/friends/groups/<id> {name?, add?, remove?} – nur die Gründerin. */
async function updateGroup(request: Request, env: Env, user: User, id: string): Promise<PushMessage | null> {
  const me = await requireProfile(env, user);
  const { rows } = await groupFor(env, user, id);
  if (rows[0].owner_id !== user.id) throw new HttpError(403, 'permission_error', 'Nur wer die Gruppe angelegt hat, kann sie ändern.', { reason: 'owner' });
  const { body } = await readJson<{ name?: unknown; add?: unknown; remove?: unknown }>(request, 4000);
  const steps: D1PreparedStatement[] = [];
  let title = rows[0].group_name;
  if (body.name !== undefined) {
    const name = cleanGroupName(body.name);
    if (!name) throw bad('Bitte gib der Gruppe einen Namen.', 'name');
    title = cleanWords(name);
    steps.push(env.DB.prepare('UPDATE friend_groups SET name = ? WHERE id = ?').bind(name, id));
  }
  const remove = Array.isArray(body.remove) ? body.remove.filter((x): x is string => typeof x === 'string' && x !== user.id) : [];
  for (const r of remove.slice(0, FRIENDS.maxGroupMembers)) steps.push(env.DB.prepare('DELETE FROM friend_group_members WHERE group_id = ? AND user_id = ?').bind(id, r));
  const add = (await pickFriends(env, user, body.add, FRIENDS.maxGroupMembers - 1)).filter((f) => !rows.some((m) => m.user_id === f.id));
  if (rows.filter((m) => !remove.includes(m.user_id)).length + add.length > FRIENDS.maxGroupMembers) throw bad(`Eine Gruppe hat höchstens ${FRIENDS.maxGroupMembers} Personen.`, 'too_many');
  steps.push(...inviteToGroup(env, id, user.id, add.map((a) => a.id)));
  if (steps.length) await env.DB.batch(steps);
  return add.length ? { to: add.map((a) => a.id), kind: 'group', name: me.name, text: title, path: '/friends?tab=people' } : null;
}

async function joinGroup(env: Env, user: User, id: string): Promise<void> {
  await requireProfile(env, user);
  await groupFor(env, user, id);
  await requireGroupRoom(env, user.id);
  await env.DB.prepare('UPDATE friend_group_members SET joined_at = ? WHERE group_id = ? AND user_id = ? AND joined_at IS NULL').bind(Date.now(), id, user.id).run();
}

/** Gruppe verlassen bzw. Einladung ablehnen; geht die Gründerin, wird die Gruppe aufgelöst. */
async function leaveGroup(env: Env, userId: string, id: string): Promise<void> {
  const group = await env.DB.prepare('SELECT owner_id FROM friend_groups WHERE id = ?').bind(id).first<{ owner_id: string }>();
  if (group?.owner_id === userId) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM friend_group_members WHERE group_id = ?').bind(id),
      env.DB.prepare('DELETE FROM ask_groups WHERE group_id = ?').bind(id),
      env.DB.prepare('DELETE FROM friend_groups WHERE id = ?').bind(id),
    ]);
    return;
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM friend_group_members WHERE group_id = ? AND user_id = ?').bind(id, userId),
    // Eigene Fragen sind in der verlassenen Gruppe nicht mehr zu sehen.
    env.DB.prepare('DELETE FROM ask_groups WHERE group_id = ? AND ask_id IN (SELECT id FROM asks WHERE user_id = ?)').bind(id, userId),
  ]);
}

// ── Fragen ──────────────────────────────────────────────────────────────────────

export interface AskRow {
  id: string;
  user_id: string;
  created_at: number;
  expires_at: number;
  question: string;
  view: string;
  aspect: number;
  options: string;
  image_count: number;
  image_key: string;
  link_id: string | null;
  worn: string | null;
  owner_seen_at: number;
  held: number;
}

interface AnswerRow {
  id: string;
  ask_id: string;
  voter: string;
  user_id: string | null;
  name: string | null;
  answer: string;
  at: number;
}

const askKey = (a: Pick<AskRow, 'id' | 'user_id'>, n: number) => `${a.user_id}/asks/${a.id}/${n}`;
const HELD = 1;

const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');

/** Alle laufenden Fragen, die diese Person sehen darf (eigene, direkt geschickte, aus ihren Gruppen). */
async function visibleAsks(env: Env, userId: string, only?: string): Promise<{ row: AskRow; groupIds: string[]; direct: boolean; seen: boolean }[]> {
  const now = Date.now();
  const [{ results }, blocked] = await Promise.all([
    env.DB.prepare(
      `SELECT a.*, v.seen_at, v.hidden,
         (SELECT 1 FROM ask_recipients r WHERE r.ask_id = a.id AND r.user_id = ?1) AS direct,
         (SELECT GROUP_CONCAT(g.group_id) FROM ask_groups g JOIN friend_group_members m ON m.group_id = g.group_id AND m.user_id = ?1 AND m.joined_at IS NOT NULL
            JOIN friend_group_members om ON om.group_id = g.group_id AND om.user_id = a.user_id
            WHERE g.ask_id = a.id) AS group_ids
       FROM asks a LEFT JOIN ask_views v ON v.ask_id = a.id AND v.user_id = ?1
       WHERE a.expires_at > ?2 AND (?3 IS NULL OR a.id = ?3) AND (
         a.user_id = ?1
         OR a.id IN (SELECT ask_id FROM ask_recipients WHERE user_id = ?1)
         OR a.id IN (SELECT g.ask_id FROM ask_groups g JOIN friend_group_members m ON m.group_id = g.group_id WHERE m.user_id = ?1 AND m.joined_at IS NOT NULL))
       ORDER BY a.created_at DESC LIMIT 100`,
    )
      .bind(userId, now, only ?? null)
      .all<AskRow & { seen_at: number | null; hidden: number | null; direct: number | null; group_ids: string | null }>(),
    blockedIds(env, userId),
  ]);
  return results
    .filter((r) => r.user_id === userId || (!r.hidden && r.held !== HELD && !blocked.has(r.user_id) && (r.direct || r.group_ids)))
    .map((r) => ({ row: r, groupIds: r.group_ids ? r.group_ids.split(',') : [], direct: !!r.direct, seen: !!r.seen_at }));
}

/** Fragen für die App aufbereiten: Wer nur direkt gefragt wurde, sieht nur die eigene Antwort; Gruppen sehen alle Antworten der Gruppe. */
async function asksOut(env: Env, request: Request, user: User, groups: Map<string, GroupMemberRow[]>, only?: string): Promise<Ask[]> {
  const visible = await visibleAsks(env, user.id, only);
  if (!visible.length) return [];
  const ids = visible.map((v) => v.row.id);
  const q = marks(ids.length);
  const [answers, recipients, names, blocked] = await Promise.all([
    env.DB.prepare(`SELECT an.id, an.ask_id, an.voter, an.user_id, COALESCE(p.name, an.name) AS name, an.answer, an.at FROM ask_answers an LEFT JOIN friend_profiles p ON p.user_id = an.user_id WHERE an.ask_id IN (${q}) ORDER BY an.at`)
      .bind(...ids)
      .all<AnswerRow>(),
    env.DB.prepare(`SELECT r.ask_id, r.user_id, COALESCE(p.name, h.name, '?') AS name FROM ask_recipients r LEFT JOIN friend_profiles p ON p.user_id = r.user_id LEFT JOIN household_members h ON h.user_id = r.user_id WHERE r.ask_id IN (${q})`)
      .bind(...ids)
      .all<{ ask_id: string; user_id: string; name: string }>(),
    env.DB.prepare(`SELECT user_id, name FROM friend_profiles WHERE user_id IN (SELECT user_id FROM asks WHERE id IN (${q}))`)
      .bind(...ids)
      .all<{ user_id: string; name: string }>(),
    blockedIds(env, user.id),
  ]);
  const nameOf = new Map(names.results.map((n) => [n.user_id, n.name]));
  const base = publicFriendsBase(env, request);
  return visible.map(({ row, groupIds, seen }) => {
    const mine = row.user_id === user.id;
    const options = JSON.parse(row.options) as AskOption[];
    const peers = new Set(groupIds.flatMap((g) => (groups.get(g) ?? []).filter((m) => m.joined_at).map((m) => m.user_id)));
    const all = answers.results.filter((a) => a.ask_id === row.id);
    const shown = all.filter((a) => mine || a.user_id === user.id || (!!a.user_id && peers.has(a.user_id))).filter((a) => !a.user_id || !blocked.has(a.user_id));
    const own = all.find((a) => a.user_id === user.id);
    return {
      id: row.id,
      from: { userId: row.user_id, name: nameOf.get(row.user_id) ?? '?' },
      mine,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      question: row.question,
      view: row.view as AskView,
      aspect: row.aspect,
      options: mine ? options : publicOptions(options),
      images: `${new URL(request.url).origin}/f/img/${row.image_key}`,
      groupIds,
      to: mine ? recipients.results.filter((r) => r.ask_id === row.id).map((r) => ({ userId: r.user_id, name: r.name })) : [],
      link: mine && row.link_id ? `${base}/f/${row.link_id}` : null,
      answers: shown.map((a): AskAnswer => ({ id: a.id, userId: a.user_id, name: a.name, at: a.at, answer: JSON.parse(a.answer) as Answer })),
      myAnswer: own ? (JSON.parse(own.answer) as Answer) : null,
      unread: mine ? shown.filter((a) => a.at > row.owner_seen_at).length : 0,
      seen: mine || seen,
      worn: row.worn as WornState | null,
    };
  });
}

/** GET /v1/friends – alles auf einmal: Menschen, Gruppen, Fragen. */
async function overview(request: Request, env: Env, user: User): Promise<Response> {
  if (!friendsEnabledFor(env, user.id)) return json(200, { enabled: false });
  const now = Date.now();
  const [profile, friends, requests, invites, groups, blocks, last] = await Promise.all([
    profileOf(env, user.id),
    friendsOf(env, user.id),
    env.DB.prepare('SELECT r.from_user AS id, p.name, r.created_at AS at FROM friend_requests r JOIN friend_profiles p ON p.user_id = r.from_user WHERE r.to_user = ? ORDER BY r.created_at DESC').bind(user.id).all<{ id: string; name: string; at: number }>(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM friend_invites WHERE user_id = ? AND expires_at > ?').bind(user.id, now).first<{ n: number }>(),
    groupsOf(env, user.id),
    env.DB.prepare('SELECT blocked_id AS id, name FROM friend_blocks WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all<{ id: string; name: string }>(),
    env.DB.prepare('SELECT r.user_id AS id, MAX(a.created_at) AS at FROM ask_recipients r JOIN asks a ON a.id = r.ask_id WHERE a.user_id = ? GROUP BY r.user_id').bind(user.id).all<{ id: string; at: number }>(),
  ]);
  const asks = await asksOut(env, request, user, groups);
  const lastAsked = new Map(last.results.map((l) => [l.id, l.at]));
  const friendIds = new Set(friends.map((f) => f.id));
  const blocked = await blockedIds(env, user.id);
  return json(200, {
    enabled: true,
    push: env.PUSH_ENABLED === '1',
    profile: profile ? { name: profile.name, rules: profile.rules, ...(profile.banned ? { blocked: true } : {}) } : null,
    friends: friends.map((f) => ({ userId: f.id, name: f.name, partner: !!f.partner, lastAskedAt: lastAsked.get(f.id) ?? null })),
    requests: requests.results.map((r) => ({ userId: r.id, name: r.name, at: r.at })),
    openInvites: invites?.n ?? 0,
    groups: [...groups].flatMap(([id, rows]) => {
      const mine = rows.find((m) => m.user_id === user.id)!;
      // Einladungen von Blockierten kommen nicht an.
      if (!mine.joined_at && blocked.has(rows[0].owner_id)) return [];
      return [
        {
          id,
          name: rows[0].group_name,
          owner: rows[0].owner_id === user.id,
          invited: !mine.joined_at,
          invitedBy: mine.joined_at ? null : mine.inviter,
          members: rows.filter((m) => !blocked.has(m.user_id)).map((m) => ({ userId: m.user_id, name: m.name, pending: !m.joined_at, friend: friendIds.has(m.user_id), me: m.user_id === user.id })),
        },
      ];
    }),
    asks,
    blocked: blocks.results.map((b) => ({ userId: b.id, name: b.name })),
  } satisfies FriendsOverview);
}

const ASKS_CREATED = 'asksCreated';
const ANSWERS_SENT = 'askAnswers';
const dayKey = (now = Date.now()) => `day:${new Date(now).toISOString().slice(0, 10)}`;

/** POST /v1/friends/asks {question, view, aspect, options, images, to, groups, link} */
async function createAsk(request: Request, env: Env, user: User): Promise<{ response: Response; push: PushMessage | null }> {
  const me = await requireProfile(env, user);
  const { body } = await readJson<Record<string, unknown>>(request, Math.ceil(FRIENDS.maxTotalBytes * 1.4) + 64_000);
  if (!Array.isArray(body.images)) throw bad('Bilder fehlen.', 'images');
  const check = validateAsk(body, body.images.length);
  if (!check.ok) throw bad('Dieses Outfit lässt sich so nicht schicken.', check.error);
  const ask = check.value;
  cleanWords([ask.question, ...ask.options.map((o) => o.title)].join(' . '));
  const images = body.images.map(decodeImage);
  if (images.reduce((n, i) => n + i.bytes.byteLength, 0) > FRIENDS.maxTotalBytes) throw new HttpError(413, 'request_too_large', 'Die Bilder sind zusammen zu groß.', { reason: 'images' });
  const to = await pickFriends(env, user, body.to, FRIENDS.maxFriends);
  const groups = await groupsOf(env, user.id);
  const groupIds = Array.isArray(body.groups) ? [...new Set(body.groups.filter((g): g is string => typeof g === 'string'))] : [];
  if (groupIds.some((g) => !groups.get(g)?.find((m) => m.user_id === user.id)?.joined_at)) throw bad('Diese Gruppe gibt es nicht mehr.', 'gone', 409);
  const link = body.link === true;
  if (!to.length && !groupIds.length && !link) throw bad('Wähle, wen du fragen möchtest.', 'to');

  const now = Date.now();
  const active = await env.DB.prepare('SELECT COUNT(*) AS n FROM asks WHERE user_id = ? AND expires_at > ?').bind(user.id, now).first<{ n: number }>();
  if ((active?.n ?? 0) >= FRIENDS.maxActive) throw limit('Es laufen schon sehr viele Fragen. Zieh eine zurück oder warte ein wenig.', 'active');
  const day = dayKey(now);
  if (!(await increment(env, user.id, ASKS_CREATED, day, FRIENDS.maxPerDay))) throw limit('Für heute sind es genug Fragen. Morgen geht es weiter.', 'day');

  const id = randomToken('a_', 9);
  const imageKey = randomToken('', 18);
  const linkId = link ? randomToken('', 9) : null;
  const row = { id, user_id: user.id };
  try {
    await Promise.all(images.map((img, n) => env.BACKUP.put(askKey(row, n), img.bytes, { httpMetadata: { contentType: img.mime } })));
    await env.DB.batch([
      env.DB.prepare('INSERT INTO asks (id, user_id, created_at, expires_at, question, view, aspect, options, image_count, image_key, link_id, owner_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(
        id,
        user.id,
        now,
        askExpiresAt(now),
        ask.question,
        ask.view,
        ask.aspect,
        JSON.stringify(ask.options),
        images.length,
        imageKey,
        linkId,
        now,
      ),
      ...to.map((f) => env.DB.prepare('INSERT INTO ask_recipients (ask_id, user_id) VALUES (?, ?)').bind(id, f.id)),
      ...groupIds.map((g) => env.DB.prepare('INSERT INTO ask_groups (ask_id, group_id) VALUES (?, ?)').bind(id, g)),
    ]);
  } catch (e) {
    await decrement(env, user.id, ASKS_CREATED, day);
    await removeImages(env, { ...row, image_count: images.length }).catch(() => undefined);
    throw e;
  }
  const blocked = await blockedIds(env, user.id);
  const people = new Set([...to.map((f) => f.id), ...groupIds.flatMap((g) => groups.get(g)!.filter((m) => m.joined_at).map((m) => m.user_id))]);
  people.delete(user.id);
  return {
    response: json(201, { id, url: linkId ? `${publicFriendsBase(env, request)}/f/${linkId}` : null }),
    push: people.size ? { to: [...people].filter((p) => !blocked.has(p)), kind: 'ask', name: me.name, text: ask.question, path: `/friends/ask/${id}` } : null,
  };
}

async function removeImages(env: Env, ask: Pick<AskRow, 'id' | 'user_id' | 'image_count'>): Promise<void> {
  if (ask.image_count) await env.BACKUP.delete(Array.from({ length: ask.image_count }, (_, n) => askKey(ask, n)));
}

const askStatements = (env: Env, id: string): D1PreparedStatement[] =>
  ['ask_recipients', 'ask_groups', 'ask_views', 'ask_answers'].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE ask_id = ?`).bind(id)).concat(env.DB.prepare('DELETE FROM asks WHERE id = ?').bind(id));

async function removeAsk(env: Env, ask: AskRow): Promise<void> {
  await removeImages(env, ask);
  await env.DB.batch(askStatements(env, ask.id));
}

const goneAsk = () => bad('Diese Frage gibt es nicht mehr.', 'gone', 404);

async function ownAsk(env: Env, user: User, id: string): Promise<AskRow> {
  const row = await env.DB.prepare('SELECT * FROM asks WHERE id = ? AND user_id = ? AND expires_at > ?').bind(id, user.id, Date.now()).first<AskRow>();
  if (!row) throw goneAsk();
  return row;
}

async function foreignAsk(env: Env, user: User, id: string): Promise<AskRow> {
  const found = (await visibleAsks(env, user.id, id))[0];
  if (!found || found.row.user_id === user.id) throw goneAsk();
  return found.row;
}

/** Antwort speichern (eine je Person; die neue ersetzt die alte). `at` bleibt beim Ergänzen eines Tipps nicht stehen: neu = wieder „neu“. */
export async function saveAnswer(env: Env, askId: string, input: { voter: string; userId: string | null; name: string | null; ipHash?: string; answer: Answer }): Promise<{ id: string; first: boolean }> {
  const known = await env.DB.prepare('SELECT id FROM ask_answers WHERE ask_id = ? AND voter = ?').bind(askId, input.voter).first<{ id: string }>();
  const row = await env.DB.prepare(
    `INSERT INTO ask_answers (id, ask_id, voter, user_id, name, ip_hash, answer, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
     ON CONFLICT (ask_id, voter) DO UPDATE SET answer = excluded.answer, name = excluded.name, at = excluded.at RETURNING id`,
  )
    .bind(known?.id ?? randomToken('n_', 9), askId, input.voter, input.userId, input.name, input.ipHash ?? null, JSON.stringify(input.answer), Date.now())
    .first<{ id: string }>();
  return { id: row!.id, first: !known };
}

/** PUT /v1/friends/asks/<id>/answer */
async function putAnswer(request: Request, env: Env, user: User, id: string): Promise<PushMessage | null> {
  const me = await requireProfile(env, user);
  const ask = await foreignAsk(env, user, id);
  const { body } = await readJson<unknown>(request, 2000);
  const answer = cleanAnswer(body, JSON.parse(ask.options) as AskOption[]);
  if (!answer) throw bad('Diese Antwort passt nicht zur Frage.', 'answer');
  if (answer.message) cleanWords(answer.message);
  if (!(await increment(env, user.id, ANSWERS_SENT, dayKey(), FRIENDS.answersPerDay))) throw limit('Für heute sind es genug Antworten. Morgen geht es weiter.', 'day');
  const { first } = await saveAnswer(env, id, { voter: user.id, userId: user.id, name: me.name, answer });
  return first ? answerPush(ask, me.name) : null;
}

export const answerPush = (ask: AskRow, name: string | null): PushMessage => ({ to: [ask.user_id], kind: name ? 'answer' : 'answer_link', name: name ?? '', text: ask.question, path: `/friends/ask/${ask.id}` });

/** POST /v1/friends/asks/<id>/worn {state} – „Heute tragen“ mit eingeschaltetem „Freunden Bescheid sagen“ (sonst ruft die App das nicht auf). */
async function setWorn(request: Request, env: Env, user: User, id: string): Promise<PushMessage | null> {
  const me = await requireProfile(env, user);
  const ask = await ownAsk(env, user, id);
  const { body } = await readJson<{ state?: unknown }>(request, 500);
  const state: WornState = body.state === 'changed' ? 'changed' : 'same';
  await env.DB.prepare('UPDATE asks SET worn = ? WHERE id = ?').bind(state, id).run();
  if (ask.worn) return null;
  const { results } = await env.DB.prepare('SELECT user_id FROM ask_answers WHERE ask_id = ? AND user_id IS NOT NULL').bind(id).all<{ user_id: string }>();
  return results.length ? { to: results.map((r) => r.user_id), kind: state === 'changed' ? 'worn_changed' : 'worn', name: me.name, text: ask.question, path: `/friends/ask/${id}` } : null;
}

/** POST /v1/friends/asks/<id>/link – nachträglich auch per Link fragen. */
async function addLink(request: Request, env: Env, user: User, id: string): Promise<Response> {
  await requireProfile(env, user);
  const ask = await ownAsk(env, user, id);
  const linkId = ask.link_id ?? randomToken('', 9);
  if (!ask.link_id) await env.DB.prepare('UPDATE asks SET link_id = ? WHERE id = ? AND link_id IS NULL').bind(linkId, id).run();
  return json(200, { url: `${publicFriendsBase(env, request)}/f/${linkId}` });
}

const viewRow = (env: Env, askId: string, userId: string, set: 'seen_at' | 'hidden', value: number) =>
  env.DB.prepare(`INSERT INTO ask_views (ask_id, user_id, ${set}) VALUES (?1, ?2, ?3) ON CONFLICT (ask_id, user_id) DO UPDATE SET ${set} = excluded.${set}`).bind(askId, userId, value).run();

async function markSeen(env: Env, user: User, id: string): Promise<void> {
  const res = await env.DB.prepare('UPDATE asks SET owner_seen_at = ? WHERE id = ? AND user_id = ?').bind(Date.now(), id, user.id).run();
  if (res.meta.changes) return;
  await foreignAsk(env, user, id);
  await viewRow(env, id, user.id, 'seen_at', Date.now());
}

export const REPORT_REASONS = ['inappropriate', 'person', 'insult', 'other'] as const;

/**
 * Meldung festhalten und Betreiber benachrichtigen. Ab FRIENDS.reportsToHide verschiedenen Meldungen ist die Frage
 * verborgen, bis sie geprüft wurde (POST /v1/admin/friends/reports). Die gemeldete Person erfährt nichts.
 */
export async function saveReport(env: Env, ask: AskRow, input: { reporter: string; reason: unknown; answerId?: string }): Promise<void> {
  const reason = REPORT_REASONS.includes(input.reason as (typeof REPORT_REASONS)[number]) ? (input.reason as string) : 'other';
  const answer = input.answerId ? await env.DB.prepare('SELECT * FROM ask_answers WHERE id = ? AND ask_id = ?').bind(input.answerId, ask.id).first<AnswerRow>() : null;
  if (input.answerId && !answer) throw goneAsk();
  const owner = await profileOf(env, ask.user_id);
  const excerpt = answer ? `${answer.name ?? 'Link'}: ${(JSON.parse(answer.answer) as Answer).message ?? ''}` : `${owner?.name ?? '?'}: ${ask.question}`;
  const res = await env.DB.prepare('INSERT OR IGNORE INTO ask_reports (id, ask_id, answer_id, reported_user, reporter, reason, excerpt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(randomToken('r_', 9), ask.id, answer?.id ?? '', answer ? answer.user_id : ask.user_id, input.reporter, reason, excerpt.slice(0, 300), Date.now())
    .run();
  if (!res.meta.changes) return;
  if (!answer && ask.held === 0) {
    const n = await env.DB.prepare("SELECT COUNT(DISTINCT reporter) AS n FROM ask_reports WHERE ask_id = ? AND answer_id = ''").bind(ask.id).first<{ n: number }>();
    if ((n?.n ?? 0) >= FRIENDS.reportsToHide) await env.DB.prepare('UPDATE asks SET held = ? WHERE id = ? AND held = 0').bind(HELD, ask.id).run();
  }
  await alert(env, 'Tuckly Meldung', `Gemeldetes ${answer ? 'Antwort' : 'Outfit'} (${reason}). Bitte innerhalb von 24 Stunden prüfen: Workflow "Server: Meldungen".`);
}

/** POST /v1/friends/asks/<id>/report {reason, answerId?} */
async function reportAsk(request: Request, env: Env, user: User, id: string): Promise<void> {
  const { body } = await readJson<{ reason?: unknown; answerId?: unknown }>(request, 1000);
  const found = (await visibleAsks(env, user.id, id))[0];
  if (!found) throw goneAsk();
  const answerId = typeof body.answerId === 'string' ? body.answerId : undefined;
  if (!answerId && found.row.user_id === user.id) throw goneAsk();
  await saveReport(env, found.row, { reporter: user.id, reason: body.reason, answerId });
  if (!answerId) await viewRow(env, id, user.id, 'hidden', 1);
  // Gemeldete Antworten unter der eigenen Frage verschwinden sofort.
  else if (found.row.user_id === user.id) await env.DB.prepare('DELETE FROM ask_answers WHERE id = ? AND ask_id = ?').bind(answerId, id).run();
}

// ── Zeitjob, Konto löschen, Verwaltung ──────────────────────────────────────────

/** Abgelaufene Fragen ganz löschen, alte Einladungen, Meldungen (90 Tage) und Tageszähler aufräumen. */
export async function runFriendsJobs(env: Env, now = Date.now()): Promise<{ removed: number }> {
  const { results } = await env.DB.prepare('SELECT * FROM asks WHERE expires_at <= ? LIMIT 200').bind(now).all<AskRow>();
  for (const ask of results) await removeAsk(env, ask);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM friend_invites WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM ask_reports WHERE created_at <= ?').bind(now - 90 * DAY),
    env.DB.prepare('DELETE FROM counters WHERE key IN (?, ?) AND period < ?').bind(ASKS_CREATED, ANSWERS_SENT, dayKey(now - 2 * DAY)),
    env.DB.prepare('DELETE FROM push_tokens WHERE updated_at <= ?').bind(now - 180 * DAY),
  ]);
  return { removed: results.length };
}

/** Vor dem Löschen des Kontos aufrufen (Bilder unter <konto-id>/ entfernt deleteAccount). */
export async function friendsOnDeleteAccount(env: Env, userId: string): Promise<void> {
  const { results: groups } = await env.DB.prepare('SELECT id FROM friend_groups WHERE owner_id = ?').bind(userId).all<{ id: string }>();
  for (const g of groups) await leaveGroup(env, userId, g.id);
  const { results: asks } = await env.DB.prepare('SELECT * FROM asks WHERE user_id = ?').bind(userId).all<AskRow>();
  for (const a of asks) await removeAsk(env, a);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM friendships WHERE user_id = ?1 OR friend_id = ?1').bind(userId),
    env.DB.prepare('DELETE FROM friend_requests WHERE from_user = ?1 OR to_user = ?1').bind(userId),
    env.DB.prepare('DELETE FROM friend_blocks WHERE user_id = ?1 OR blocked_id = ?1').bind(userId),
    env.DB.prepare('DELETE FROM friend_invites WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM friend_group_members WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ask_recipients WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ask_views WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ask_answers WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM push_tokens WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM friend_profiles WHERE user_id = ?').bind(userId),
  ]);
}

/**
 * GET /v1/admin/friends/reports – offene Meldungen mit Bildadressen.
 * POST {id, action: 'keep' | 'remove' | 'ban'} – in Ordnung (Frage wieder sichtbar), Inhalt löschen, Inhalt löschen und Person sperren.
 * POST {run: true, now?} – Zeitjob von Hand.
 */
export async function adminFriends(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  if (request.method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT r.*, a.image_key, a.image_count, a.held FROM ask_reports r LEFT JOIN asks a ON a.id = r.ask_id WHERE r.handled_at IS NULL ORDER BY r.created_at LIMIT 100`,
    ).all<{ id: string; ask_id: string; answer_id: string; reported_user: string | null; reason: string; excerpt: string; created_at: number; image_key: string | null; image_count: number | null; held: number | null }>();
    const origin = new URL(request.url).origin;
    return json(200, {
      reports: results.map((r) => ({
        id: r.id,
        what: r.answer_id ? 'answer' : 'ask',
        user: r.reported_user,
        reason: r.reason,
        excerpt: r.excerpt,
        at: new Date(r.created_at).toISOString(),
        hidden: r.held === HELD,
        images: r.image_key ? Array.from({ length: r.image_count ?? 0 }, (_, n) => `${origin}/f/img/${r.image_key}/${n}`) : [],
      })),
    });
  }
  const { body } = await readJson<{ id?: unknown; action?: unknown; run?: unknown; now?: unknown }>(request, 1000);
  if (body.run === true) return json(200, await runFriendsJobs(env, typeof body.now === 'number' ? body.now : Date.now()));
  const report = await env.DB.prepare('SELECT * FROM ask_reports WHERE id = ?').bind(String(body.id ?? '')).first<{ id: string; ask_id: string; answer_id: string; reported_user: string | null }>();
  if (!report) throw bad('Meldung nicht gefunden.', 'gone', 404);
  const ask = await env.DB.prepare('SELECT * FROM asks WHERE id = ?').bind(report.ask_id).first<AskRow>();
  if (body.action === 'keep') {
    if (ask && !report.answer_id) await env.DB.prepare('UPDATE asks SET held = 2 WHERE id = ?').bind(ask.id).run();
  } else if (body.action === 'remove' || body.action === 'ban') {
    if (report.answer_id) await env.DB.prepare('DELETE FROM ask_answers WHERE id = ?').bind(report.answer_id).run();
    else if (ask) await removeAsk(env, ask);
    if (body.action === 'ban' && report.reported_user) {
      const { results } = await env.DB.prepare('SELECT * FROM asks WHERE user_id = ?').bind(report.reported_user).all<AskRow>();
      for (const a of results) await removeAsk(env, a);
      await env.DB.prepare('UPDATE friend_profiles SET banned = 1 WHERE user_id = ?').bind(report.reported_user).run();
    }
  } else throw bad('Unbekannte Aktion.', 'action');
  await env.DB.prepare('UPDATE ask_reports SET handled_at = ? WHERE ask_id = ? AND answer_id = ?').bind(Date.now(), report.ask_id, report.answer_id).run();
  return json(200, { ok: true });
}

// ── Wege ────────────────────────────────────────────────────────────────────────

/** POST /v1/friends/push {token, lang} – Adresse dieses Handys; DELETE {token} meldet es ab. */
async function putToken(request: Request, env: Env, user: User): Promise<void> {
  const { body } = await readJson<{ token?: unknown; lang?: unknown }>(request, 1000);
  const token = typeof body.token === 'string' && /^Expo(nent)?PushToken\[[\w-]{10,80}\]$/.test(body.token) ? body.token : null;
  if (!token) throw bad('Ungültige Adresse.', 'token');
  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').bind(token, user.id).run();
    return;
  }
  await env.DB.prepare('INSERT INTO push_tokens (token, user_id, lang, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, lang = excluded.lang, updated_at = excluded.updated_at')
    .bind(token, user.id, typeof body.lang === 'string' ? body.lang.slice(0, 5) : 'de', Date.now())
    .run();
}

/** Alle Wege unter /v1/friends. Änderungen antworten mit der neuen Übersicht. */
export async function friendsRoute(request: Request, env: Env, user: User, ctx: ExecutionContext, path: string, method: string): Promise<Response | null> {
  if (path === '/v1/friends' && method === 'GET') return overview(request, env, user);
  if (!path.startsWith('/v1/friends/')) return null;
  if (!friendsEnabledFor(env, user.id)) throw bad('Diese Funktion gibt es noch nicht.', 'disabled', 404);
  const push = (m: PushMessage | null) => {
    if (m?.to.length) ctx.waitUntil(sendPush(env, m));
  };
  const done = () => overview(new Request(request.url), env, user);
  const rest = path.slice('/v1/friends/'.length);

  if (rest === 'profile' && method === 'PUT') return await putProfile(request, env, user), done();
  if (rest === 'push' && (method === 'POST' || method === 'DELETE')) return await putToken(request, env, user), json(200, { ok: true });
  if (rest === 'invites' && method === 'POST') return createInvite(request, env, user);
  const invite = rest.match(/^invites\/([\w-]{4,16})(\/accept)?$/);
  if (invite && method === 'GET' && !invite[2]) return peekInvite(request, env, user, invite[1]);
  if (invite && method === 'POST' && invite[2]) return push(await acceptInvite(request, env, user, invite[1])), done();

  if (rest === 'requests' && method === 'POST') return push(await createRequest(request, env, user)), done();
  const req = rest.match(/^requests\/([\w-]{1,64})$/);
  if (req && method === 'POST') return await acceptRequest(env, user, req[1]), done();
  if (req && method === 'DELETE') return await env.DB.prepare('DELETE FROM friend_requests WHERE from_user = ? AND to_user = ?').bind(req[1], user.id).run(), done();

  const person = rest.match(/^people\/([\w-]{1,64})$/);
  if (person && method === 'DELETE') return await env.DB.batch(unfriendStatements(env, user.id, person[1])), done();
  if (rest === 'blocks' && method === 'POST') return await block(request, env, user), done();
  const unblock = rest.match(/^blocks\/([\w-]{1,64})$/);
  if (unblock && method === 'DELETE') return await env.DB.prepare('DELETE FROM friend_blocks WHERE user_id = ? AND blocked_id = ?').bind(user.id, unblock[1]).run(), done();

  if (rest === 'groups' && method === 'POST') return push(await createGroup(request, env, user)), done();
  const group = rest.match(/^groups\/(g_[\w-]{1,32})(\/join)?$/);
  if (group && method === 'POST' && group[2]) return await joinGroup(env, user, group[1]), done();
  if (group && !group[2] && method === 'PATCH') return push(await updateGroup(request, env, user, group[1])), done();
  if (group && !group[2] && method === 'DELETE') return await leaveGroup(env, user.id, group[1]), done();

  if (rest === 'asks' && method === 'POST') {
    const { response, push: message } = await createAsk(request, env, user);
    push(message);
    return response;
  }
  const ask = rest.match(/^asks\/(a_[\w-]{1,32})(?:\/(answer|worn|link|seen|hide|report))?$/);
  if (ask) {
    const [, id, sub] = ask;
    if (!sub && method === 'DELETE') return await removeAsk(env, await ownAsk(env, user, id)), done();
    if (sub === 'answer' && method === 'PUT') return push(await putAnswer(request, env, user, id)), done();
    // „Rückgängig“
    if (sub === 'answer' && method === 'DELETE') return await env.DB.prepare('DELETE FROM ask_answers WHERE ask_id = ? AND voter = ?').bind(id, user.id).run(), done();
    if (method === 'POST') {
      if (sub === 'worn') return push(await setWorn(request, env, user, id)), done();
      if (sub === 'link') return addLink(request, env, user, id);
      if (sub === 'seen') return await markSeen(env, user, id), json(200, { ok: true });
      if (sub === 'hide') return await foreignAsk(env, user, id), await viewRow(env, id, user.id, 'hidden', 1), done();
      if (sub === 'report') return await reportAsk(request, env, user, id), done();
    }
  }
  return null;
}

/** Kurzer Text aus einem Formular (Seite ohne App). */
export const formText = (value: unknown, max: number): string => cleanText(value, max);

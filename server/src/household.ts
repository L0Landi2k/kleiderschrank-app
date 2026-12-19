import {
  cleanMemberName,
  HOUSEHOLD,
  INVITE_ALPHABET,
  normalizeInviteCode,
  SHARE_FILE_NAME,
  type HouseholdMemberInfo,
  type HouseholdStatus,
  type PartnerSuggestion,
  type SuggestionStatus,
} from '../../src/domain/household';
import { planHas } from '../../src/domain/plans';

import { codeAttemptBrake, type User } from './auth';
import { CORS, HttpError, json, randomToken, readJson, sha256, type Env } from './http';
import { familyOnLeave } from './family';
import { requireFeature } from './quota';
import { onPartnerJoined } from './rewards';

/**
 * Haushalt: Partner verknüpfen (Regeln in src/domain/household.ts).
 *
 * - Anlegen und Einladen braucht ein Abo (`partner`), Beitreten nicht: Wer eingeladen wird, bleibt kostenlos dabei.
 * - Jede Person lädt ihren geteilten Schrank selbst hoch (Stand als JSON + freigestellte Bilder) unter
 *   <konto-id>/share/… in R2; mit dem Konto oder beim Verlassen des Haushalts ist alles weg.
 * - Den Schrank des Partners lesen und ihm Outfits vorschlagen darf nur, wer ein Abo hat und wem es erlaubt wurde.
 *   Einzelne Bilder darf jedes Mitglied laden (nötig, um einen Vorschlag anzuzeigen), solange geteilt wird.
 * - Schalter: HOUSEHOLD_ENABLED = "0" schaltet alles ab (Status „aus“, die App zeigt dann keinen Einstieg).
 */

interface MemberRow {
  user_id: string;
  household_id: string;
  name: string;
  joined_at: number;
  share_wardrobe: number;
  allow_suggest: number;
  share_model: number;
  wardrobe_etag: string | null;
  wardrobe_at: number | null;
  wardrobe_count: number | null;
}

const enabled = (env: Env) => env.HOUSEHOLD_ENABLED !== '0';

function requireEnabled(env: Env): void {
  if (!enabled(env)) throw new HttpError(404, 'not_found_error', 'Diese Funktion ist noch nicht verfügbar.');
}

const shareState = (userId: string) => `${userId}/share/state.json`;
const sharePrefix = (userId: string) => `${userId}/share/files/`;

function shareKey(userId: string, name: string): string {
  if (!SHARE_FILE_NAME.test(name)) throw new HttpError(400, 'invalid_request_error', 'Ungültiger Dateiname.');
  return sharePrefix(userId) + name;
}

const memberOf = (env: Env, userId: string) => env.DB.prepare('SELECT * FROM household_members WHERE user_id = ?').bind(userId).first<MemberRow>();

async function membersOf(env: Env, householdId: string): Promise<MemberRow[]> {
  const { results } = await env.DB.prepare('SELECT * FROM household_members WHERE household_id = ? ORDER BY joined_at').bind(householdId).all<MemberRow>();
  return results;
}

async function requireMember(env: Env, user: User): Promise<{ me: MemberRow; partner: MemberRow | null }> {
  const me = await memberOf(env, user.id);
  if (!me) throw new HttpError(404, 'not_found_error', 'Du bist mit niemandem verknüpft.', { reason: 'no_household' });
  const partner = (await membersOf(env, me.household_id)).find((m) => m.user_id !== user.id) ?? null;
  return { me, partner };
}

async function requirePartner(env: Env, user: User): Promise<{ me: MemberRow; partner: MemberRow }> {
  const { me, partner } = await requireMember(env, user);
  if (!partner) throw new HttpError(409, 'invalid_request_error', 'Dein Partner ist noch nicht beigetreten.', { reason: 'no_partner' });
  return { me, partner };
}

const info = (m: MemberRow): HouseholdMemberInfo => ({
  userId: m.user_id,
  name: m.name,
  shareWardrobe: !!m.share_wardrobe,
  allowSuggest: !!m.allow_suggest,
  shareModel: !!m.share_model,
  wardrobe: m.wardrobe_etag && m.share_wardrobe ? { etag: m.wardrobe_etag, updatedAt: m.wardrobe_at ?? 0, count: m.wardrobe_count ?? 0 } : null,
});

async function statusOf(env: Env, user: User): Promise<HouseholdStatus> {
  if (!enabled(env)) return { enabled: false, household: null };
  const me = await memberOf(env, user.id);
  if (!me) return { enabled: true, household: null };
  const now = Date.now();
  const [members, invite, fresh] = await Promise.all([
    membersOf(env, me.household_id),
    env.DB.prepare('SELECT expires_at FROM household_invites WHERE household_id = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1').bind(me.household_id, now).first<{ expires_at: number }>(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM partner_suggestions WHERE to_user = ? AND status = 'new' AND created_at > ?").bind(user.id, now - HOUSEHOLD.suggestionTtlMs).first<{ n: number }>(),
  ]);
  const partner = members.find((m) => m.user_id !== user.id) ?? null;
  return {
    enabled: true,
    household: {
      id: me.household_id,
      me: info(me),
      partner: partner ? info(partner) : null,
      invite: !partner && invite ? { expiresAt: invite.expires_at } : null,
      canAct: planHas(user.plan, 'partner'),
      newSuggestions: fresh?.n ?? 0,
    },
  };
}

function inviteCode(): string {
  let code = '';
  while (code.length < HOUSEHOLD.inviteCodeLength) {
    // Ohne Schieflage: Bytes außerhalb des größten Vielfachen verwerfen.
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 256 - (256 % INVITE_ALPHABET.length) && code.length < HOUSEHOLD.inviteCodeLength) code += INVITE_ALPHABET[b % INVITE_ALPHABET.length];
    }
  }
  return code;
}

async function newInvite(env: Env, householdId: string, userId: string): Promise<{ code: string; expiresAt: number }> {
  const code = inviteCode();
  const expiresAt = Date.now() + HOUSEHOLD.inviteTtlMs;
  await env.DB.batch([
    // Immer nur eine offene Einladung.
    env.DB.prepare('DELETE FROM household_invites WHERE household_id = ?').bind(householdId),
    env.DB.prepare('INSERT INTO household_invites (code_hash, household_id, created_by, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(`invite:${code}`), householdId, userId, expiresAt),
  ]);
  return { code, expiresAt };
}

function nameFrom(body: { name?: unknown }): string {
  const name = cleanMemberName(body.name);
  if (!name) throw new HttpError(400, 'invalid_request_error', 'Bitte gib einen Namen an.');
  return name;
}

/** POST /v1/household {name} – Haushalt anlegen (Abo) und Einladungscode erzeugen. */
async function createHousehold(request: Request, env: Env, user: User): Promise<Response> {
  requireFeature(user, 'partner');
  const { body } = await readJson<{ name?: unknown }>(request, 1000);
  const name = nameFrom(body);
  if (await memberOf(env, user.id)) throw new HttpError(409, 'invalid_request_error', 'Du bist schon verknüpft.', { reason: 'already_member' });
  const id = randomToken('h_', 12);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO households (id, owner_id, created_at) VALUES (?, ?, ?)').bind(id, user.id, now),
    env.DB.prepare('INSERT INTO household_members (user_id, household_id, name, joined_at) VALUES (?, ?, ?, ?)').bind(user.id, id, name, now),
  ]);
  const invite = await newInvite(env, id, user.id);
  return json(201, { ...(await statusOf(env, user)), invite });
}

/** POST /v1/household/invite – neuen Code erzeugen (der alte verfällt). */
async function createInvite(env: Env, user: User): Promise<Response> {
  requireFeature(user, 'partner');
  const { me, partner } = await requireMember(env, user);
  if (partner) throw new HttpError(409, 'invalid_request_error', 'Ihr seid schon zu zweit.', { reason: 'full' });
  return json(200, { invite: await newInvite(env, me.household_id, user.id) });
}

/** POST /v1/household/join {code, name} – mit dem Code beitreten (ohne Abo möglich). */
async function joinHousehold(request: Request, env: Env, user: User): Promise<Response> {
  await codeAttemptBrake(request, env);
  const { body } = await readJson<{ code?: unknown; name?: unknown }>(request, 1000);
  const code = normalizeInviteCode(typeof body.code === 'string' ? body.code : '');
  if (code.length !== HOUSEHOLD.inviteCodeLength) throw new HttpError(400, 'invalid_request_error', `Der Code hat ${HOUSEHOLD.inviteCodeLength} Zeichen.`);
  const name = nameFrom(body);
  if (await memberOf(env, user.id)) throw new HttpError(409, 'invalid_request_error', 'Du bist schon verknüpft. Löse die Verknüpfung zuerst.', { reason: 'already_member' });
  const hash = await sha256(`invite:${code}`);
  const invite = await env.DB.prepare('SELECT household_id, created_by, expires_at FROM household_invites WHERE code_hash = ?').bind(hash).first<{ household_id: string; created_by: string; expires_at: number }>();
  if (!invite || invite.expires_at < Date.now()) throw new HttpError(404, 'not_found_error', 'Dieser Code ist unbekannt oder abgelaufen.', { reason: 'unknown_code' });
  if (invite.created_by === user.id) throw new HttpError(400, 'invalid_request_error', 'Das ist dein eigener Code.', { reason: 'own_code' });
  // Einlösen und Platz prüfen in einem Schritt: Der Code gilt genau einmal.
  const used = await env.DB.prepare('DELETE FROM household_invites WHERE code_hash = ? RETURNING household_id').bind(hash).first<{ household_id: string }>();
  if (!used) throw new HttpError(404, 'not_found_error', 'Dieser Code wurde gerade eingelöst.', { reason: 'unknown_code' });
  const members = await membersOf(env, invite.household_id);
  if (!members.length || members.length >= HOUSEHOLD.maxAdults) throw new HttpError(409, 'invalid_request_error', 'Diese Einladung gilt nicht mehr.', { reason: 'full' });
  await env.DB.prepare('INSERT INTO household_members (user_id, household_id, name, joined_at) VALUES (?, ?, ?, ?)').bind(user.id, invite.household_id, name, Date.now()).run();
  // Ohne eigenes Abo: ein Monat Plus zum Kennenlernen (einmal je Konto und Gerät, nicht bei Familie).
  await onPartnerJoined(env, user, invite.household_id);
  return json(200, await statusOf(env, user));
}

/** PATCH /v1/household/me {name?, shareWardrobe?, allowSuggest?, shareModel?} */
async function updateMe(request: Request, env: Env, user: User): Promise<Response> {
  const { me } = await requireMember(env, user);
  const { body } = await readJson<{ name?: unknown; shareWardrobe?: unknown; allowSuggest?: unknown; shareModel?: unknown }>(request, 1000);
  const name = body.name === undefined ? me.name : nameFrom(body);
  const flag = (v: unknown, current: number) => (typeof v === 'boolean' ? (v ? 1 : 0) : current);
  const share = flag(body.shareWardrobe, me.share_wardrobe);
  await env.DB.prepare('UPDATE household_members SET name = ?, share_wardrobe = ?, allow_suggest = ?, share_model = ? WHERE user_id = ?')
    .bind(name, share, flag(body.allowSuggest, me.allow_suggest), flag(body.shareModel, me.share_model), user.id)
    .run();
  // Teilen abgeschaltet: Der hochgeladene Schrank verschwindet sofort vom Server.
  if (!share && me.share_wardrobe) await dropShare(env, user.id);
  return json(200, await statusOf(env, user));
}

async function deletePrefix(env: Env, prefix: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const list = await env.BACKUP.list({ prefix, cursor });
    if (list.objects.length) await env.BACKUP.delete(list.objects.map((o) => o.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
}

async function dropShare(env: Env, userId: string): Promise<void> {
  await deletePrefix(env, `${userId}/share/`);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM share_files WHERE user_id = ?').bind(userId),
    env.DB.prepare('UPDATE household_members SET wardrobe_etag = NULL, wardrobe_at = NULL, wardrobe_count = NULL WHERE user_id = ?').bind(userId),
  ]);
}

/** Verknüpfung lösen: eigener geteilter Schrank und alle Vorschläge weg; allein gebliebene Haushalte ohne Abo-Inhaberin verschwinden. */
export async function leaveHousehold(env: Env, userId: string, keepFamilyCopy = false): Promise<void> {
  const me = await memberOf(env, userId);
  if (!me) return;
  await dropShare(env, userId);
  const others = (await membersOf(env, me.household_id)).filter((m) => m.user_id !== userId);
  await familyOnLeave(env, userId, me.household_id, !others.length, keepFamilyCopy);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM partner_suggestions WHERE household_id = ?').bind(me.household_id),
    env.DB.prepare('DELETE FROM household_members WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM household_invites WHERE household_id = ?').bind(me.household_id),
    ...(others.length ? [] : [env.DB.prepare('DELETE FROM households WHERE id = ?').bind(me.household_id)]),
  ]);
}

/** Anweisungen für „Konto löschen“ gibt es nicht als Batch: R2 und mehrere Schritte, daher vorab aufrufen. */
export const householdOnDeleteAccount = (env: Env, userId: string) => leaveHousehold(env, userId);

async function readBody(request: Request, max: number): Promise<ArrayBuffer> {
  if (Number(request.headers.get('content-length') ?? '0') > max) throw new HttpError(413, 'request_too_large', 'Datei zu groß.');
  const data = await request.arrayBuffer();
  if (data.byteLength > max) throw new HttpError(413, 'request_too_large', 'Datei zu groß.');
  return data;
}

async function requireSharing(env: Env, user: User): Promise<MemberRow> {
  const { me } = await requireMember(env, user);
  if (!me.share_wardrobe) throw new HttpError(409, 'invalid_request_error', 'Du teilst deinen Schrank gerade nicht.', { reason: 'not_sharing' });
  return me;
}

/** PUT /v1/household/wardrobe – eigenen geteilten Stand ablegen (JSON, von der App des Partners geprüft). */
async function putWardrobe(request: Request, env: Env, user: User): Promise<Response> {
  await requireSharing(env, user);
  const data = await readBody(request, HOUSEHOLD.maxStateBytes);
  let count = 0;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(data)) as { garments?: unknown };
    if (!Array.isArray(parsed.garments)) throw new Error('garments');
    count = parsed.garments.length;
  } catch {
    throw new HttpError(400, 'invalid_request_error', 'Ungültiger Stand.');
  }
  if (count > HOUSEHOLD.maxGarments) throw new HttpError(413, 'request_too_large', 'Zu viele Teile.');
  const written = await env.BACKUP.put(shareState(user.id), data, { httpMetadata: { contentType: 'application/json' } });
  const now = Date.now();
  await env.DB.prepare('UPDATE household_members SET wardrobe_etag = ?, wardrobe_at = ?, wardrobe_count = ? WHERE user_id = ?').bind(written.etag, now, count, user.id).run();
  return json(200, { ok: true, etag: written.etag, updatedAt: now, count });
}

/** PUT /v1/household/wardrobe/files/<name> */
async function putShareFile(request: Request, env: Env, user: User, name: string): Promise<Response> {
  await requireSharing(env, user);
  const key = shareKey(user.id, name);
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!/^image\/(png|jpeg|webp)$/.test(type)) throw new HttpError(400, 'invalid_request_error', 'Nur Bilder.');
  const data = await readBody(request, HOUSEHOLD.maxFileBytes);
  const [existing, total] = await Promise.all([
    env.DB.prepare('SELECT bytes FROM share_files WHERE user_id = ? AND name = ?').bind(user.id, name).first<{ bytes: number }>(),
    env.DB.prepare('SELECT COALESCE(SUM(bytes), 0) AS used, COUNT(*) AS n FROM share_files WHERE user_id = ?').bind(user.id).first<{ used: number; n: number }>(),
  ]);
  const used = (total?.used ?? 0) - (existing?.bytes ?? 0);
  if (used + data.byteLength > HOUSEHOLD.maxTotalBytes || (!existing && (total?.n ?? 0) >= HOUSEHOLD.maxGarments * 2 + 2)) {
    throw new HttpError(413, 'request_too_large', 'Der Speicher für den geteilten Schrank ist voll.');
  }
  await env.BACKUP.put(key, data, { httpMetadata: { contentType: type } });
  await env.DB.prepare('INSERT INTO share_files (user_id, name, bytes) VALUES (?, ?, ?) ON CONFLICT (user_id, name) DO UPDATE SET bytes = excluded.bytes').bind(user.id, name, data.byteLength).run();
  return json(200, { ok: true, bytes: data.byteLength });
}

async function listShareFiles(env: Env, user: User): Promise<Response> {
  const { results } = await env.DB.prepare('SELECT name FROM share_files WHERE user_id = ?').bind(user.id).all<{ name: string }>();
  return json(200, { files: results.map((r) => r.name) });
}

async function deleteShareFile(env: Env, user: User, name: string): Promise<Response> {
  await env.BACKUP.delete(shareKey(user.id, name));
  await env.DB.prepare('DELETE FROM share_files WHERE user_id = ? AND name = ?').bind(user.id, name).run();
  return json(200, { deleted: true });
}

function serve(object: R2ObjectBody | null, what: string): Response {
  if (!object) throw new HttpError(404, 'not_found_error', what);
  return new Response(object.body, {
    headers: { 'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream', etag: object.httpEtag, 'cache-control': 'private, max-age=86400', ...CORS },
  });
}

/** GET /v1/household/partner/wardrobe – Schrank des Partners (Abo, und der Partner teilt). */
async function getPartnerWardrobe(env: Env, user: User): Promise<Response> {
  requireFeature(user, 'partner');
  const { partner } = await requirePartner(env, user);
  if (!partner.share_wardrobe) throw new HttpError(403, 'permission_error', `${partner.name} teilt den Schrank gerade nicht.`, { reason: 'not_shared' });
  return serve(await env.BACKUP.get(shareState(partner.user_id)), 'Noch nichts geteilt.');
}

/** GET /v1/household/partner/files/<name> – einzelnes Bild (jedes Mitglied, solange geteilt wird). */
async function getPartnerFile(env: Env, user: User, name: string): Promise<Response> {
  const { partner } = await requirePartner(env, user);
  if (!partner.share_wardrobe) throw new HttpError(403, 'permission_error', 'Nicht geteilt.', { reason: 'not_shared' });
  return serve(await env.BACKUP.get(shareKey(partner.user_id, name)), 'Bild nicht gefunden.');
}

interface SuggestionRow {
  id: string;
  from_user: string;
  to_user: string;
  created_at: number;
  garment_ids: string;
  with_files: string;
  note: string | null;
  status: string;
}

const toSuggestion = (r: SuggestionRow): PartnerSuggestion => ({
  id: r.id,
  fromUserId: r.from_user,
  toUserId: r.to_user,
  createdAt: r.created_at,
  garmentIds: JSON.parse(r.garment_ids) as string[],
  withFiles: JSON.parse(r.with_files) as string[],
  note: r.note,
  status: r.status as SuggestionStatus,
});

/** POST /v1/household/suggestions {garmentIds, withFiles?, note?} – dem Partner ein Outfit aus seinem Schrank vorschlagen. */
async function createSuggestion(request: Request, env: Env, user: User): Promise<Response> {
  requireFeature(user, 'partner');
  const { me, partner } = await requirePartner(env, user);
  if (!partner.allow_suggest || !partner.share_wardrobe) throw new HttpError(403, 'permission_error', `${partner.name} möchte gerade keine Vorschläge.`, { reason: 'not_allowed' });
  const { body } = await readJson<{ garmentIds?: unknown; withFiles?: unknown; note?: unknown }>(request, 6000);
  const ids = Array.isArray(body.garmentIds) ? [...new Set(body.garmentIds.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)))] : [];
  if (ids.length < 1 || ids.length > HOUSEHOLD.suggestionItems) throw new HttpError(400, 'invalid_request_error', 'Ein Vorschlag braucht 1 bis 8 Teile.');
  const files = Array.isArray(body.withFiles) ? [...new Set(body.withFiles.filter((x): x is string => typeof x === 'string' && SHARE_FILE_NAME.test(x)))].slice(0, HOUSEHOLD.suggestionItems) : [];
  const note =
    typeof body.note === 'string'
      ? body.note
          .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, HOUSEHOLD.noteMax) || null
      : null;
  const now = Date.now();
  const today = await env.DB.prepare('SELECT COUNT(*) AS n FROM partner_suggestions WHERE from_user = ? AND created_at > ?').bind(user.id, now - 86400_000).first<{ n: number }>();
  if ((today?.n ?? 0) >= HOUSEHOLD.suggestionsPerDay) throw new HttpError(429, 'rate_limit_error', 'Das waren für heute genug Vorschläge. Morgen geht es weiter.');
  const id = randomToken('ps_', 12);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO partner_suggestions (id, household_id, from_user, to_user, created_at, garment_ids, with_files, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(
      id,
      me.household_id,
      user.id,
      partner.user_id,
      now,
      JSON.stringify(ids),
      JSON.stringify(files),
      note,
    ),
    // Nur die neuesten aufbewahren, Altes läuft ab.
    env.DB.prepare(
      `DELETE FROM partner_suggestions WHERE to_user = ?1 AND (created_at < ?2 OR id NOT IN (SELECT id FROM partner_suggestions WHERE to_user = ?1 ORDER BY created_at DESC LIMIT ?3))`,
    ).bind(partner.user_id, now - HOUSEHOLD.suggestionTtlMs, HOUSEHOLD.suggestionsKept),
  ]);
  return json(201, { suggestion: { id, fromUserId: user.id, toUserId: partner.user_id, createdAt: now, garmentIds: ids, withFiles: files, note, status: 'new' } satisfies PartnerSuggestion });
}

/** GET /v1/household/suggestions – an mich und von mir. */
async function listSuggestions(env: Env, user: User): Promise<Response> {
  await requireMember(env, user);
  const since = Date.now() - HOUSEHOLD.suggestionTtlMs;
  const { results } = await env.DB.prepare('SELECT * FROM partner_suggestions WHERE (to_user = ?1 OR from_user = ?1) AND created_at > ?2 ORDER BY created_at DESC LIMIT 60').bind(user.id, since).all<SuggestionRow>();
  const all = results.map(toSuggestion);
  return json(200, { incoming: all.filter((s) => s.toUserId === user.id), outgoing: all.filter((s) => s.fromUserId === user.id) });
}

/** POST /v1/household/suggestions/<id> {status} – annehmen oder ablehnen (nur die Empfängerin); DELETE zieht zurück (nur Absender). */
async function updateSuggestion(request: Request, env: Env, user: User, id: string): Promise<Response> {
  const { body } = await readJson<{ status?: unknown }>(request, 500);
  if (body.status !== 'saved' && body.status !== 'dismissed') throw new HttpError(400, 'invalid_request_error', 'Unbekannter Status.');
  const res = await env.DB.prepare('UPDATE partner_suggestions SET status = ? WHERE id = ? AND to_user = ?').bind(body.status, id, user.id).run();
  if (!(res.meta.changes ?? 0)) throw new HttpError(404, 'not_found_error', 'Vorschlag nicht gefunden.');
  return json(200, { ok: true });
}

async function deleteSuggestion(env: Env, user: User, id: string): Promise<Response> {
  const res = await env.DB.prepare('DELETE FROM partner_suggestions WHERE id = ? AND from_user = ?').bind(id, user.id).run();
  if (!(res.meta.changes ?? 0)) throw new HttpError(404, 'not_found_error', 'Vorschlag nicht gefunden.');
  return json(200, { deleted: true });
}

/** Alle Wege unter /v1/household. */
export async function householdRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  if (path === '/v1/household') {
    if (method === 'GET') return json(200, await statusOf(env, user));
    requireEnabled(env);
    if (method === 'POST') return createHousehold(request, env, user);
  }
  if (!path.startsWith('/v1/household/')) return null;
  requireEnabled(env);
  if (method === 'POST' && path === '/v1/household/invite') return createInvite(env, user);
  if (method === 'POST' && path === '/v1/household/join') return joinHousehold(request, env, user);
  if (path === '/v1/household/me') {
    if (method === 'PATCH') return updateMe(request, env, user);
    if (method === 'DELETE') {
      await leaveHousehold(env, user.id, true);
      return json(200, await statusOf(env, user));
    }
  }
  if (method === 'PUT' && path === '/v1/household/wardrobe') return putWardrobe(request, env, user);
  if (method === 'GET' && path === '/v1/household/wardrobe/files') return listShareFiles(env, user);
  const own = path.match(/^\/v1\/household\/wardrobe\/files\/([^/]+)$/);
  if (own) {
    const name = decodeURIComponent(own[1]);
    if (method === 'PUT') return putShareFile(request, env, user, name);
    if (method === 'DELETE') return deleteShareFile(env, user, name);
  }
  if (method === 'GET' && path === '/v1/household/partner/wardrobe') return getPartnerWardrobe(env, user);
  const theirs = path.match(/^\/v1\/household\/partner\/files\/([^/]+)$/);
  if (method === 'GET' && theirs) return getPartnerFile(env, user, decodeURIComponent(theirs[1]));
  if (path === '/v1/household/suggestions') {
    if (method === 'GET') return listSuggestions(env, user);
    if (method === 'POST') return createSuggestion(request, env, user);
  }
  const suggestion = path.match(/^\/v1\/household\/suggestions\/(ps_[\w-]{1,32})$/);
  if (suggestion) {
    if (method === 'POST') return updateSuggestion(request, env, user, suggestion[1]);
    if (method === 'DELETE') return deleteSuggestion(env, user, suggestion[1]);
  }
  return null;
}

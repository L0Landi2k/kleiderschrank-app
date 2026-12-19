import { CHILD_LIMITS, EMPTY_FAMILY, familyLimitProblem, mergeFamilyDocs, sanitizeFamilyDoc, type FamilyDoc } from '../../src/domain/children';
import { childProfilesFor, FAMILY } from '../../src/domain/plans';

import { getUser, type User } from './auth';
import { HttpError, json, type Env } from './http';

/**
 * Kinderprofile (Regeln in src/domain/children.ts): ein Dokument je Haushalt, das beide Erwachsenen bearbeiten;
 * ohne Haushalt je Konto (Alleinerziehende mit Premium). Keine Bilder, keine KI, nur die Stückliste.
 *
 * - Wie viele Kinder erlaubt sind, bestimmt die bessere Stufe im Haushalt (Premium 1, Familie 1–4 je nach Buchung).
 * - Ohne passende Stufe bleibt das Dokument lesbar (nichts geht verloren), Ändern ist gesperrt.
 * - Gleichzeitige Änderungen: `rev` zählt hoch; wer mit altem Stand schreibt, bekommt 409 mit dem aktuellen Dokument
 *   und führt in der App zusammen (`mergeFamilyDocs`).
 * - Schalter: FAMILY_ENABLED = "0" schaltet alles ab.
 */

interface DocRow {
  body: string;
  rev: number;
}

const enabled = (env: Env) => env.FAMILY_ENABLED !== '0';

/** Konten, die den Baby-Modus vor der Freigabe sehen (fachliche Prüfung, Demokonto). */
const isBabyTester = (env: Env, userId: string) =>
  (env.BABY_TESTERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .includes(userId);
/** Baby-Modus („Was zieht das Baby an?“): aus, bis die Regeln ärztlich geprüft sind (BABY_ENABLED = "1"). */
const babyOn = (env: Env, userId: string) => env.BABY_ENABLED === '1' || isBabyTester(env, userId);
const soloScope = (userId: string) => `u:${userId}`;

async function context(env: Env, user: User): Promise<{ scope: string; householdId: string | null; maxChildren: number }> {
  const me = await env.DB.prepare('SELECT household_id FROM household_members WHERE user_id = ?').bind(user.id).first<{ household_id: string }>();
  // Prüf-Konten bekommen ein Kinderprofil, damit sich der Baby-Modus ohne Abo ansehen lässt.
  let max = Math.max(childProfilesFor(user.plan, user.familyChildren), isBabyTester(env, user.id) ? 1 : 0);
  if (me) {
    const other = await env.DB.prepare('SELECT user_id FROM household_members WHERE household_id = ? AND user_id != ?').bind(me.household_id, user.id).first<{ user_id: string }>();
    const partner = other ? await getUser(env, other.user_id) : null;
    if (partner) max = Math.max(max, childProfilesFor(partner.plan, partner.familyChildren));
  }
  return { scope: me ? me.household_id : soloScope(user.id), householdId: me?.household_id ?? null, maxChildren: max };
}

function parse(row: DocRow | null): FamilyDoc {
  if (!row) return EMPTY_FAMILY;
  try {
    return sanitizeFamilyDoc(JSON.parse(row.body)) ?? EMPTY_FAMILY;
  } catch {
    return EMPTY_FAMILY;
  }
}

const readDoc = (env: Env, scope: string) => env.DB.prepare('SELECT body, rev FROM family_docs WHERE scope = ?').bind(scope).first<DocRow>();

/**
 * Dokument des Haushalts laden. Hatte die Person vorher allein Kinderprofile (Premium), wandern sie beim ersten
 * Abruf in den Haushalt (zusammengeführt, falls beide welche hatten).
 */
async function load(env: Env, user: User, scope: string, householdId: string | null): Promise<{ doc: FamilyDoc; rev: number }> {
  let row = await readDoc(env, scope);
  if (householdId) {
    const solo = await readDoc(env, soloScope(user.id));
    if (solo) {
      const merged = mergeFamilyDocs(parse(row), parse(solo));
      const rev = (row?.rev ?? 0) + 1;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO family_docs (scope, body, rev, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (scope) DO UPDATE SET body = ?2, rev = ?3, updated_at = ?4, updated_by = ?5').bind(
          scope,
          JSON.stringify(merged),
          rev,
          Date.now(),
          user.id,
        ),
        env.DB.prepare('DELETE FROM family_docs WHERE scope = ?').bind(soloScope(user.id)),
      ]);
      row = { body: JSON.stringify(merged), rev };
    }
  }
  return { doc: parse(row), rev: row?.rev ?? 0 };
}

async function status(env: Env, user: User): Promise<Response> {
  if (!enabled(env)) return json(200, { enabled: false });
  const { scope, householdId, maxChildren } = await context(env, user);
  const { doc, rev } = await load(env, user, scope, householdId);
  return json(200, { enabled: true, maxChildren, itemsPerChild: FAMILY.itemsPerChild, shared: !!householdId, baby: babyOn(env, user.id), babyDemo: isBabyTester(env, user.id), rev, doc });
}

async function put(request: Request, env: Env, user: User): Promise<Response> {
  if (!enabled(env)) throw new HttpError(404, 'not_found_error', 'Diese Funktion ist noch nicht verfügbar.');
  const { scope, householdId, maxChildren } = await context(env, user);
  if (maxChildren < 1) throw new HttpError(402, 'plan_required', 'Kinderprofile gibt es mit Premium oder Familie.', { reason: 'plan', feature: 'children' });
  if (Number(request.headers.get('content-length') ?? '0') > CHILD_LIMITS.docBytes) throw new HttpError(413, 'request_too_large', 'Zu viele Einträge.');
  const text = await request.text();
  if (text.length > CHILD_LIMITS.docBytes) throw new HttpError(413, 'request_too_large', 'Zu viele Einträge.');
  let body: { rev?: unknown; doc?: unknown };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    throw new HttpError(400, 'invalid_request_error', 'Ungültige Daten.');
  }
  const doc = sanitizeFamilyDoc(body.doc);
  if (!doc || typeof body.rev !== 'number') throw new HttpError(400, 'invalid_request_error', 'Ungültige Daten.');
  const current = await load(env, user, scope, householdId);
  if (body.rev !== current.rev) return json(409, { error: { type: 'conflict', message: 'Inzwischen geändert.' }, rev: current.rev, doc: current.doc });
  const problem = familyLimitProblem(doc, maxChildren);
  if (problem === 'children') {
    throw new HttpError(402, 'plan_required', maxChildren >= FAMILY.maxChildren ? 'Mehr Kinderprofile sind nicht möglich.' : 'Für ein weiteres Kind brauchst du ein größeres Familien-Abo.', { reason: 'children', maxChildren });
  }
  if (problem === 'items') throw new HttpError(409, 'invalid_request_error', `Je Kind sind ${FAMILY.itemsPerChild} Teile möglich. Sortiere zu klein Gewordenes aus.`, { reason: 'items' });
  const rev = current.rev + 1;
  // Nur schreiben, wenn der Stand noch derselbe ist (zwei Handys gleichzeitig).
  const res = await env.DB.prepare(
    `INSERT INTO family_docs (scope, body, rev, updated_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (scope) DO UPDATE SET body = ?2, rev = ?3, updated_at = ?4, updated_by = ?5 WHERE family_docs.rev = ?6`,
  )
    .bind(scope, JSON.stringify(doc), rev, Date.now(), user.id, current.rev)
    .run();
  if (!(res.meta.changes ?? 0)) {
    const fresh = await load(env, user, scope, householdId);
    return json(409, { error: { type: 'conflict', message: 'Inzwischen geändert.' }, rev: fresh.rev, doc: fresh.doc });
  }
  return json(200, { rev, doc, maxChildren });
}

/**
 * Haushalt verlassen: Wer geht, nimmt eine Kopie der Kinderprofile mit (beide Eltern behalten ihre Liste);
 * löst sich der Haushalt auf, verschwindet dessen Dokument.
 */
export async function familyOnLeave(env: Env, userId: string, householdId: string, dissolved: boolean, keepCopy: boolean): Promise<void> {
  const row = await readDoc(env, householdId);
  if (!row) return;
  const statements = [];
  if (keepCopy) {
    statements.push(
      env.DB.prepare('INSERT INTO family_docs (scope, body, rev, updated_at, updated_by) VALUES (?1, ?2, 1, ?3, ?4) ON CONFLICT (scope) DO NOTHING').bind(soloScope(userId), row.body, Date.now(), userId),
    );
  }
  if (dissolved) statements.push(env.DB.prepare('DELETE FROM family_docs WHERE scope = ?').bind(householdId));
  if (statements.length) await env.DB.batch(statements);
}

export async function familyRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  if (path !== '/v1/family') return null;
  if (method === 'GET') return status(env, user);
  if (method === 'PUT') return put(request, env, user);
  return null;
}

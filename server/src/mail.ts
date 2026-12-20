import PostalMime from 'postal-mime';

import { claudeCostUsd, type ClaudeUsage } from '../../src/domain/costs';
import {
  MAIL_IMPORT_MAX_TOKENS,
  MAIL_IMPORT_MODEL,
  MAIL_IMPORTS_PER_DAY,
  MAIL_IMPORTS_PER_MONTH,
  MAX_PENDING_MAIL_ITEMS,
  largerImageUrl,
  mailExtractionRequest,
  mailItemKey,
  parseMailAnswer,
  sanitizeMailItem,
  sanitizeMailItems,
  type MailItem,
  type MailLogEntry,
  type MailStatus,
} from '../../src/domain/mailImport';
import { answerText } from '../../src/domain/newPrice';
import { periodKey, planHas } from '../../src/domain/plans';
import { travelSource, tripFromJsonLd } from '../../src/domain/tripShare';

import { getUser, type User } from './auth';
import { guardBegin, type Spend } from './guard';
import { HttpError, json, randomToken, safeEqual, sha256, type Env } from './http';
import { fetchImage, IMAGE_TYPES, MAX_IMAGE_BYTES } from './inbox';
import { gmailVerification, orderFromJsonLd, prepareMail } from './mailText';
import { decrement, increment } from './quota';
import { putTripDraft } from './tripInbox';

/**
 * Bestellbestätigung per Mail weiterleiten → Teile.
 *
 * Jedes Konto bekommt auf Wunsch eine persönliche Adresse `schrank-xxxxxxxx@MAIL_DOMAIN`.
 * Cloudflare Email Routing reicht Mails an diese Adressen an `email()` im Worker weiter
 * (siehe index.ts). Der Worker liest die bestellten Artikel heraus (JSON-LD, sonst Haiku ohne
 * Werkzeuge), lädt die Produktbilder und legt die Artikel in den Eingang (Quelle `mail`).
 * Die Mail selbst wird nirgends gespeichert, nur ein kurzer Protokolleintrag (Status, Anzahl, Shop).
 *
 * Ohne MAIL_DOMAIN ist alles aus: Status „enabled: false“, Adresse anlegen und Testeingang 404.
 */

/** Größte angenommene Mail. */
export const MAX_MAIL_BYTES = 5 * 1024 * 1024;
const LOG_KEEP = 20;
/** So viele Produktbilder gleichzeitig laden. */
const IMAGE_CONCURRENCY = 4;
/** Ohne leicht verwechselbare Zeichen (l, 1, i, o, 0). */
const ALIAS_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export const mailEnabled = (env: Env) => !!env.MAIL_DOMAIN?.trim();
const mailDomain = (env: Env) => env.MAIL_DOMAIN!.trim().toLowerCase();

function notEnabled(): HttpError {
  return new HttpError(404, 'not_found_error', 'Nicht gefunden.');
}

/** Lokaler Teil einer Adresse, klein geschrieben; null, wenn die Domain nicht passt. */
function localPart(env: Env, address: string): string | null {
  const m = address.trim().toLowerCase().match(/^<?([^@<>\s]+)@([^@<>\s]+?)>?$/);
  if (!m || m[2] !== mailDomain(env)) return null;
  // „schrank-abc+zalando@…“: Plus-Zusatz ignorieren.
  return m[1].replace(/\+.*$/, '');
}

/** Konto zur Empfängeradresse (oder null). */
export async function findAliasUser(env: Env, to: string): Promise<string | null> {
  if (!mailEnabled(env)) return null;
  const local = localPart(env, to);
  if (!local || !/^schrank-[a-z2-9]{8}$/.test(local)) return null;
  const row = await env.DB.prepare('SELECT user_id FROM mail_aliases WHERE alias_hash = ?').bind(await sha256(`mail:${local}`)).first<{ user_id: string }>();
  return row?.user_id ?? null;
}

async function recentLog(env: Env, userId: string): Promise<MailLogEntry[]> {
  const { results } = await env.DB.prepare('SELECT at, status, items, skipped, shop, code FROM mail_log WHERE user_id = ? ORDER BY at DESC LIMIT 5')
    .bind(userId)
    .all<{ at: number; status: MailStatus; items: number; skipped: number; shop: string | null; code: string | null }>();
  return results.map((r) => ({ at: r.at, status: r.status, items: r.items, skipped: r.skipped, shop: r.shop, ...(r.code ? { code: r.code } : {}) }));
}

/** GET /v1/mail – an? eigene Adresse? zuletzt empfangen. */
export async function mailStatus(env: Env, user: User): Promise<Response> {
  if (!mailEnabled(env)) return json(200, { enabled: false, address: null, recent: [] });
  const row = await env.DB.prepare('SELECT alias FROM mail_aliases WHERE user_id = ?').bind(user.id).first<{ alias: string }>();
  return json(200, { enabled: true, address: row ? `${row.alias}@${mailDomain(env)}` : null, recent: await recentLog(env, user.id) });
}

/** POST /v1/mail/address – Adresse anlegen oder erneuern (die alte nimmt dann nichts mehr an). */
export async function createMailAddress(env: Env, user: User): Promise<Response> {
  if (!mailEnabled(env)) throw notEnabled();
  // Gleichverteilt: Bytes ab 248 (= 8 × 31) verwerfen.
  let code = '';
  while (code.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && code.length < 8) code += ALIAS_ALPHABET[b % ALIAS_ALPHABET.length];
  }
  const alias = `schrank-${code}`;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM mail_aliases WHERE user_id = ?').bind(user.id),
    env.DB.prepare('INSERT INTO mail_aliases (alias_hash, alias, user_id, created_at) VALUES (?, ?, ?, ?)').bind(await sha256(`mail:${alias}`), alias, user.id, Date.now()),
  ]);
  return json(201, { address: `${alias}@${mailDomain(env)}` });
}

/** DELETE /v1/mail/address – Adresse abschalten. */
export async function deleteMailAddress(env: Env, user: User): Promise<Response> {
  if (!mailEnabled(env)) throw notEnabled();
  await env.DB.prepare('DELETE FROM mail_aliases WHERE user_id = ?').bind(user.id).run();
  return json(200, { address: null });
}

/**
 * POST /v1/admin/mail/ingest?to=<adresse> – Rohmail (RFC 822) wie aus Email Routing einspielen.
 * Für Tests und lokale Prüfung; nur mit ADMIN_TOKEN. Antwortet mit dem Ergebnis.
 */
export async function adminIngestMail(request: Request, env: Env): Promise<Response> {
  if (!mailEnabled(env)) throw notEnabled();
  const auth = request.headers.get('authorization') ?? '';
  if (!env.ADMIN_TOKEN || !safeEqual(auth, `Bearer ${env.ADMIN_TOKEN}`)) throw new HttpError(401, 'authentication_error', 'Nicht erlaubt.');
  const to = new URL(request.url).searchParams.get('to') ?? '';
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > MAX_MAIL_BYTES) return json(413, { status: 'too_large', items: 0 });
  const userId = await findAliasUser(env, to);
  if (!userId) return json(404, { status: 'unknown', items: 0 });
  const result = await ingestMail(env, { userId, from: request.headers.get('x-mail-from') ?? '', raw });
  return json(200, result);
}

/** Eingang aus Email Routing (index.ts → email()). Unbekannte Adressen und zu große Mails werden abgewiesen. */
export async function receiveMail(message: ForwardableEmailMessage, env: Env): Promise<void> {
  if (!mailEnabled(env)) {
    message.setReject('Unknown address');
    return;
  }
  const userId = await findAliasUser(env, message.to);
  if (!userId) {
    message.setReject('Unknown address');
    return;
  }
  if (message.rawSize > MAX_MAIL_BYTES) {
    message.setReject('Message too large');
    return;
  }
  const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
  // Direkt abwarten statt waitUntil: Der Email-Handler bleibt so lange aktiv, bis alles im Eingang liegt
  // (waitUntil darf nach dem Ende des Handlers abgebrochen werden). Bilder laden mit Zeitlimit, siehe fetchImage.
  try {
    await ingestMail(env, { userId, from: message.from, raw });
  } catch (e) {
    console.error('Bestellmail nicht verarbeitet', e);
  }
}

export interface IngestResult {
  status: MailStatus;
  items: number;
  skipped: number;
  shop?: string;
}

const dayKey = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);

/** Mail lesen, Artikel herausziehen, Bilder laden, in den Eingang legen. */
export async function ingestMail(env: Env, input: { userId: string; from: string; raw: Uint8Array }): Promise<IngestResult> {
  const { userId } = input;
  const user = await getUser(env, userId);
  if (!user) return { status: 'unknown', items: 0, skipped: 0 };
  const batch = randomToken('m_', 9);
  const log = async (r: IngestResult, code?: string | null) => {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO mail_log (id, user_id, at, status, items, skipped, shop, code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(
        batch,
        userId,
        Date.now(),
        r.status,
        r.items,
        r.skipped,
        r.shop ?? null,
        code ?? null,
      ),
      env.DB.prepare('DELETE FROM mail_log WHERE user_id = ? AND id NOT IN (SELECT id FROM mail_log WHERE user_id = ? ORDER BY at DESC LIMIT ?)').bind(userId, userId, LOG_KEEP),
    ]);
    return r;
  };

  let email: Awaited<ReturnType<typeof PostalMime.parse>>;
  try {
    email = await PostalMime.parse(input.raw, { attachmentEncoding: 'arraybuffer', maxPartCount: 300, maxRfc822NestingDepth: 3, maxNestingDepth: 30 });
  } catch {
    return log({ status: 'failed', items: 0, skipped: 0 });
  }
  const headerFrom = email.from && 'address' in email.from ? (email.from.address ?? '') : '';

  // Gmail-Weiterleitung einrichten: Code anzeigen, zählt nicht als Bestellung. Der Umschlag-Absender ist bei
  // Google oft eine Bounce-Adresse, deshalb beide prüfen (Umschlag und Kopfzeile „From“).
  const subject = email.subject ?? '';
  const verify = gmailVerification([input.from, headerFrom], subject, email.text ?? '');
  if (verify) return log({ status: 'verify', items: 0, skipped: 0 }, verify.code);

  // Buchungsbestätigung (Hotel, Ferienwohnung, Flug) mit schema.org-Daten: Reise-Entwurf statt Bestellung, ohne KI.
  const prepared = prepareMail(email.html, email.text);
  const trip = tripFromJsonLd(prepared.jsonLd);
  if (trip?.places.length) {
    if (user.trialExpired || !planHas(user.plan, 'trip')) return log({ status: 'trial', items: 0, skipped: 0 });
    const day = dayKey();
    if (!(await increment(env, userId, 'mailTrips', day, MAIL_IMPORTS_PER_DAY))) return log({ status: 'limit', items: 0, skipped: 0 });
    const ok = await putTripDraft(env, userId, trip);
    return log({ status: ok ? 'trip' : 'no_order', items: 0, skipped: 0, shop: sourceOf(input.from, headerFrom) });
  }

  if (user.trialExpired || !planHas(user.plan, 'mailImport')) return log({ status: 'trial', items: 0, skipped: 0 });
  const day = dayKey();
  const month = periodKey();
  if (!(await increment(env, userId, 'mailImports', day, MAIL_IMPORTS_PER_DAY))) return log({ status: 'limit', items: 0, skipped: 0 });
  if (!(await increment(env, userId, 'mailImports', month, MAIL_IMPORTS_PER_MONTH))) {
    await decrement(env, userId, 'mailImports', day);
    return log({ status: 'limit', items: 0, skipped: 0 });
  }
  const giveBack = async () => {
    await decrement(env, userId, 'mailImports', day);
    await decrement(env, userId, 'mailImports', month);
  };

  type Candidate = { item: MailItem; imageUrl?: string };
  let candidates: Candidate[] = [];
  let shop: string | undefined;
  let orderedAt: string | undefined;

  const ld = orderFromJsonLd(prepared.jsonLd);
  if (ld) {
    shop = ld.shop;
    orderedAt = ld.orderedAt;
    for (const raw of ld.items) {
      const item = sanitizeMailItem({ ...raw, shop, orderedAt });
      if (item) candidates.push({ item, imageUrl: raw.imageUrl });
    }
  } else {
    if (!prepared.text.trim()) return log({ status: 'no_order', items: 0, skipped: 0 });
    // Kostenschutz (Not-Aus, Deckel): Mails kommen von außen, deshalb wie jeder andere KI-Aufruf begrenzt.
    const estimate = claudeCostUsd(MAIL_IMPORT_MODEL, { input_tokens: Math.ceil(prepared.text.length / 2.5) + 2000, output_tokens: MAIL_IMPORT_MAX_TOKENS });
    let spend: Spend;
    try {
      spend = await guardBegin(env, user, null, 'mail-import', estimate);
    } catch {
      await giveBack();
      return log({ status: 'limit', items: 0, skipped: 0 });
    }
    let msg: { model?: string; content?: { type: string; text?: string }[]; usage?: ClaudeUsage };
    try {
      const res = await fetch(`${env.ANTHROPIC_BASE_URL}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(mailExtractionRequest(prepared.text)),
        // Hängt die KI, darf der Mail-Handler nicht offen bleiben (Kontingent wird im catch zurückgegeben).
        signal: AbortSignal.timeout(25_000),
      });
      if (!res.ok) {
        console.error('Bestellmail: KI-Fehler', res.status, (await res.text()).slice(0, 300));
        await giveBack();
        await spend.finish(0);
        return log({ status: 'failed', items: 0, skipped: 0 });
      }
      msg = (await res.json()) as typeof msg;
    } catch {
      await giveBack();
      await spend.finish(0);
      return log({ status: 'failed', items: 0, skipped: 0 });
    }
    const model = msg.model ?? MAIL_IMPORT_MODEL;
    const cost = msg.usage ? claudeCostUsd(model, msg.usage) : estimate;
    await spend.finish(cost);
    await env.DB.prepare('INSERT INTO usage (user_id, at, kind, model, cost_usd, ref) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(userId, Date.now(), 'mail-import', model, cost, batch)
      .run();
    const extraction = parseMailAnswer(answerText(msg.content));
    if (!extraction.isOrder) return log({ status: 'no_order', items: 0, skipped: 0 });
    shop = extraction.shop;
    orderedAt = extraction.orderedAt;
    for (const raw of extraction.items) {
      // Nur Nummern aus der Antwort zählen: Adressen stammen immer aus der Mail selbst.
      const link = raw.link ? prepared.links[raw.link - 1] : undefined;
      const item = sanitizeMailItem({ ...raw, url: link, shop, orderedAt });
      if (item) candidates.push({ item, imageUrl: raw.image ? prepared.images[raw.image - 1] : undefined });
    }
  }
  // Doppelte (auch gegenüber schon wartenden Teilen) fallen weg.
  const known = new Set<string>();
  const { results: pending } = await env.DB.prepare("SELECT product FROM shop_inbox WHERE user_id = ? AND source = 'mail'").bind(userId).all<{ product: string }>();
  for (const p of pending) known.add(mailItemKey(JSON.parse(p.product) as MailItem));
  const keep = new Set(sanitizeMailItems(candidates.map((c) => c.item)).map(mailItemKey));
  candidates = candidates.filter((c) => {
    const key = mailItemKey(c.item);
    if (!keep.has(key) || known.has(key)) return false;
    known.add(key);
    return true;
  });
  if (!candidates.length) return log({ status: 'ok', items: 0, skipped: 0, shop });

  let free = MAX_PENDING_MAIL_ITEMS - pending.length;
  let items = 0;
  let skipped = 0;
  // Bilder in Gruppen zu IMAGE_CONCURRENCY parallel laden, dann der Reihe nach ablegen (Reihenfolge der Mail bleibt).
  // Gesamtfrist für Bilder: danach zählen die übrigen Teile als übersprungen.
  const imageDeadline = Date.now() + 20_000;
  for (let start = 0; start < candidates.length; start += IMAGE_CONCURRENCY) {
    const group = candidates.slice(start, start + IMAGE_CONCURRENCY);
    if (Date.now() > imageDeadline) {
      skipped += group.length;
      continue;
    }
    const images = free > 0 ? await Promise.all(group.map((c) => (c.imageUrl ? loadImage(env, c.imageUrl, email.attachments) : null))) : group.map(() => null);
    for (const [i, c] of group.entries()) {
      const image = free > 0 ? images[i] : null;
      if (!image) {
        skipped++;
        continue;
      }
      const id = randomToken('i_', 9);
      await env.BACKUP.put(`${userId}/inbox/${id}`, image.bytes, { httpMetadata: { contentType: image.mimeType } });
      await env.DB.prepare('INSERT INTO shop_inbox (id, user_id, created_at, product, mime_type, source, batch) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, userId, Date.now(), JSON.stringify(c.item), image.mimeType, 'mail', batch)
        .run();
      items++;
      free--;
    }
  }
  return log({ status: 'ok', items, skipped, shop });
}

/** Anbieter einer Buchungsmail für das Protokoll („Booking.com“), aus der Absender-Domain. */
function sourceOf(...from: string[]): string | undefined {
  for (const f of from) {
    const domain = /@([\w.-]+)/.exec(f)?.[1]?.toLowerCase();
    const source = domain ? travelSource(`https://${domain}/`) : undefined;
    if (source) return source;
  }
  return undefined;
}

type Attachment = { contentId?: string; mimeType: string; content: ArrayBuffer | Uint8Array | string };

/** Bild aus Anhang (cid:) oder aus dem Netz; zuerst eine größere Fassung des Shop-CDNs. */
async function loadImage(env: Env, src: string, attachments: Attachment[]): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
  if (/^cid:/i.test(src)) {
    const cid = src.slice(4).replace(/^<|>$/g, '').toLowerCase();
    const a = attachments.find((x) => (x.contentId ?? '').replace(/^<|>$/g, '').toLowerCase() === cid);
    if (!a || typeof a.content === 'string') return null;
    const mimeType = a.mimeType.split(';')[0].trim().toLowerCase();
    const bytes = a.content instanceof Uint8Array ? a.content : new Uint8Array(a.content);
    if (!IMAGE_TYPES.includes(mimeType) || bytes.byteLength > MAX_IMAGE_BYTES || bytes.byteLength < 100) return null;
    return { bytes, mimeType };
  }
  for (const url of [largerImageUrl(src), src]) {
    if (!url) continue;
    try {
      const image = await fetchImage(env, url);
      // Winzige Antworten sind Platzhalter oder Zählpixel.
      if (image.bytes.byteLength >= 100) return image;
    } catch {
      // nächste Fassung versuchen
    }
  }
  return null;
}

import {
  CLAIM_REASONS,
  CONTACT_BLOCKED_MESSAGE,
  FINAL_STATUSES,
  MARKET,
  MARKET_DENIAL_MESSAGE,
  TIMEOUT_NEXT,
  canDo,
  claimNeedsPhotos,
  containsContactInfo,
  discountRefundCents,
  dueTimeout,
  isValidDiscount,
  listingLimitError,
  marketDenial,
  marketFeeCents,
  orderDeadline,
  sellerPayoutCents,
  type ClaimReason,
  type OrderAction,
  type OrderStatus,
  type TimeoutAction,
} from '../../src/domain/market';

import type { User } from './auth';
import { CORS, HttpError, json, randomToken, readJson, safeEqual, type Env } from './http';
import { rolloutEnabled } from './rollout';
import { accountLink, createCheckout, createSellerAccount, getAccount, refund, stripeConfigured, transfer, verifyWebhook } from './stripe';

/**
 * Marktplatz mit Käuferschutz (Konzept: Claude-Doc „Marktplatz-Konzept mit Käuferschutz“).
 *
 * - Ausgeschaltet, bis MARKET_ENABLED = "1", die automatische Freischaltung greift (rollout.ts: 5.000 aktive
 *   Nutzerinnen an 7 Tagen in Folge + 1.000 Teile zum Verkaufen) oder das Konto in MARKET_TESTERS steht: sonst 404.
 * - Kaufen und Verkaufen nur mit aktivem Abo; Stöbern für alle.
 * - Geld liegt bei Stripe, bis die Käuferin freigibt (72 h nach Zustellung, sonst automatisch);
 *   Überweisung an den Verkäufer 24 h nach Freigabe, abzüglich 10 % + 0,50 €.
 * - Reklamation mit Fotos und Grund; Verkäufer erkennt an (Nachlass oder Rücknahme) oder widerspricht
 *   (Support entscheidet). Betrug: Sofortsperre, offene Bestellungen werden erstattet.
 * - Fristen erledigt der Zeitjob (`runMarketJobs`, alle 15 Minuten).
 */

const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// ── Schalter und Zugang ──────────────────────────────────────────────────────────

export async function marketEnabledFor(env: Env, userId: string | null): Promise<boolean> {
  if (env.MARKET_ENABLED === '1') return true;
  // Automatisch freigeschaltet, sobald genug Nutzerinnen da sind (rollout.ts).
  if (await rolloutEnabled(env, 'market')) return true;
  if (!userId) return false;
  return (env.MARKET_TESTERS ?? '')
    .split(',')
    .map((s) => s.trim())
    .includes(userId);
}

async function gate(env: Env, user: User): Promise<void> {
  if (!(await marketEnabledFor(env, user.id))) throw new HttpError(404, 'market_disabled', 'Den Marktplatz gibt es noch nicht.');
}

async function isBanned(env: Env, user: User): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS x FROM sanctions WHERE user_id = ?1 AND kind = 'ban'
     UNION SELECT 1 FROM market_bans b JOIN users u ON u.device_hash = b.key WHERE u.id = ?1
     UNION SELECT 1 FROM market_bans b JOIN market_sellers s ON s.stripe_account = b.key WHERE s.user_id = ?1
     LIMIT 1`,
  )
    .bind(user.id)
    .first();
  return !!row;
}

/** Kaufen/Verkaufen: aktives Abo und keine Sperre. */
async function requireTrader(env: Env, user: User): Promise<void> {
  const denial = marketDenial({ plan: user.plan, banned: await isBanned(env, user) });
  if (denial) throw new HttpError(403, `market_${denial}`, MARKET_DENIAL_MESSAGE[denial]);
}

function returnUrl(env: Env, path: string): string {
  return `${(env.MARKET_RETURN_URL || 'https://kleiderschrank.app/markt').replace(/\/+$/, '')}${path}`;
}

// ── Zeilen ──────────────────────────────────────────────────────────────────────

interface ListingRow {
  id: string;
  seller_id: string;
  garment_id: string | null;
  created_at: number;
  status: string;
  title: string;
  description: string;
  price_cents: number;
  shipping_cents: number;
  traits: string;
  photo_count: number;
  has_cover: number;
}

interface OrderRow {
  id: string;
  listing_id: string;
  buyer_id: string;
  seller_id: string;
  created_at: number;
  status: OrderStatus;
  status_at: number;
  price_cents: number;
  shipping_cents: number;
  discount_percent: number;
  checkout_id: string | null;
  payment_intent: string | null;
  tracking: string | null;
  return_tracking: string | null;
  transfer_id: string | null;
  refunded_cents: number;
}

function listingOut(r: ListingRow) {
  return {
    id: r.id,
    sellerId: r.seller_id,
    garmentId: r.garment_id,
    createdAt: r.created_at,
    status: r.status,
    title: r.title,
    description: r.description,
    priceCents: r.price_cents,
    shippingCents: r.shipping_cents,
    traits: JSON.parse(r.traits) as Record<string, unknown>,
    photoCount: r.photo_count,
    hasCover: !!r.has_cover,
  };
}

function orderOut(o: OrderRow, userId: string) {
  return {
    id: o.id,
    listingId: o.listing_id,
    role: o.buyer_id === userId ? 'buyer' : 'seller',
    createdAt: o.created_at,
    status: o.status,
    statusAt: o.status_at,
    deadline: orderDeadline(o.status, o.status_at),
    priceCents: o.price_cents,
    shippingCents: o.shipping_cents,
    discountPercent: o.discount_percent,
    feeCents: marketFeeCents(Math.round((o.price_cents * (100 - o.discount_percent)) / 100)),
    payoutCents: sellerPayoutCents(o.price_cents, o.shipping_cents, o.discount_percent),
    tracking: o.tracking,
    returnTracking: o.return_tracking,
    refundedCents: o.refunded_cents,
  };
}

async function getListing(env: Env, id: string): Promise<ListingRow> {
  const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first<ListingRow>();
  if (!row) throw new HttpError(404, 'not_found_error', 'Inserat nicht gefunden.');
  return row;
}

async function getOrder(env: Env, id: string): Promise<OrderRow> {
  const row = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first<OrderRow>();
  if (!row) throw new HttpError(404, 'not_found_error', 'Bestellung nicht gefunden.');
  return row;
}

function roleOf(o: OrderRow, user: User): 'buyer' | 'seller' {
  if (o.buyer_id === user.id) return 'buyer';
  if (o.seller_id === user.id) return 'seller';
  throw new HttpError(404, 'not_found_error', 'Bestellung nicht gefunden.');
}

async function sellerRow(env: Env, userId: string) {
  return env.DB.prepare('SELECT * FROM market_sellers WHERE user_id = ?')
    .bind(userId)
    .first<{ user_id: string; stripe_account: string | null; payouts_enabled: number; completed_sales: number; lost_claims: number; failed_claims: number }>();
}

// ── Statuswechsel mit Geldbewegung ────────────────────────────────────────────────

async function logEvent(env: Env, orderId: string, actor: string, event: string, detail?: unknown) {
  await env.DB.prepare('INSERT INTO order_events (order_id, at, actor, event, detail) VALUES (?, ?, ?, ?, ?)')
    .bind(orderId, Date.now(), actor, event, detail === undefined ? null : JSON.stringify(detail))
    .run();
}

/** Status wechseln, nur wenn er noch `from` ist (zwei gleichzeitige Aufrufe können nicht doppelt auszahlen). */
async function move(env: Env, o: OrderRow, to: OrderStatus, actor: string, event: string, extra: Record<string, string | number | null> = {}): Promise<boolean> {
  const cols = Object.keys(extra);
  const set = ['status = ?', 'status_at = ?', ...cols.map((c) => `${c} = ?`)].join(', ');
  const res = await env.DB.prepare(`UPDATE orders SET ${set} WHERE id = ? AND status = ?`)
    .bind(to, Date.now(), ...cols.map((c) => extra[c]), o.id, o.status)
    .run();
  if (!(res.meta.changes ?? 0)) return false;
  await logEvent(env, o.id, actor, event, { from: o.status, to });
  return true;
}

async function setListingStatus(env: Env, id: string, status: string) {
  await env.DB.prepare('UPDATE listings SET status = ?, updated_at = ? WHERE id = ?').bind(status, Date.now(), id).run();
}

async function refundOrder(env: Env, o: OrderRow, amountCents: number, key: string): Promise<void> {
  if (amountCents <= 0 || !o.payment_intent) return;
  await refund(env, o.payment_intent, amountCents, `refund-${o.id}-${key}`);
  await env.DB.prepare('UPDATE orders SET refunded_cents = refunded_cents + ? WHERE id = ?').bind(amountCents, o.id).run();
}

async function bumpSeller(env: Env, userId: string, column: 'completed_sales' | 'lost_claims' | 'failed_claims') {
  await env.DB.prepare(
    `INSERT INTO market_sellers (user_id, created_at, ${column}) VALUES (?, ?, 1)
     ON CONFLICT (user_id) DO UPDATE SET ${column} = ${column} + 1`,
  )
    .bind(userId, Date.now())
    .run();
}

/** Volle Erstattung (Storno, Rücknahme, Sperre des Verkäufers). */
async function refundFully(env: Env, o: OrderRow, actor: string, event: string, to: OrderStatus): Promise<boolean> {
  if (!(await move(env, o, to, actor, event))) return false;
  await refundOrder(env, o, o.price_cents + o.shipping_cents - o.refunded_cents, event);
  return true;
}

/** Auszahlung an den Verkäufer. Ohne eingerichtetes Konto bleibt die Bestellung „released“ und wird später erneut versucht. */
async function payout(env: Env, o: OrderRow): Promise<boolean> {
  const seller = await sellerRow(env, o.seller_id);
  const banned = await env.DB.prepare("SELECT 1 FROM sanctions WHERE user_id = ? AND kind = 'ban'").bind(o.seller_id).first();
  if (banned) return move(env, o, 'frozen', 'system', 'payout_frozen');
  if (!seller?.stripe_account || !seller.payouts_enabled) return false;
  const t = await transfer(env, seller.stripe_account, sellerPayoutCents(o.price_cents, o.shipping_cents, o.discount_percent), o.id);
  if (!(await move(env, o, 'paid_out', 'system', 'payout', { transfer_id: t.id }))) return false;
  await bumpSeller(env, o.seller_id, 'completed_sales');
  await setListingStatus(env, o.listing_id, 'sold');
  return true;
}

/** Automatik nach Fristablauf. */
async function applyTimeout(env: Env, o: OrderRow, action: TimeoutAction): Promise<boolean> {
  switch (action) {
    case 'expire_payment':
      if (!(await move(env, o, 'cancelled', 'system', action))) return false;
      await setListingStatus(env, o.listing_id, 'active');
      return true;
    case 'cancel_unshipped':
      if (!(await refundFully(env, o, 'system', action, 'cancelled'))) return false;
      await setListingStatus(env, o.listing_id, 'active');
      return true;
    case 'payout':
      return payout(env, o);
    case 'return_received_by_silence':
      if (!(await refundFully(env, o, 'system', action, 'refunded'))) return false;
      await bumpSeller(env, o.seller_id, 'lost_claims');
      await setListingStatus(env, o.listing_id, 'removed');
      return true;
    default:
      return move(env, o, TIMEOUT_NEXT[action], 'system', action);
  }
}

/** Zeitjob: alle fälligen Fristen abarbeiten. Liefert die Zahl der Änderungen. */
export async function runMarketJobs(env: Env, now = Date.now()): Promise<number> {
  const open = await env.DB.prepare(`SELECT * FROM orders WHERE status NOT IN (${FINAL_STATUSES.map(() => '?').join(', ')}) ORDER BY status_at LIMIT 500`)
    .bind(...FINAL_STATUSES)
    .all<OrderRow>();
  let changed = 0;
  for (const o of open.results) {
    const action = dueTimeout(o.status, o.status_at, now);
    if (!action) continue;
    try {
      if (await applyTimeout(env, o, action)) changed++;
    } catch (e) {
      // Einzelner Fehler (z. B. Stripe kurz weg) hält die anderen nicht auf; nächster Lauf versucht es erneut.
      console.error('market job', o.id, action, e);
    }
  }
  return changed;
}

// ── Endpunkte: Inserate ─────────────────────────────────────────────────────────

/** GET /v1/market/status – ist der Marktplatz für dieses Konto an, darf es handeln? */
export async function marketStatus(env: Env, user: User): Promise<Response> {
  if (!(await marketEnabledFor(env, user.id))) return json(200, { enabled: false });
  const banned = await isBanned(env, user);
  const denial = marketDenial({ plan: user.plan, banned });
  const seller = await sellerRow(env, user.id);
  return json(200, {
    enabled: true,
    canTrade: !denial,
    denial,
    paymentsReady: stripeConfigured(env),
    seller: {
      payoutsEnabled: !!seller?.payouts_enabled,
      completedSales: seller?.completed_sales ?? 0,
      lostClaims: seller?.lost_claims ?? 0,
    },
  });
}

interface ListingInput {
  garmentId?: string;
  title?: string;
  description?: string;
  priceCents?: number;
  shippingCents?: number;
  traits?: Record<string, unknown>;
}

/** Nur bekannte Merkmale übernehmen, Texte kürzen. */
function cleanTraits(t: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!t || typeof t !== 'object') throw new HttpError(400, 'invalid_request_error', 'Merkmale fehlen.');
  const str = (v: unknown, max = 60) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 12).map((x) => (x as string).slice(0, 40)) : []);
  const category = str(t.category, 20);
  if (!category) throw new HttpError(400, 'invalid_request_error', 'Kategorie fehlt.');
  const colors = Array.isArray(t.colors)
    ? t.colors
        .slice(0, 5)
        .filter((c): c is { name: string; hex: string; share: number } => !!c && typeof c === 'object' && typeof (c as { name?: unknown }).name === 'string')
        .map((c) => ({ name: c.name.slice(0, 20), hex: str(c.hex, 9) ?? '#888888', share: typeof c.share === 'number' ? c.share : 1 }))
    : [];
  return {
    category,
    subcategory: str(t.subcategory) ?? '',
    name: str(t.name, 80) ?? '',
    colors,
    pattern: str(t.pattern, 20) ?? 'solid',
    fit: str(t.fit, 20),
    styleTags: strs(t.styleTags),
    formality: typeof t.formality === 'number' ? Math.min(5, Math.max(1, Math.round(t.formality))) : 3,
    occasions: strs(t.occasions),
    gender: str(t.gender, 10),
    size: str(t.size, 20),
    brand: str(t.brand, 60),
    brandTier: str(t.brandTier, 20),
    condition: str(t.condition, 20),
    conditionNotes: str(t.conditionNotes, 300),
    seasons: strs(t.seasons),
    material: str(t.material, 60),
    /** Passform-Angaben des Verkäufers: fällt klein/normal/groß aus, getragen eng/normal/locker. */
    runsSize: str(t.runsSize, 10),
    wornFit: str(t.wornFit, 10),
  };
}

function checkPrice(price: unknown, shipping: unknown): { price: number; shipping: number } {
  if (typeof price !== 'number' || !Number.isInteger(price) || price < MARKET.minPriceCents || price > MARKET.maxPriceCents) {
    throw new HttpError(400, 'invalid_request_error', 'Preis zwischen 1 € und 1.000 € angeben.');
  }
  if (typeof shipping !== 'number' || !Number.isInteger(shipping) || shipping < 0 || shipping > MARKET.maxShippingCents) {
    throw new HttpError(400, 'invalid_request_error', 'Versandkosten zwischen 0 € und 20 € angeben.');
  }
  return { price, shipping };
}

/** POST /v1/market/listings – Entwurf anlegen. Fotos danach hochladen, dann veröffentlichen. */
export async function createListing(request: Request, env: Env, user: User): Promise<Response> {
  await gate(env, user);
  await requireTrader(env, user);
  const { body } = await readJson<ListingInput>(request, 20_000);
  const title = (body.title ?? '').trim().slice(0, 80);
  if (title.length < 3) throw new HttpError(400, 'invalid_request_error', 'Titel fehlt.');
  const description = (body.description ?? '').trim().slice(0, 1000);
  if (containsContactInfo(description)) throw new HttpError(400, 'contact_info', CONTACT_BLOCKED_MESSAGE);
  const { price, shipping } = checkPrice(body.priceCents, body.shippingCents);
  const traits = cleanTraits(body.traits);
  const id = randomToken('l_', 9);
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO listings (id, seller_id, garment_id, created_at, updated_at, status, title, description, price_cents, shipping_cents, traits)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?)`,
  )
    .bind(id, user.id, typeof body.garmentId === 'string' ? body.garmentId.slice(0, 64) : null, now, now, title, description, price, shipping, JSON.stringify(traits))
    .run();
  return json(201, { listing: listingOut(await getListing(env, id)) });
}

/** PUT /v1/market/listings/:id/photos/:n – Foto (0 = Shop-Foto, 1… = echte Fotos). */
export async function putListingPhoto(request: Request, env: Env, user: User, id: string, n: number): Promise<Response> {
  await gate(env, user);
  const l = await getListing(env, id);
  if (l.seller_id !== user.id) throw new HttpError(404, 'not_found_error', 'Inserat nicht gefunden.');
  if (l.status !== 'draft' && l.status !== 'active') throw new HttpError(409, 'conflict', 'Das Inserat ist reserviert oder verkauft.');
  if (n < 0 || n > MARKET.maxPhotos) throw new HttpError(400, 'invalid_request_error', `Höchstens ${MARKET.maxPhotos} Fotos.`);
  const data = await readPhoto(request);
  await env.BACKUP.put(`market/${id}/${n}`, data.bytes, { httpMetadata: { contentType: data.type } });
  // Echte Fotos zählen (Nummer 0 ist das Shop-Foto).
  const stored = await env.BACKUP.list({ prefix: `market/${id}/` });
  const real = stored.objects.filter((o) => !o.key.endsWith('/0')).length;
  const cover = stored.objects.some((o) => o.key.endsWith('/0')) ? 1 : 0;
  await env.DB.prepare('UPDATE listings SET photo_count = ?, has_cover = ?, updated_at = ? WHERE id = ?').bind(real, cover, Date.now(), id).run();
  return json(200, { ok: true });
}

async function readPhoto(request: Request): Promise<{ bytes: ArrayBuffer; type: string }> {
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim();
  if (!PHOTO_TYPES.includes(type)) throw new HttpError(415, 'invalid_request_error', 'Nur JPEG, PNG oder WebP.');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new HttpError(413, 'request_too_large', 'Foto zu groß.');
  if (bytes.byteLength < 100) throw new HttpError(400, 'invalid_request_error', 'Foto fehlt.');
  return { bytes, type };
}

/** GET /v1/market/listings/:id/photos/:n */
export async function getListingPhoto(env: Env, user: User, id: string, n: number): Promise<Response> {
  await gate(env, user);
  const l = await getListing(env, id);
  if (l.status === 'draft' && l.seller_id !== user.id) throw new HttpError(404, 'not_found_error', 'Foto nicht gefunden.');
  const obj = await env.BACKUP.get(`market/${id}/${n}`);
  if (!obj) throw new HttpError(404, 'not_found_error', 'Foto nicht gefunden.');
  return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg', 'cache-control': 'private, max-age=3600', ...CORS } });
}

/** POST /v1/market/listings/:id/publish – nur mit Pflichtfotos und innerhalb der Grenzen für neue Verkäufer. */
export async function publishListing(env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  await requireTrader(env, user);
  const l = await getListing(env, id);
  if (l.seller_id !== user.id) throw new HttpError(404, 'not_found_error', 'Inserat nicht gefunden.');
  if (l.status !== 'draft') throw new HttpError(409, 'conflict', 'Das Inserat ist schon veröffentlicht.');
  if (l.photo_count < MARKET.minPhotos) {
    throw new HttpError(400, 'photos_missing', `Bitte mindestens ${MARKET.minPhotos} echte Fotos hochladen: Vorderseite, Rückseite und Etikett.`);
  }
  const seller = await sellerRow(env, user.id);
  const active = await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(price_cents), 0) AS v FROM listings WHERE seller_id = ? AND status IN ('active', 'reserved')")
    .bind(user.id)
    .first<{ n: number; v: number }>();
  const limit = listingLimitError(
    { completedSales: seller?.completed_sales ?? 0, lostClaims: seller?.lost_claims ?? 0, activeListings: active?.n ?? 0, activeValueCents: active?.v ?? 0 },
    l.price_cents,
  );
  if (limit) throw new HttpError(403, 'seller_limit', limit);
  await setListingStatus(env, id, 'active');
  return json(200, { listing: listingOut(await getListing(env, id)) });
}

/** PATCH /v1/market/listings/:id {priceCents?, shippingCents?, description?} – solange nicht reserviert. */
export async function updateListing(request: Request, env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  const l = await getListing(env, id);
  if (l.seller_id !== user.id) throw new HttpError(404, 'not_found_error', 'Inserat nicht gefunden.');
  if (l.status !== 'draft' && l.status !== 'active') throw new HttpError(409, 'conflict', 'Das Inserat ist reserviert oder verkauft.');
  const { body } = await readJson<ListingInput>(request, 5000);
  const { price, shipping } = checkPrice(body.priceCents ?? l.price_cents, body.shippingCents ?? l.shipping_cents);
  const description = (body.description ?? l.description).trim().slice(0, 1000);
  if (containsContactInfo(description)) throw new HttpError(400, 'contact_info', CONTACT_BLOCKED_MESSAGE);
  await env.DB.prepare('UPDATE listings SET price_cents = ?, shipping_cents = ?, description = ?, updated_at = ? WHERE id = ?')
    .bind(price, shipping, description, Date.now(), id)
    .run();
  return json(200, { listing: listingOut(await getListing(env, id)) });
}

/** DELETE /v1/market/listings/:id – zurückziehen, solange niemand gekauft hat. */
export async function removeListing(env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  const l = await getListing(env, id);
  if (l.seller_id !== user.id) throw new HttpError(404, 'not_found_error', 'Inserat nicht gefunden.');
  if (l.status === 'reserved' || l.status === 'sold') throw new HttpError(409, 'conflict', 'Das Teil ist schon gekauft.');
  await setListingStatus(env, id, 'removed');
  return json(200, { ok: true });
}

/**
 * GET /v1/market/listings?category=&gender= – Feed. Der Server filtert nur grob (aktiv, nicht eigene,
 * keine gesperrten Verkäufer); die App sortiert mit Schrank und Stilprofil auf dem Gerät.
 */
export async function listListings(request: Request, env: Env, user: User): Promise<Response> {
  await gate(env, user);
  const url = new URL(request.url);
  const category = url.searchParams.get('category');
  const rows = await env.DB.prepare(
    `SELECT l.* FROM listings l
     WHERE l.status = 'active' AND l.seller_id != ?1
       AND (?2 IS NULL OR json_extract(l.traits, '$.category') = ?2)
       AND NOT EXISTS (SELECT 1 FROM sanctions s WHERE s.user_id = l.seller_id AND s.kind = 'ban')
     ORDER BY l.created_at DESC LIMIT 200`,
  )
    .bind(user.id, category)
    .all<ListingRow>();
  return json(200, { listings: rows.results.map(listingOut) });
}

/** GET /v1/market/listings/:id – mit Verkäuferprofil (Fakten statt nur Sterne). */
export async function getListingDetail(env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  const l = await getListing(env, id);
  if (l.status === 'draft' && l.seller_id !== user.id) throw new HttpError(404, 'not_found_error', 'Inserat nicht gefunden.');
  return json(200, { listing: listingOut(l), seller: await sellerProfile(env, l.seller_id) });
}

async function sellerProfile(env: Env, sellerId: string) {
  const s = await sellerRow(env, sellerId);
  const u = await env.DB.prepare('SELECT created_at FROM users WHERE id = ?').bind(sellerId).first<{ created_at: number }>();
  const r = await env.DB.prepare('SELECT COUNT(*) AS n, AVG(stars) AS avg FROM ratings WHERE ratee_id = ?').bind(sellerId).first<{ n: number; avg: number | null }>();
  const sales = s?.completed_sales ?? 0;
  return {
    memberSince: u?.created_at ?? null,
    verified: !!s?.payouts_enabled,
    completedSales: sales,
    claimRate: sales ? (s?.lost_claims ?? 0) / sales : 0,
    ratings: r?.n ?? 0,
    avgStars: r?.avg ?? null,
  };
}

/** GET /v1/market/me – eigene Inserate und Bestellungen (als Käuferin und Verkäufer). */
export async function myMarket(env: Env, user: User): Promise<Response> {
  await gate(env, user);
  const listings = await env.DB.prepare("SELECT * FROM listings WHERE seller_id = ? AND status != 'removed' ORDER BY created_at DESC LIMIT 200")
    .bind(user.id)
    .all<ListingRow>();
  const orders = await env.DB.prepare('SELECT * FROM orders WHERE (buyer_id = ?1 OR seller_id = ?1) ORDER BY created_at DESC LIMIT 200')
    .bind(user.id)
    .all<OrderRow>();
  return json(200, { listings: listings.results.map(listingOut), orders: orders.results.map((o) => orderOut(o, user.id)) });
}

// ── Verkäuferkonto ──────────────────────────────────────────────────────────────

/** POST /v1/market/seller/onboard – Stripe-Seite für Ausweisprüfung und IBAN. */
export async function sellerOnboard(env: Env, user: User): Promise<Response> {
  await gate(env, user);
  await requireTrader(env, user);
  let s = await sellerRow(env, user.id);
  if (!s?.stripe_account) {
    const acct = await createSellerAccount(env, user.id);
    await env.DB.prepare(
      `INSERT INTO market_sellers (user_id, stripe_account, created_at) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET stripe_account = excluded.stripe_account`,
    )
      .bind(user.id, acct.id, Date.now())
      .run();
    s = await sellerRow(env, user.id);
  }
  const link = await accountLink(env, s!.stripe_account!, returnUrl(env, '/verkaeufer'));
  return json(200, { url: link.url });
}

/** POST /v1/market/seller/refresh – Status beim Zahlungsdienst abfragen (nach Rückkehr von Stripe). */
export async function sellerRefresh(env: Env, user: User): Promise<Response> {
  await gate(env, user);
  const s = await sellerRow(env, user.id);
  if (!s?.stripe_account) return json(200, { payoutsEnabled: false });
  const acct = await getAccount(env, s.stripe_account);
  await env.DB.prepare('UPDATE market_sellers SET payouts_enabled = ? WHERE user_id = ?').bind(acct.payouts_enabled ? 1 : 0, user.id).run();
  return json(200, { payoutsEnabled: !!acct.payouts_enabled });
}

// ── Kauf ────────────────────────────────────────────────────────────────────────

/** POST /v1/market/listings/:id/buy – Inserat reservieren und Stripe-Bezahlseite öffnen. */
export async function buyListing(env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  await requireTrader(env, user);
  if (!stripeConfigured(env)) throw new HttpError(503, 'payments_not_configured', 'Zahlungen sind noch nicht eingerichtet.');
  const l = await getListing(env, id);
  if (l.seller_id === user.id) throw new HttpError(400, 'invalid_request_error', 'Eigene Teile kann man nicht kaufen.');
  const reserved = await env.DB.prepare("UPDATE listings SET status = 'reserved', updated_at = ? WHERE id = ? AND status = 'active'").bind(Date.now(), id).run();
  if (!(reserved.meta.changes ?? 0)) throw new HttpError(409, 'conflict', 'Das Teil ist leider schon weg.');
  const orderId = randomToken('o_', 9);
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO orders (id, listing_id, buyer_id, seller_id, created_at, status, status_at, price_cents, shipping_cents)
     VALUES (?, ?, ?, ?, ?, 'pending_payment', ?, ?, ?)`,
  )
    .bind(orderId, id, user.id, l.seller_id, now, now, l.price_cents, l.shipping_cents)
    .run();
  try {
    const session = await createCheckout(env, {
      orderId,
      title: l.title,
      priceCents: l.price_cents,
      shippingCents: l.shipping_cents,
      returnUrl: returnUrl(env, '/bezahlt'),
      // Stripe erlaubt 30 Minuten bis 24 Stunden; unsere Reservierung läuft nach 1 Stunde ab.
      expiresAt: now + 59 * 60 * 1000,
    });
    await env.DB.prepare('UPDATE orders SET checkout_id = ? WHERE id = ?').bind(session.id, orderId).run();
    await logEvent(env, orderId, user.id, 'checkout_created');
    return json(201, { orderId, checkoutUrl: session.url });
  } catch (e) {
    await env.DB.prepare("UPDATE orders SET status = 'cancelled', status_at = ? WHERE id = ?").bind(Date.now(), orderId).run();
    await setListingStatus(env, id, 'active');
    throw e;
  }
}

/** POST /v1/webhooks/stripe – Zahlung eingegangen, abgelaufen, Rückbuchung, Verkäuferkonto geprüft. */
export async function stripeWebhook(request: Request, env: Env): Promise<Response> {
  const raw = await request.text();
  if (!env.STRIPE_WEBHOOK_SECRET || !(await verifyWebhook(env.STRIPE_WEBHOOK_SECRET, request.headers.get('stripe-signature') ?? '', raw))) {
    throw new HttpError(401, 'authentication_error', 'Ungültige Signatur.');
  }
  const event = JSON.parse(raw) as { type: string; data: { object: Record<string, unknown> } };
  const obj = event.data.object;
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.expired') {
    const o = await env.DB.prepare('SELECT * FROM orders WHERE checkout_id = ?').bind(String(obj.id)).first<OrderRow>();
    if (!o || o.status !== 'pending_payment') return json(200, { ok: true });
    if (event.type === 'checkout.session.completed' && obj.payment_status === 'paid') {
      await move(env, o, 'paid', 'stripe', 'paid', { payment_intent: String(obj.payment_intent ?? '') });
    } else if (event.type === 'checkout.session.expired') {
      await move(env, o, 'cancelled', 'stripe', 'checkout_expired');
      await setListingStatus(env, o.listing_id, 'active');
    }
  } else if (event.type === 'account.updated') {
    await env.DB.prepare('UPDATE market_sellers SET payouts_enabled = ? WHERE stripe_account = ?').bind(obj.payouts_enabled ? 1 : 0, String(obj.id)).run();
  } else if (event.type === 'charge.dispute.created') {
    // Rückbuchung bei der Bank: Auszahlung anhalten, Support prüft.
    const o = await env.DB.prepare('SELECT * FROM orders WHERE payment_intent = ?').bind(String(obj.payment_intent ?? '')).first<OrderRow>();
    if (o && !FINAL_STATUSES.includes(o.status)) await move(env, o, 'frozen', 'stripe', 'bank_dispute');
  }
  return json(200, { ok: true });
}

// ── Aktionen der Beteiligten ────────────────────────────────────────────────────

interface ActionBody {
  tracking?: string;
  reason?: string;
  text?: string;
  percent?: number;
  note?: string;
}

/** POST /v1/market/orders/:id/:action */
export async function orderAction(request: Request, env: Env, user: User, id: string, action: string): Promise<Response> {
  await gate(env, user);
  const o = await getOrder(env, id);
  const role = roleOf(o, user);
  if (!(action in ACTION_HANDLERS)) throw new HttpError(404, 'not_found_error', 'Unbekannte Aktion.');
  const a = action as OrderAction;
  if (!canDo(a, role, o.status)) throw new HttpError(409, 'conflict', 'Das geht in diesem Schritt nicht (mehr).');
  const { body } = request.headers.get('content-length') === '0' ? { body: {} as ActionBody } : await readJson<ActionBody>(request, 5000).catch(() => ({ body: {} as ActionBody }));
  const ok = await ACTION_HANDLERS[a](env, o, user, body);
  if (!ok) throw new HttpError(409, 'conflict', 'Die Bestellung hat sich gerade geändert. Bitte neu laden.');
  return json(200, { order: orderOut(await getOrder(env, id), user.id) });
}

type Handler = (env: Env, o: OrderRow, user: User, body: ActionBody) => Promise<boolean>;

const tracking = (t: unknown) => {
  const s = typeof t === 'string' ? t.trim().slice(0, 60) : '';
  if (s.length < 6) throw new HttpError(400, 'invalid_request_error', 'Bitte die Sendungsnummer angeben.');
  return s;
};

const ACTION_HANDLERS: Record<OrderAction, Handler> = {
  ship: (env, o, u, b) => move(env, o, 'shipped', u.id, 'shipped', { tracking: tracking(b.tracking) }),
  received: (env, o, u) => move(env, o, 'delivered', u.id, 'received'),
  accept: (env, o, u) => move(env, o, 'released', u.id, 'accepted'),
  claim: async (env, o, u, b) => {
    const reason = b.reason as ClaimReason;
    if (!CLAIM_REASONS.includes(reason)) throw new HttpError(400, 'invalid_request_error', 'Bitte einen Grund wählen.');
    const text = (b.text ?? '').trim().slice(0, 500);
    if (text.length < 5) throw new HttpError(400, 'invalid_request_error', 'Bitte kurz beschreiben, was nicht stimmt.');
    if (claimNeedsPhotos(reason)) {
      const photos = await env.BACKUP.list({ prefix: `market/claims/${o.id}/` });
      if (photos.objects.length < MARKET.minClaimPhotos) {
        throw new HttpError(400, 'photos_missing', `Bitte mindestens ${MARKET.minClaimPhotos} Fotos aufnehmen. Ohne Fotos können wir die Reklamation nicht prüfen.`);
      }
    }
    if (!(await move(env, o, 'claimed', u.id, 'claimed'))) return false;
    const count = (await env.BACKUP.list({ prefix: `market/claims/${o.id}/` })).objects.length;
    await env.DB.prepare('INSERT OR REPLACE INTO claims (order_id, created_at, reason, text, photo_count) VALUES (?, ?, ?, ?, ?)').bind(o.id, Date.now(), reason, text, count).run();
    return true;
  },
  claim_accept: async (env, o, u) => {
    if (!(await move(env, o, 'claim_valid', u.id, 'claim_accepted'))) return false;
    await env.DB.prepare("UPDATE claims SET decision = 'valid', decided_at = ?, decided_by = 'seller' WHERE order_id = ?").bind(Date.now(), o.id).run();
    return true;
  },
  claim_dispute: async (env, o, u, b) => {
    if (!(await move(env, o, 'disputed', u.id, 'claim_disputed'))) return false;
    await env.DB.prepare('UPDATE claims SET seller_note = ? WHERE order_id = ?').bind((b.note ?? '').slice(0, 500), o.id).run();
    return true;
  },
  offer_discount: (env, o, u, b) => {
    if (typeof b.percent !== 'number' || !isValidDiscount(b.percent)) throw new HttpError(400, 'invalid_request_error', 'Nachlass zwischen 5 und 90 Prozent.');
    return move(env, o, 'offer_discount', u.id, 'offer_discount', { discount_percent: b.percent });
  },
  offer_return: (env, o, u) => move(env, o, 'return_requested', u.id, 'offer_return'),
  discount_accept: async (env, o, u) => {
    if (!(await move(env, o, 'released', u.id, 'discount_accepted'))) return false;
    await refundOrder(env, o, discountRefundCents(o.price_cents, o.discount_percent), 'discount');
    return true;
  },
  discount_decline: (env, o, u) => move(env, o, 'return_requested', u.id, 'discount_declined', { discount_percent: 0 }),
  return_ship: (env, o, u, b) => move(env, o, 'return_shipped', u.id, 'return_shipped', { return_tracking: tracking(b.tracking) }),
  return_received: async (env, o, u) => {
    if (!(await refundFully(env, o, u.id, 'return_received', 'refunded'))) return false;
    await bumpSeller(env, o.seller_id, 'lost_claims');
    await setListingStatus(env, o.listing_id, 'removed');
    return true;
  },
};

/** PUT /v1/market/orders/:id/claim-photos/:n – Reklamationsfoto (vor dem Absenden der Reklamation). */
export async function putClaimPhoto(request: Request, env: Env, user: User, id: string, n: number): Promise<Response> {
  await gate(env, user);
  const o = await getOrder(env, id);
  if (roleOf(o, user) !== 'buyer' || !canDo('claim', 'buyer', o.status)) throw new HttpError(409, 'conflict', 'Reklamation ist hier nicht möglich.');
  if (n < 1 || n > MARKET.maxClaimPhotos) throw new HttpError(400, 'invalid_request_error', `Höchstens ${MARKET.maxClaimPhotos} Fotos.`);
  const data = await readPhoto(request);
  await env.BACKUP.put(`market/claims/${id}/${n}`, data.bytes, { httpMetadata: { contentType: data.type }, customMetadata: { at: String(Date.now()) } });
  return json(200, { ok: true });
}

/** GET /v1/market/orders/:id – mit Reklamation und Verlauf. */
export async function orderDetail(env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  const o = await getOrder(env, id);
  roleOf(o, user);
  const claim = await env.DB.prepare('SELECT reason, text, photo_count, seller_note, decision FROM claims WHERE order_id = ?').bind(id).first();
  const listing = await getListing(env, o.listing_id);
  return json(200, { order: orderOut(o, user.id), listing: listingOut(listing), claim });
}

// ── Nachrichten ─────────────────────────────────────────────────────────────────

/** GET/POST /v1/market/orders/:id/messages – Chat je Bestellung, ohne Kontaktdaten. */
export async function orderMessages(request: Request, env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  const o = await getOrder(env, id);
  roleOf(o, user);
  if (request.method === 'POST') {
    const { body } = await readJson<{ text?: string }>(request, 3000);
    const text = (body.text ?? '').trim().slice(0, 1000);
    if (!text) throw new HttpError(400, 'invalid_request_error', 'Nachricht fehlt.');
    if (containsContactInfo(text)) throw new HttpError(400, 'contact_info', CONTACT_BLOCKED_MESSAGE);
    await env.DB.prepare('INSERT INTO order_messages (order_id, at, sender_id, text) VALUES (?, ?, ?, ?)').bind(id, Date.now(), user.id, text).run();
  }
  const rows = await env.DB.prepare('SELECT at, sender_id, text FROM order_messages WHERE order_id = ? ORDER BY at LIMIT 500')
    .bind(id)
    .all<{ at: number; sender_id: string; text: string }>();
  return json(200, { messages: rows.results.map((m) => ({ at: m.at, mine: m.sender_id === user.id, text: m.text })) });
}

/** POST /v1/market/orders/:id/rating {stars, text} – nach Abschluss, je Seite einmal. */
export async function rateOrder(request: Request, env: Env, user: User, id: string): Promise<Response> {
  await gate(env, user);
  const o = await getOrder(env, id);
  const role = roleOf(o, user);
  if (!['released', 'paid_out'].includes(o.status)) throw new HttpError(409, 'conflict', 'Bewerten geht nach Abschluss.');
  const { body } = await readJson<{ stars?: number; text?: string }>(request, 2000);
  if (typeof body.stars !== 'number' || body.stars < 1 || body.stars > 5) throw new HttpError(400, 'invalid_request_error', '1 bis 5 Sterne.');
  await env.DB.prepare('INSERT OR REPLACE INTO ratings (order_id, rater_id, ratee_id, stars, text, at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, role === 'buyer' ? o.seller_id : o.buyer_id, Math.round(body.stars), (body.text ?? '').slice(0, 300), Date.now())
    .run();
  return json(200, { ok: true });
}

// ── Support (Admin) ─────────────────────────────────────────────────────────────

function requireAdmin(request: Request, env: Env): void {
  const given = request.headers.get('authorization') ?? '';
  if (!env.ADMIN_TOKEN || !safeEqual(given, `Bearer ${env.ADMIN_TOKEN}`)) throw new HttpError(401, 'authentication_error', 'Nicht erlaubt.');
}

/** GET /v1/admin/market/claims – offene Widersprüche und eingefrorene Bestellungen. */
export async function adminClaims(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const rows = await env.DB.prepare(
    `SELECT o.id, o.status, o.status_at, o.price_cents, o.buyer_id, o.seller_id, c.reason, c.text, c.photo_count, c.seller_note
     FROM orders o LEFT JOIN claims c ON c.order_id = o.id WHERE o.status IN ('disputed', 'frozen') ORDER BY o.status_at LIMIT 200`,
  ).all();
  return json(200, { cases: rows.results });
}

/** POST /v1/admin/market/claims/:orderId {valid: boolean} – Widerspruch entscheiden. */
export async function adminDecideClaim(request: Request, env: Env, orderId: string): Promise<Response> {
  requireAdmin(request, env);
  const { body } = await readJson<{ valid?: boolean }>(request, 1000);
  const o = await getOrder(env, orderId);
  if (o.status !== 'disputed') throw new HttpError(409, 'conflict', 'Keine offene Prüfung.');
  const valid = body.valid === true;
  if (!(await move(env, o, valid ? 'claim_valid' : 'released', 'support', valid ? 'claim_valid' : 'claim_rejected'))) {
    throw new HttpError(409, 'conflict', 'Bestellung hat sich geändert.');
  }
  await env.DB.prepare("UPDATE claims SET decision = ?, decided_at = ?, decided_by = 'support' WHERE order_id = ?").bind(valid ? 'valid' : 'rejected', Date.now(), orderId).run();
  if (!valid) await bumpSeller(env, o.buyer_id, 'failed_claims');
  return json(200, { ok: true });
}

/**
 * POST /v1/admin/market/ban {userId, reason} – Sofortsperre bei Betrug: Inserate weg, Merkmale (Gerät,
 * Zahlungskonto) gesperrt, offene Verkäufe an Käufer erstattet, Auszahlungen gestoppt.
 */
export async function adminBan(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const { body } = await readJson<{ userId?: string; reason?: string }>(request, 2000);
  const reason = (body.reason ?? '').trim();
  if (!body.userId || reason.length < 5) throw new HttpError(400, 'invalid_request_error', 'userId und Begründung nötig.');
  const userId = body.userId;
  const now = Date.now();
  const u = await env.DB.prepare('SELECT device_hash FROM users WHERE id = ?').bind(userId).first<{ device_hash: string | null }>();
  if (!u) throw new HttpError(404, 'not_found_error', 'Konto unbekannt.');
  const s = await sellerRow(env, userId);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO sanctions (user_id, at, kind, reason) VALUES (?, ?, 'ban', ?)").bind(userId, now, reason.slice(0, 500)),
    env.DB.prepare("UPDATE listings SET status = 'removed', updated_at = ? WHERE seller_id = ? AND status IN ('draft', 'active')").bind(now, userId),
    ...(u.device_hash ? [env.DB.prepare('INSERT OR IGNORE INTO market_bans (key, user_id, at) VALUES (?, ?, ?)').bind(u.device_hash, userId, now)] : []),
    ...(s?.stripe_account ? [env.DB.prepare('INSERT OR IGNORE INTO market_bans (key, user_id, at) VALUES (?, ?, ?)').bind(s.stripe_account, userId, now)] : []),
  ]);
  const open = await env.DB.prepare(
    `SELECT * FROM orders WHERE seller_id = ? AND status NOT IN (${FINAL_STATUSES.map(() => '?').join(', ')})`,
  )
    .bind(userId, ...FINAL_STATUSES)
    .all<OrderRow>();
  let refunded = 0;
  for (const o of open.results) {
    if (o.status === 'pending_payment') {
      await move(env, o, 'cancelled', 'support', 'seller_banned');
    } else if (await refundFully(env, o, 'support', 'seller_banned', 'refunded')) {
      refunded++;
    }
  }
  return json(200, { ok: true, refunded });
}

/** GET /v1/admin/market/orders/:id/report – Angaben für eine Strafanzeige (ohne Daten des Verkäufers, die gibt es nur für Behörden). */
export async function adminReport(request: Request, env: Env, orderId: string): Promise<Response> {
  requireAdmin(request, env);
  const o = await getOrder(env, orderId);
  const l = await getListing(env, o.listing_id);
  const events = await env.DB.prepare('SELECT at, actor, event FROM order_events WHERE order_id = ? ORDER BY at').bind(orderId).all();
  const messages = await env.DB.prepare('SELECT at, sender_id = ? AS from_buyer, text FROM order_messages WHERE order_id = ? ORDER BY at').bind(o.buyer_id, orderId).all();
  const claim = await env.DB.prepare('SELECT reason, text, photo_count, created_at FROM claims WHERE order_id = ?').bind(orderId).first();
  return json(200, {
    orderId,
    orderedAt: o.created_at,
    amountCents: o.price_cents + o.shipping_cents,
    tracking: o.tracking,
    listing: { title: l.title, description: l.description, photos: l.photo_count },
    claim,
    events: events.results,
    messages: messages.results,
    note: 'Name und Anschrift des Verkäufers geben wir nur auf Anfrage der Ermittlungsbehörde heraus.',
  });
}

/** POST /v1/admin/market/run {now?} – Zeitjob von Hand (Tests, Support). */
export async function adminRunJobs(request: Request, env: Env): Promise<Response> {
  requireAdmin(request, env);
  const { body } = await readJson<{ now?: number }>(request, 1000).catch(() => ({ body: {} as { now?: number } }));
  return json(200, { changed: await runMarketJobs(env, typeof body.now === 'number' ? body.now : Date.now()) });
}

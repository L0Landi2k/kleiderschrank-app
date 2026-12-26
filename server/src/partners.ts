import { arrangeOffers, clickUrl, PRODUCT_MAX_AGE_MS, sanitizePartner, sanitizeProduct, type PartnerOffer, type PartnerProduct } from '../../src/domain/partners';
import { isGapId } from '../../src/domain/wardrobeGaps';

import type { User } from './auth';
import { CORS, HttpError, json, readJson, requireAdmin, sha256, type Env } from './http';
import { rolloutEnabled } from './rollout';

/**
 * Shop-Partner (Affiliate) für „Was dir fehlt“. Regeln und Feed-Zuordnung: src/domain/partners.ts.
 *
 * - Aus, bis PARTNERS_ENABLED = "1", das Konto in PARTNERS_TESTERS steht oder die automatische Freischaltung greift
 *   (rollout.ts: genug aktive Konten und mindestens ein Partner mit aktuellen Produkten).
 * - Produkte kommen fertig gefiltert vom Import (tools/partners, Workflow „Partner-Feeds“) über PUT /v1/admin/partners/<id>.
 * - Bilder laufen über diesen Server: Kein Shop erfährt IP-Adresse oder Gerät, bevor die Nutzerin selbst auf ein Angebot tippt.
 * - Klicks werden nur als Tagessumme je Partner und Basic gezählt, ohne Konto.
 */

const MAX_PRODUCTS = 400;
const IMAGE_MAX_BYTES = 6_000_000;

export async function partnersEnabledFor(env: Env, userId: string): Promise<boolean> {
  if (env.PARTNERS_ENABLED === '1') return true;
  if ((env.PARTNERS_TESTERS ?? '').split(',').some((s) => s.trim() === userId)) return true;
  return rolloutEnabled(env, 'partners');
}

/** Gibt es mindestens einen aktiven Partner mit aktuellen Produkten? (Voraussetzung der Freischaltung.) */
export async function partnersReady(env: Env, now = Date.now()): Promise<boolean> {
  const row = await env.DB.prepare('SELECT 1 AS x FROM partner_products p JOIN partners a ON a.id = p.partner_id WHERE a.active = 1 AND p.updated_at > ? LIMIT 1')
    .bind(now - PRODUCT_MAX_AGE_MS)
    .first();
  return !!row;
}

interface Row {
  id: string;
  partner_id: string;
  partner: string;
  gap_id: string;
  title: string;
  brand: string | null;
  price_cents: number;
  old_price_cents: number | null;
  currency: string;
  try_on: number;
}

/** GET /v1/partners/offers?gaps=trench,jeans&country=DE&gender=women */
export async function listOffers(request: Request, env: Env, user: User): Promise<Response> {
  if (!(await partnersEnabledFor(env, user.id))) return json(200, { enabled: false, offers: {} });
  const q = new URL(request.url).searchParams;
  const gaps = [...new Set((q.get('gaps') ?? '').split(','))].filter(isGapId).slice(0, 10);
  const country = (q.get('country') ?? '').toUpperCase();
  const gender = q.get('gender');
  const offers: Record<string, PartnerOffer[]> = {};
  if (!gaps.length || !/^[A-Z]{2}$/.test(country)) return json(200, { enabled: true, offers });
  const now = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.partner_id, a.name AS partner, p.gap_id, p.title, p.brand, p.price_cents, p.old_price_cents, p.currency, a.try_on
     FROM partner_products p JOIN partners a ON a.id = p.partner_id
     WHERE a.active = 1 AND instr(a.countries, ?) > 0 AND p.updated_at > ? AND p.gap_id IN (${gaps.map(() => '?').join(',')})
       AND (? IS NULL OR p.gender IS NULL OR p.gender = ?)`,
  )
    .bind(`,${country},`, now - PRODUCT_MAX_AGE_MS, ...gaps, ...(gender === 'women' || gender === 'men' ? [gender, gender] : [null, null]))
    .all<Row>();
  const day = Math.floor(now / 86_400_000);
  for (const gap of gaps) {
    const list = results.filter((r) => r.gap_id === gap).map(
      (r): PartnerOffer => ({
        id: r.id,
        partnerId: r.partner_id,
        partner: r.partner,
        title: r.title,
        ...(r.brand ? { brand: r.brand } : {}),
        priceCents: r.price_cents,
        ...(r.old_price_cents ? { oldPriceCents: r.old_price_cents } : {}),
        currency: r.currency,
        image: `/v1/partners/image/${r.id}`,
        tryOn: r.try_on === 1,
      }),
    );
    if (list.length) offers[gap] = arrangeOffers(list, day);
  }
  return json(200, { enabled: true, offers });
}

/** POST /v1/partners/click {id} → Ziel-Link; zählt nur die Tagessumme. */
export async function clickOffer(request: Request, env: Env, user: User): Promise<Response> {
  if (!(await partnersEnabledFor(env, user.id))) throw new HttpError(404, 'not_found_error', 'Nicht gefunden.');
  const { body } = await readJson<{ id?: unknown }>(request, 1000);
  const row = await env.DB.prepare(
    'SELECT p.partner_id, p.gap_id, p.link_url, a.click_param FROM partner_products p JOIN partners a ON a.id = p.partner_id WHERE p.id = ? AND a.active = 1',
  )
    .bind(typeof body.id === 'string' ? body.id : '')
    .first<{ partner_id: string; gap_id: string; link_url: string; click_param: string | null }>();
  if (!row) throw new HttpError(404, 'not_found_error', 'Dieses Angebot gibt es nicht mehr.');
  await env.DB.prepare('INSERT INTO partner_clicks (day, partner_id, gap_id, clicks) VALUES (?, ?, ?, 1) ON CONFLICT (day, partner_id, gap_id) DO UPDATE SET clicks = clicks + 1')
    .bind(new Date().toISOString().slice(0, 10), row.partner_id, row.gap_id)
    .run();
  return json(200, { url: clickUrl(row.link_url, row.click_param, row.gap_id) });
}

/** GET /v1/partners/image/<id> – Produktbild durchreichen (ohne Anmeldung, damit Bild-Komponenten es laden können). */
export async function offerImage(env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare('SELECT p.image_url FROM partner_products p JOIN partners a ON a.id = p.partner_id WHERE p.id = ? AND a.active = 1')
    .bind(id)
    .first<{ image_url: string }>();
  if (!row) throw new HttpError(404, 'not_found_error', 'Nicht gefunden.');
  // `cacheEverything` hält das Bild am Cloudflare-Rand vor, der Shop sieht nur unseren Server.
  const res = await fetch(row.image_url, { headers: { accept: 'image/avif,image/webp,image/*' }, cf: { cacheEverything: true, cacheTtl: 86_400 } }).catch(() => null);
  const type = res?.headers.get('content-type')?.split(';')[0].trim() ?? '';
  // SVG kann Skripte enthalten und ist nie ein Produktfoto.
  const ok = res?.ok && /^image\/(jpeg|png|webp|avif|gif)$/.test(type) && Number(res.headers.get('content-length') ?? 0) <= IMAGE_MAX_BYTES;
  if (!ok || !res.body) throw new HttpError(502, 'api_error', 'Bild nicht verfügbar.');
  return new Response(res.body, { headers: { ...CORS, 'content-type': type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
}

// ── Verwaltung (Import) ───────────────────────────────────────────────────────

/** PUT /v1/admin/partners/<id> {partner, products}: ersetzt Partner und Produkte vollständig. */
async function putPartner(request: Request, env: Env, id: string): Promise<Response> {
  const { body } = await readJson<{ partner?: unknown; products?: unknown }>(request, 2_000_000);
  const partner = sanitizePartner(body.partner, id);
  if (!partner) throw new HttpError(400, 'invalid_request_error', 'Partner braucht Kennung, Name und Länder.');
  const raw = Array.isArray(body.products) ? body.products.slice(0, MAX_PRODUCTS) : [];
  const products = raw.map(sanitizeProduct).filter((p): p is PartnerProduct => !!p);
  // Ein leerer Feed ist fast immer ein Fehler beim Shop: alten Stand behalten (läuft nach PRODUCT_MAX_AGE_MS von selbst ab).
  if (!products.length && partner.active) throw new HttpError(400, 'invalid_request_error', 'Keine brauchbaren Produkte, alter Stand bleibt.');
  const now = Date.now();
  const rows = await Promise.all(products.map(async (p) => ({ ...p, id: `pp_${(await sha256(`${id}|${p.sku}`)).slice(0, 24)}` })));
  const insert = env.DB.prepare(
    'INSERT OR REPLACE INTO partner_products (id, partner_id, gap_id, title, brand, price_cents, old_price_cents, currency, image_url, link_url, gender, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  await env.DB.batch([
    env.DB.prepare(
      'INSERT OR REPLACE INTO partners (id, name, network, countries, click_param, try_on, active, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(id, partner.name, partner.network ?? null, `,${partner.countries.join(',')},`, partner.clickParam ?? null, partner.tryOn ? 1 : 0, partner.active ? 1 : 0, now),
    env.DB.prepare('DELETE FROM partner_products WHERE partner_id = ?').bind(id),
    ...rows.map((p) =>
      insert.bind(p.id, id, p.gapId, p.title, p.brand ?? null, p.priceCents, p.oldPriceCents ?? null, p.currency, p.imageUrl, p.linkUrl, p.gender ?? null, now),
    ),
  ]);
  return json(200, { saved: rows.length, rejected: raw.length - products.length });
}

async function deletePartner(env: Env, id: string): Promise<Response> {
  await env.DB.batch([env.DB.prepare('DELETE FROM partner_products WHERE partner_id = ?').bind(id), env.DB.prepare('DELETE FROM partners WHERE id = ?').bind(id)]);
  return json(200, { deleted: true });
}

/** GET /v1/admin/partners – Partner, Produktzahl je Basic und Klicks der letzten 30 Tage. */
async function partnerReport(env: Env): Promise<Response> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [partners, products, clicks] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare('SELECT id, name, network, countries, try_on AS tryOn, active, updated_at AS updatedAt FROM partners ORDER BY id'),
    env.DB.prepare('SELECT partner_id AS partnerId, gap_id AS gapId, COUNT(*) AS products FROM partner_products GROUP BY partner_id, gap_id'),
    env.DB.prepare('SELECT partner_id AS partnerId, gap_id AS gapId, SUM(clicks) AS clicks FROM partner_clicks WHERE day >= ? GROUP BY partner_id, gap_id').bind(since),
  ]);
  return json(200, { partners: partners.results, products: products.results, clicks30: clicks.results });
}

export async function adminPartners(request: Request, env: Env, id: string | null): Promise<Response> {
  requireAdmin(request, env);
  if (!id && request.method === 'GET') return partnerReport(env);
  if (id && request.method === 'PUT') return putPartner(request, env, id);
  if (id && request.method === 'DELETE') return deletePartner(env, id);
  throw new HttpError(404, 'not_found_error', 'Nicht gefunden.');
}

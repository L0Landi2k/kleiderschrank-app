import { claudeCostUsd, type ClaudeUsage } from '../../src/domain/costs';
import { PRICE_LOOKUP_MODEL, answerText, parsePriceAnswer, priceLookupInput, priceLookupKey, priceLookupRequest, type PriceLookupResult } from '../../src/domain/newPrice';
import { PLANS, periodKey, priceLookupsPerMonth } from '../../src/domain/plans';
import { CATEGORIES, GARMENT_GENDERS, type Category, type GarmentGender } from '../../src/domain/types';

import type { User } from './auth';
import { HttpError, json, readJson, type Env } from './http';
import { decrement, increment } from './quota';

/**
 * POST /v1/prices/lookup – Neupreis für Marke + Art. Jede Kombination wird für alle Konten nur
 * einmal im Netz gesucht (Tabelle price_cache); „nichts gefunden“ wird ebenfalls gemerkt.
 * Nach 180 Tagen wird neu gesucht (Preise ändern sich).
 */

const MAX_AGE_MS = 180 * 24 * 3600_000;

interface CacheRow {
  price: number | null;
  low: number | null;
  high: number | null;
  source: string | null;
  found_at: number;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function fromRow(row: CacheRow): PriceLookupResult {
  return {
    ...(row.price != null ? { price: row.price } : {}),
    ...(row.low != null ? { low: row.low } : {}),
    ...(row.high != null ? { high: row.high } : {}),
    ...(row.source ? { source: row.source } : {}),
  };
}

export async function lookupPrice(request: Request, env: Env, user: User, ctx: ExecutionContext): Promise<Response> {
  const { body } = await readJson<Record<string, unknown>>(request, 10_000);
  const category = body.category as Category;
  if (!CATEGORIES.includes(category)) throw new HttpError(400, 'invalid_request_error', 'Kategorie fehlt.');
  const gender = GARMENT_GENDERS.includes(body.gender as GarmentGender) ? (body.gender as GarmentGender) : undefined;
  const input = priceLookupInput({
    brand: str(body.brand, 60),
    category,
    subcategory: str(body.subcategory, 60),
    gender,
    name: str(body.name, 80),
    material: str(body.material, 40) || undefined,
  });
  if (!input) throw new HttpError(400, 'invalid_request_error', 'Marke fehlt.');
  const key = priceLookupKey(input);

  const cached = await env.DB.prepare('SELECT price, low, high, source, found_at FROM price_cache WHERE key = ?').bind(key).first<CacheRow>();
  if (cached && Date.now() - cached.found_at < MAX_AGE_MS) return json(200, { ...fromRow(cached), cached: true });

  const period = periodKey();
  if (!(await increment(env, user.id, 'priceLookups', period, priceLookupsPerMonth(PLANS[user.plan])))) {
    throw new HttpError(429, 'rate_limit_error', 'Diesen Monat wurden schon sehr viele Neupreise gesucht.');
  }
  let upstream: Response;
  try {
    upstream = await fetch(`${env.ANTHROPIC_BASE_URL}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(priceLookupRequest(input)),
    });
  } catch {
    await decrement(env, user.id, 'priceLookups', period);
    throw new HttpError(502, 'api_error', 'KI-Dienst nicht erreichbar.');
  }
  if (!upstream.ok) {
    await decrement(env, user.id, 'priceLookups', period);
    console.error('Neupreis-Suche fehlgeschlagen', upstream.status, (await upstream.text()).slice(0, 300));
    throw new HttpError(502, 'api_error', 'Neupreis-Suche gerade nicht möglich.');
  }
  const msg = (await upstream.json()) as { model?: string; content?: { type: string; text?: string }[]; usage?: ClaudeUsage };
  const result = parsePriceAnswer(answerText(msg.content), category);
  ctx.waitUntil(
    (async () => {
      try {
        await env.DB.batch([
          env.DB.prepare('INSERT OR REPLACE INTO price_cache (key, price, low, high, source, found_at) VALUES (?, ?, ?, ?, ?, ?)').bind(
            key,
            result.price ?? null,
            result.low ?? null,
            result.high ?? null,
            result.source ?? null,
            Date.now(),
          ),
          env.DB.prepare('INSERT INTO usage (user_id, at, kind, model, cost_usd, ref) VALUES (?, ?, ?, ?, ?, ?)').bind(
            user.id,
            Date.now(),
            'price-lookup',
            msg.model ?? PRICE_LOOKUP_MODEL,
            claudeCostUsd(msg.model ?? PRICE_LOOKUP_MODEL, msg.usage ?? {}),
            str(body.ref, 64) || null,
          ),
        ]);
      } catch (e) {
        console.error('Neupreis nicht gespeichert', e);
      }
    })(),
  );
  return json(200, { ...result, cached: false });
}

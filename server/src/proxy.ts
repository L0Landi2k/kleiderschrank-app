import { FIT_CHECK_MAX_TOKENS, FIT_CHECK_MODEL } from '../../src/domain/fitCheck';
import { OCCASION_READ_MAX_BODY_BYTES, OCCASION_READ_MAX_TOKENS, OCCASION_READ_MODEL } from '../../src/domain/occasionRead';
import { STYLE_CHAT_MAX_TOKENS, STYLE_CHAT_MODEL } from '../../src/domain/styleChat';
import { TRIP_READ_MAX_TOKENS, TRIP_READ_MODEL } from '../../src/domain/tripShare';
import { TRY_ON_CHECK_MODEL } from '../../src/domain/tryOnCheck';
import { USAGE_KINDS, claudeCostUsd, imageCost, type ClaudeUsage, type GeminiUsage, type UsageKind } from '../../src/domain/costs';

import type { User } from './auth';
import { allowRefund, guardBegin, validateClaude, validateGemini, type Spend } from './guard';
import { CORS, HttpError, readJson, type Env } from './http';
import { reserve } from './quota';

/**
 * KI-Proxy: Die App spricht Claude und Gemini nur über diesen Server an.
 * Die Anbieter-Schlüssel liegen ausschließlich hier. Jeder Aufruf nennt
 * seine Art (Header `x-ks-kind`) und ggf. das Teil (`x-ks-ref`), damit das
 * Kontingent stimmt.
 */

const CLAUDE_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
const MAX_BODY_BYTES = 8 * 1024 * 1024;
/** Stil-Chat: nur Text (Schrank-Kurzfassung + Verlauf), daher deutlich kleiner. */
const STYLE_CHAT_MAX_BODY_BYTES = 200 * 1024;

function kindOf(request: Request): { kind: UsageKind; ref: string | null } {
  const kind = request.headers.get('x-ks-kind') as UsageKind | null;
  if (!kind || !USAGE_KINDS.includes(kind)) throw new HttpError(400, 'invalid_request_error', 'Art des KI-Aufrufs fehlt.');
  return { kind, ref: request.headers.get('x-ks-ref') };
}

/** Arten, die die App über Claude bzw. die Bildmodelle abruft (Neupreis und Bestellmails laufen nur im Server). */
const CLAUDE_KINDS: readonly UsageKind[] = ['garment-analysis', 'studio-check', 'shop-check', 'body-anchors', 'style-chat', 'photo-detect', 'fit-check', 'trip-read', 'occasion-read'];
const GEMINI_KINDS: readonly UsageKind[] = ['shop-photo', 'try-on', 'avatar', 'avatar-back', 'garment-fit', 'garment-extract', 'try-on-check', 'try-on-redo'];

/** Kostenschutz zuerst (Bremse, Deckel), dann das Kontingent; scheitert das Kontingent, Reservierung zurück. */
async function begin(request: Request, env: Env, user: User, kind: UsageKind, ref: string | null, estimate: number, ctx: ExecutionContext): Promise<{ spend: Spend; release: () => Promise<void> }> {
  const spend = await guardBegin(env, user, request, kind, estimate, ctx);
  try {
    return { spend, release: await reserve(env, user, kind, ref) };
  } catch (e) {
    await spend.finish(0);
    throw e;
  }
}

async function logUsage(env: Env, user: User, kind: UsageKind, model: string, costUsd: number, ref: string | null): Promise<void> {
  try {
    await env.DB.prepare('INSERT INTO usage (user_id, at, kind, model, cost_usd, ref) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(user.id, Date.now(), kind, model, costUsd, ref)
      .run();
  } catch {
    // Protokoll darf den Aufruf nie scheitern lassen.
  }
}

/** Fehler des Anbieters weitergeben; Schlüsselprobleme des Servers nicht als Anmeldefehler der App ausgeben. */
function upstreamError(status: number, text: string, contentType: string | null): Response {
  if (status === 401 || status === 403) {
    console.error('Anbieter lehnt den Server-Schlüssel ab', status, text.slice(0, 300));
    throw new HttpError(502, 'api_error', 'Der KI-Dienst ist gerade nicht verfügbar. Bitte später erneut versuchen.');
  }
  // Guthaben/Abrechnung beim Anbieter ist unser Problem, nicht das der Nutzerin: neutrale Meldung statt
  // „Google-Guthaben aufladen“ (das die App sonst für ein 402 vom Anbieter anzeigt).
  if (status === 402) {
    console.error('Anbieter meldet fehlendes Guthaben', status, text.slice(0, 300));
    throw new HttpError(503, 'api_error', 'Der Bilddienst ist gerade nicht verfügbar. Bitte später erneut versuchen.');
  }
  return passThrough(status, text, contentType);
}

function passThrough(status: number, text: string, contentType: string | null, extra: Record<string, string> = {}): Response {
  return new Response(text, { status, headers: { 'content-type': contentType ?? 'application/json', ...CORS, ...extra } });
}

/** POST /v1/anthropic/v1/messages – kompatibel zum Anthropic-SDK (baseURL = …/v1/anthropic). */
export async function proxyClaude(request: Request, env: Env, user: User, ctx: ExecutionContext): Promise<Response> {
  const { kind, ref } = kindOf(request);
  if (!CLAUDE_KINDS.includes(kind)) throw new HttpError(400, 'invalid_request_error', 'Art passt nicht zum Modell.');
  const chat = kind === 'style-chat';
  const { raw, body } = await readJson<{ model?: string; stream?: boolean; max_tokens?: number }>(request, chat ? STYLE_CHAT_MAX_BODY_BYTES : kind === 'occasion-read' ? OCCASION_READ_MAX_BODY_BYTES : MAX_BODY_BYTES);
  if (!body || typeof body !== 'object' || !body.model || !CLAUDE_MODELS.has(body.model)) {
    throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  }
  // Felder, Ausgabelänge, Bild- und Textmenge; liefert die Obergrenze der Kosten.
  const estimate = await validateClaude(env, user, body as Record<string, unknown>);
  // Stil-Chat: festes Modell und begrenzte Antwortlänge (Kosten je Frage sind so kalkuliert).
  if (chat && (body.model !== STYLE_CHAT_MODEL || (body.max_tokens ?? 0) > STYLE_CHAT_MAX_TOKENS)) {
    throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  }
  // Anpassung prüfen: ebenso festes Modell und kurze Antwort (läuft einmal je Teil).
  if (kind === 'fit-check' && (body.model !== FIT_CHECK_MODEL || (body.max_tokens ?? 0) > FIT_CHECK_MAX_TOKENS)) {
    throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  }
  // Buchung lesen: festes kleines Modell, kurze Antwort (ca. 0,3 ct je Screenshot).
  if (kind === 'trip-read' && (body.model !== TRIP_READ_MODEL || (body.max_tokens ?? 0) > TRIP_READ_MAX_TOKENS)) {
    throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  }
  // Eigenen Anlass verstehen: festes kleines Modell, nur ein kurzer Text (ca. 0,3 ct).
  if (kind === 'occasion-read' && (body.model !== OCCASION_READ_MODEL || (body.max_tokens ?? 0) > OCCASION_READ_MAX_TOKENS)) {
    throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  }
  const { spend, release } = await begin(request, env, user, kind, ref, estimate, ctx);
  let upstream: Response;
  try {
    // Beta-Funktionen werden nicht weitergereicht (könnten teurere Abrechnung freischalten).
    upstream = await fetch(`${env.ANTHROPIC_BASE_URL}/v1/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: raw,
    });
  } catch {
    await release();
    await spend.finish(0);
    throw new HttpError(502, 'api_error', 'KI-Dienst nicht erreichbar.');
  }
  const text = await upstream.text();
  if (!upstream.ok) {
    await release();
    await spend.finish(0);
    return upstreamError(upstream.status, text, upstream.headers.get('content-type'));
  }
  // Ohne verwertbaren Verbrauch bleibt die Reservierung (Obergrenze) stehen.
  let cost = estimate;
  try {
    const usage = (JSON.parse(text) as { usage?: ClaudeUsage }).usage;
    if (usage) cost = claudeCostUsd(body.model, usage);
  } catch {
    // Antwort ohne verwertbaren Verbrauch
  }
  ctx.waitUntil(Promise.all([spend.finish(cost), logUsage(env, user, kind, body.model, cost, ref)]));
  return passThrough(200, text, upstream.headers.get('content-type'));
}

let modelCache: { at: number; body: string } | null = null;

/** GET /v1/gemini/v1beta/models – verfügbare Modelle (für die Modellwahl in der App). */
export async function geminiModels(env: Env): Promise<Response> {
  if (modelCache && Date.now() - modelCache.at < 3600_000) return passThrough(200, modelCache.body, 'application/json');
  const res = await fetch(`${env.GEMINI_BASE_URL}/v1beta/models?pageSize=200`, { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } });
  const text = await res.text();
  if (res.ok) modelCache = { at: Date.now(), body: text };
  return passThrough(res.status, text, res.headers.get('content-type'));
}

/** POST /v1/gemini/v1beta/models/<modell>:generateContent – Bildmodelle (Shop-Foto, Anprobe, Modell). */
export async function proxyGemini(request: Request, env: Env, user: User, model: string, ctx: ExecutionContext): Promise<Response> {
  const { kind, ref } = kindOf(request);
  if (!/^gemini-[\w.-]+$/.test(model) || /imagen/i.test(model)) throw new HttpError(400, 'invalid_request_error', 'Modell nicht erlaubt.');
  // Das teure Pro-Modell nur für Shop-Fotos (Nachbesserung bei Mängeln).
  if (/pro/i.test(model) && kind !== 'shop-photo') throw new HttpError(400, 'invalid_request_error', 'Modell nicht erlaubt.');
  if (!GEMINI_KINDS.includes(kind)) throw new HttpError(400, 'invalid_request_error', 'Art passt nicht zum Modell.');
  // Die Anprobe-Prüfung ist der einzige Textaufruf: festes Modell, und dieses Modell für nichts anderes.
  const check = kind === 'try-on-check';
  if (check !== (model === TRY_ON_CHECK_MODEL)) throw new HttpError(400, 'invalid_request_error', 'Modell nicht erlaubt.');
  const { raw, body } = await readJson<{ contents?: { parts?: object[] }[] }>(request, MAX_BODY_BYTES);
  if (!body || typeof body !== 'object') throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  const estimate = await validateGemini(env, user, model, body as Record<string, unknown>, check);
  const { spend, release } = await begin(request, env, user, kind, ref, estimate, ctx);
  let upstream: Response;
  const started = Date.now();
  try {
    upstream = await fetch(`${env.GEMINI_BASE_URL}/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: raw,
    });
  } catch {
    await release();
    await spend.finish(0);
    throw new HttpError(502, 'api_error', 'Bilddienst nicht erreichbar.');
  }
  const text = await upstream.text();
  const upstreamMs = Date.now() - started;
  if (!upstream.ok) {
    await release();
    await spend.finish(0);
    return upstreamError(upstream.status, text, upstream.headers.get('content-type'));
  }
  let cost = estimate;
  try {
    type Part = { inlineData?: unknown; inline_data?: unknown };
    const json = JSON.parse(text) as { candidates?: { content?: { parts?: Part[] } }[]; usageMetadata?: GeminiUsage };
    const images = (json.candidates?.[0]?.content?.parts ?? []).filter((p) => p.inlineData || p.inline_data).length;
    const inputImages = (body.contents?.[0]?.parts ?? []).filter((p) => 'inline_data' in p || 'inlineData' in p).length;
    // Kein Bild (z. B. Inhaltsfilter): Kontingent zurückgeben, die Nutzerin bekam ja nichts – aber nicht beliebig oft
    // (sonst ließen sich endlos Aufrufe ohne Kontingent auslösen, die trotzdem kosten).
    if (!images && !check && (await allowRefund(env, user))) await release();
    cost = imageCost(model, json.usageMetadata, images, inputImages).costUsd;
  } catch {
    // Antwort ohne verwertbaren Verbrauch: Reservierung (Obergrenze) bleibt stehen.
  }
  ctx.waitUntil(Promise.all([spend.finish(cost), logUsage(env, user, kind, model, cost, ref)]));
  // Rechenzeit beim Bilddienst: Die App zieht sie von der Gesamtdauer ab und sieht so, was die Verbindung kostet.
  return passThrough(200, text, upstream.headers.get('content-type'), { 'x-ks-upstream-ms': String(upstreamMs) });
}

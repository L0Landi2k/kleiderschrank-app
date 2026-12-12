import { STYLE_CHAT_MAX_TOKENS, STYLE_CHAT_MODEL } from '../../src/domain/styleChat';
import { USAGE_KINDS, claudeCostUsd, imageCost, type ClaudeUsage, type GeminiUsage, type UsageKind } from '../../src/domain/costs';

import type { User } from './auth';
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

function passThrough(status: number, text: string, contentType: string | null): Response {
  return new Response(text, { status, headers: { 'content-type': contentType ?? 'application/json', ...CORS } });
}

/** POST /v1/anthropic/v1/messages – kompatibel zum Anthropic-SDK (baseURL = …/v1/anthropic). */
export async function proxyClaude(request: Request, env: Env, user: User, ctx: ExecutionContext): Promise<Response> {
  const { kind, ref } = kindOf(request);
  const chat = kind === 'style-chat';
  const { raw, body } = await readJson<{ model?: string; stream?: boolean; max_tokens?: number }>(request, chat ? STYLE_CHAT_MAX_BODY_BYTES : MAX_BODY_BYTES);
  if (!body.model || !CLAUDE_MODELS.has(body.model) || body.stream || (body.max_tokens ?? 0) > 8000) {
    throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  }
  // Stil-Chat: festes Modell und begrenzte Antwortlänge (Kosten je Frage sind so kalkuliert).
  if (chat && (body.model !== STYLE_CHAT_MODEL || (body.max_tokens ?? 0) > STYLE_CHAT_MAX_TOKENS)) {
    throw new HttpError(400, 'invalid_request_error', 'Anfrage nicht erlaubt.');
  }
  const release = await reserve(env, user, kind, ref);
  let upstream: Response;
  try {
    upstream = await fetch(`${env.ANTHROPIC_BASE_URL}/v1/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': request.headers.get('anthropic-version') ?? '2023-06-01',
        ...(request.headers.get('anthropic-beta') ? { 'anthropic-beta': request.headers.get('anthropic-beta')! } : {}),
      },
      body: raw,
    });
  } catch {
    await release();
    throw new HttpError(502, 'api_error', 'KI-Dienst nicht erreichbar.');
  }
  const text = await upstream.text();
  if (!upstream.ok) {
    await release();
    return upstreamError(upstream.status, text, upstream.headers.get('content-type'));
  }
  try {
    const usage = (JSON.parse(text) as { usage?: ClaudeUsage }).usage ?? {};
    ctx.waitUntil(logUsage(env, user, kind, body.model, claudeCostUsd(body.model, usage), ref));
  } catch {
    // Antwort ohne verwertbaren Verbrauch
  }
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
  if (!['shop-photo', 'try-on', 'avatar', 'avatar-back', 'garment-fit', 'garment-extract'].includes(kind)) throw new HttpError(400, 'invalid_request_error', 'Art passt nicht zum Modell.');
  const { raw, body } = await readJson<{ contents?: { parts?: object[] }[] }>(request, MAX_BODY_BYTES);
  const release = await reserve(env, user, kind, ref);
  let upstream: Response;
  try {
    upstream = await fetch(`${env.GEMINI_BASE_URL}/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: raw,
    });
  } catch {
    await release();
    throw new HttpError(502, 'api_error', 'Bilddienst nicht erreichbar.');
  }
  const text = await upstream.text();
  if (!upstream.ok) {
    await release();
    return upstreamError(upstream.status, text, upstream.headers.get('content-type'));
  }
  try {
    type Part = { inlineData?: unknown; inline_data?: unknown };
    const json = JSON.parse(text) as { candidates?: { content?: { parts?: Part[] } }[]; usageMetadata?: GeminiUsage };
    const images = (json.candidates?.[0]?.content?.parts ?? []).filter((p) => p.inlineData || p.inline_data).length;
    const inputImages = (body.contents?.[0]?.parts ?? []).filter((p) => 'inline_data' in p || 'inlineData' in p).length;
    // Kein Bild (z. B. Inhaltsfilter): Kontingent zurückgeben, die Nutzerin bekam ja nichts.
    if (!images) await release();
    ctx.waitUntil(logUsage(env, user, kind, model, imageCost(model, json.usageMetadata, images, inputImages).costUsd, ref));
  } catch {
    // Antwort ohne verwertbaren Verbrauch
  }
  return passThrough(200, text, upstream.headers.get('content-type'));
}

/**
 * KI-Proxy für die Produktion (Cloudflare Worker).
 *
 * Die App ruft diesen Worker statt api.anthropic.com auf; der Anthropic-
 * Schlüssel liegt nur hier als Secret und nie im App-Paket.
 *
 * Einrichtung:
 *   npx wrangler secret put ANTHROPIC_API_KEY
 *   npx wrangler deploy server/worker.js --name kleiderschrank-ai
 * Danach in der App: EXPO_PUBLIC_AI_PROXY_URL=https://kleiderschrank-ai.<konto>.workers.dev
 *
 * Vor dem Store-Start ergänzen: Nutzer-Anmeldung (z. B. Supabase-JWT prüfen)
 * und ein Kontingent je Nutzerin, damit der Endpunkt nicht missbraucht wird.
 */
const ALLOWED_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
const MAX_BODY_BYTES = 6 * 1024 * 1024;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': '*',
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/v1/messages') {
      return json(404, { type: 'error', error: { type: 'not_found_error', message: 'Not found' } });
    }
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return json(413, { type: 'error', error: { type: 'request_too_large', message: 'Body too large' } });
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Invalid JSON' } });
    }
    if (!ALLOWED_MODELS.has(body.model) || body.stream || (body.max_tokens ?? 0) > 8000) {
      return json(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Request not allowed' } });
    }
    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': request.headers.get('anthropic-version') ?? '2023-06-01',
        ...(request.headers.get('anthropic-beta') ? { 'anthropic-beta': request.headers.get('anthropic-beta') } : {}),
      },
      body: raw,
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json', ...CORS },
    });
  },
};

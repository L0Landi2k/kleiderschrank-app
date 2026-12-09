import { PLANS } from '../../src/domain/plans';

import { authenticate, createAnonymous, createRecoveryCode, deleteAccount, linkDevice, recover } from './auth';
import { getBackup, listBackupFiles, putBackup } from './backup';
import { adminSetPlan, revenueCatWebhook } from './billing';
import { createPairCode, deleteInboxItem, extensionStatus, getInboxImage, listInbox, pairExtension, postInbox, unpairExtensions } from './inbox';
import { CORS, HttpError, errorResponse, json, type Env } from './http';
import { lookupPrice } from './prices';
import { geminiModels, proxyClaude, proxyGemini } from './proxy';
import { deleteGarment, quotaStatus, syncGarments } from './quota';

/**
 * Backend der Kleiderschrank-App (Cloudflare Worker).
 *
 * - Konten: anonym pro Gerät, Wiederherstellungscode für Gerätewechsel
 * - KI-Proxy: Claude und Gemini, Schlüssel nur hier, Kontingente je Abo-Stufe
 * - Neupreis-Suche: je Marke + Art einmal für alle (Wertschätzung)
 * - Abos: Status per RevenueCat-Webhook
 * - Cloud-Sicherung: Schrank und Bilder in R2
 */

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (path === '/' || path === '/v1/health') return json(200, { ok: true });
  if (method === 'GET' && path === '/v1/plans') return json(200, { plans: Object.values(PLANS) });
  if (method === 'POST' && path === '/v1/auth/anonymous') return createAnonymous(request, env);
  if (method === 'POST' && path === '/v1/auth/recover') return recover(request, env);
  if (method === 'POST' && path === '/v1/webhooks/revenuecat') return revenueCatWebhook(request, env);
  if (method === 'POST' && path === '/v1/admin/plan') return adminSetPlan(request, env);
  // Browser-Erweiterung: koppeln und senden (eigenes Token, siehe inbox.ts)
  if (method === 'POST' && path === '/v1/extension/pair') return pairExtension(request, env);
  if (method === 'POST' && path === '/v1/inbox') return postInbox(request, env);

  const user = await authenticate(request, env);

  if (path === '/v1/me') {
    if (method === 'GET') {
      // Konten aus der Zeit vor der Testphase: Gerät nachträglich zuordnen.
      const me = await linkDevice(env, user, request.headers.get('x-ks-device'));
      return json(200, { user: me, plan: PLANS[me.plan], ...(await quotaStatus(env, me)) });
    }
    if (method === 'DELETE') return deleteAccount(env, user);
  }
  if (method === 'POST' && path === '/v1/auth/recovery-code') return createRecoveryCode(env, user);

  if (method === 'POST' && path === '/v1/anthropic/v1/messages') return proxyClaude(request, env, user, ctx);
  if (method === 'GET' && path === '/v1/gemini/v1beta/models') return geminiModels(env);
  const gemini = path.match(/^\/v1\/gemini\/v1beta\/models\/([^/:]+):generateContent$/);
  if (method === 'POST' && gemini) return proxyGemini(request, env, user, decodeURIComponent(gemini[1]), ctx);

  if (method === 'POST' && path === '/v1/prices/lookup') return lookupPrice(request, env, user, ctx);

  if (method === 'POST' && path === '/v1/garments/sync') return syncGarments(request, env, user);
  const garment = path.match(/^\/v1\/garments\/([\w-]{1,64})$/);
  if (method === 'DELETE' && garment) return deleteGarment(env, user, garment[1]);

  if (method === 'POST' && path === '/v1/extension/pair-code') return createPairCode(env, user);
  if (path === '/v1/extension') {
    if (method === 'GET') return extensionStatus(env, user);
    if (method === 'DELETE') return unpairExtensions(env, user);
  }
  if (method === 'GET' && path === '/v1/inbox') return listInbox(env, user);
  const inbox = path.match(/^\/v1\/inbox\/(i_[\w-]{1,32})(\/image)?$/);
  if (inbox && method === 'GET' && inbox[2]) return getInboxImage(env, user, inbox[1]);
  if (inbox && method === 'DELETE' && !inbox[2]) return deleteInboxItem(env, user, inbox[1]);

  if (method === 'GET' && path === '/v1/backup/files') return listBackupFiles(env, user);
  const backup = path.match(/^\/v1\/backup\/(state|files\/[^/]+)$/);
  if (backup) {
    const name = backup[1] === 'state' ? 'state' : decodeURIComponent(backup[1].slice('files/'.length));
    if (method === 'PUT') return putBackup(request, env, user, name);
    if (method === 'GET') return getBackup(env, user, name);
  }

  throw new HttpError(404, 'not_found_error', 'Nicht gefunden.');
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await route(request, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return errorResponse(e);
      console.error(e);
      return errorResponse(new HttpError(500, 'api_error', 'Serverfehler. Bitte später erneut versuchen.'));
    }
  },
} satisfies ExportedHandler<Env>;

import { PLANS } from '../../src/domain/plans';

import { authenticate, createAnonymous, createRecoveryCode, deleteAccount, getUser, linkDevice, recover, type User } from './auth';
import { backupInfo, deleteBackup, deleteBackupFile, getBackup, listBackupFiles, peekBackup, putBackupFile, putBackupState } from './backup';
import { adminSetPlan, revenueCatWebhook } from './billing';
import { createPairCode, deleteInboxItem, extensionStatus, getInboxImage, listInbox, pairExtension, postInbox, unpairExtensions } from './inbox';
import { adminGuardReset, adminGuardStatus, adminGuardUpdate, runGuardJobs } from './guard';
import { familyRoute } from './family';
import { adminFeedback, adminFeedbackImage, cleanupFeedback, postFeedback } from './feedback';
import { adminFriends, friendsRoute, runFriendsJobs } from './friends';
import { friendsPublicRoute } from './friendsPage';
import { householdRoute } from './household';
import { CORS, HttpError, errorResponse, json, type Env } from './http';
import {
  adminBan,
  adminClaims,
  adminDecideClaim,
  adminReport,
  adminRunJobs,
  buyListing,
  createListing,
  getListingDetail,
  getListingPhoto,
  listListings,
  marketStatus,
  myMarket,
  orderAction,
  orderDetail,
  orderMessages,
  publishListing,
  putClaimPhoto,
  putListingPhoto,
  rateOrder,
  removeListing,
  runMarketJobs,
  sellerOnboard,
  sellerRefresh,
  stripeWebhook,
  updateListing,
} from './market';
import { adminMetrics, postMetrics, recordActive, runMetricJobs } from './metrics';
import { adminIngestMail, createMailAddress, deleteMailAddress, mailStatus, receiveMail } from './mail';
import { cleanupTripInbox, deleteTripDraft, listTripInbox } from './tripInbox';
import { adminRunPollJobs, pollsApiRoute, pollsPublicRoute, runPollJobs, settleReferral } from './polls';
import { adminRunMarketing, marketingPublicRoute, marketingStatus, marketingSubscribe, marketingUnsubscribe, runMarketingJobs, touchMarketing } from './marketing';
import { lookupPrice } from './prices';
import { geminiModels, proxyClaude, proxyGemini } from './proxy';
import { deleteGarment, quotaStatus, syncGarments } from './quota';
import { redeemCode } from './review';
import { extrasRoute, extrasStatus } from './extras';
import { adminPartners, clickOffer, listOffers, offerImage } from './partners';
import { adminRollout, runRolloutJobs } from './rollout';
import { adminStoreReleases, storeReleases } from './storeReleases';
import { rewardsSummary, settleOwedRewards } from './rewards';

/**
 * Backend der App Tuckly (früher „Kleiderschrank“) (Cloudflare Worker).
 *
 * - Konten: anonym pro Gerät, Wiederherstellungscode für Gerätewechsel
 * - KI-Proxy: Claude und Gemini, Schlüssel nur hier, Kontingente je Abo-Stufe, Kostenschutz (guard.ts)
 * - Neupreis-Suche: je Marke + Art einmal für alle (Wertschätzung)
 * - Abos: Status per RevenueCat-Webhook
 * - Cloud-Sicherung: Schrank und Bilder in R2
 * - Marktplatz mit Käuferschutz (ausgeschaltet bis MARKET_ENABLED oder automatische Freischaltung, siehe market.ts, rollout.ts)
 * - Zusatzkäufe: Anproben-Paket, Modell-Wechsel, Abo verschenken (ausgeschaltet bis PACKS_ENABLED/GIFT_ENABLED, siehe extras.ts)
 * - Bestellmails weiterleiten → Teile (ausgeschaltet bis MAIL_DOMAIN, siehe mail.ts)
 * - Shop-Partner für „Was dir fehlt“ (ausgeschaltet bis PARTNERS_ENABLED oder automatische Freischaltung, siehe partners.ts)
 * - Haushalt: Partner verknüpfen, Schrank teilen, Outfits vorschlagen (siehe household.ts)
 * - Kennzahlen: anonyme Messung des Wegs bis zum Abo, Auswertung /v1/admin/metrics (siehe metrics.ts)
 * - Freundinnen-Abstimmung /p/<id> und Einladungsbonus (ausgeschaltet bis POLLS_ENABLED, siehe polls.ts)
 * - Freunde, Gruppen, Outfit-Fragen und Seiten /f/…, /i/… (ausgeschaltet bis FRIENDS_ENABLED, siehe friends.ts)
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
  if (method === 'POST' && path === '/v1/backup/peek') return peekBackup(request, env);
  if (method === 'POST' && path === '/v1/webhooks/revenuecat') return revenueCatWebhook(request, env);
  if (method === 'POST' && path === '/v1/admin/plan') return adminSetPlan(request, env);
  // Fehlermeldungen aus der App abholen (feedback.ts)
  if (method === 'GET' && path === '/v1/admin/feedback') return adminFeedback(request, env);
  const feedbackImage = path.match(/^\/v1\/admin\/feedback\/(f_[\w-]{1,32})\/(\d)$/);
  if (method === 'GET' && feedbackImage) return adminFeedbackImage(request, env, feedbackImage[1], Number(feedbackImage[2]));
  // Neueste Store-Fassung (storeReleases.ts)
  if ((method === 'GET' || method === 'POST') && path === '/v1/admin/store-releases') return adminStoreReleases(request, env);
  // Kennzahlen: Trichter, Kohorten, Kosten, Warnungen (siehe metrics.ts)
  if (method === 'GET' && path === '/v1/admin/metrics') return adminMetrics(request, env);
  // Automatische Freischaltung (Marktplatz ab genug Nutzerinnen), siehe rollout.ts
  if ((method === 'GET' || method === 'POST') && path === '/v1/admin/rollout') return adminRollout(request, env);
  // Shop-Partner: Import und Auswertung, Produktbilder ohne Anmeldung (siehe partners.ts)
  const adminPartner = path.match(/^\/v1\/admin\/partners(?:\/([a-z0-9-]{2,32}))?$/);
  if (adminPartner) return adminPartners(request, env, adminPartner[1] ?? null);
  const offerPicture = path.match(/^\/v1\/partners\/image\/(pp_[0-9a-f]{24})$/);
  if (method === 'GET' && offerPicture) return offerImage(env, offerPicture[1]);
  // Kostenschutz: Stand, Grenzwerte zur Laufzeit, Not-Aus (siehe guard.ts)
  if (path === '/v1/admin/guard') {
    if (method === 'GET') return adminGuardStatus(request, env);
    if (method === 'POST') return adminGuardUpdate(request, env);
    if (method === 'DELETE') return adminGuardReset(request, env);
  }
  // Browser-Erweiterung: koppeln und senden (eigenes Token, siehe inbox.ts)
  if (method === 'POST' && path === '/v1/extension/pair') return pairExtension(request, env);
  if (method === 'POST' && path === '/v1/inbox') return postInbox(request, env);
  if (method === 'POST' && path === '/v1/webhooks/stripe') return stripeWebhook(request, env);
  if (method === 'GET' && path === '/v1/admin/market/claims') return adminClaims(request, env);
  if (method === 'POST' && path === '/v1/admin/market/ban') return adminBan(request, env);
  if (method === 'POST' && path === '/v1/admin/market/run') return adminRunJobs(request, env);
  // Bestellmails: Testeingang (nur mit ADMIN_TOKEN und MAIL_DOMAIN), siehe mail.ts
  if (method === 'POST' && path === '/v1/admin/mail/ingest') return adminIngestMail(request, env);
  if (method === 'POST' && path === '/v1/admin/polls/run') return adminRunPollJobs(request, env);
  // Öffentliche Abstimmungsseite (ohne Anmeldung), siehe polls.ts
  if (path.startsWith('/p/')) {
    const res = await pollsPublicRoute(request, env, path, method);
    if (res) return res;
  }
  // Outfit-Fragen und Einladungen ohne App, siehe friendsPage.ts
  if (path.startsWith('/f/') || path.startsWith('/i/')) {
    const res = await friendsPublicRoute(request, env, ctx, path, method);
    if (res) return res;
  }
  if (path === '/v1/admin/friends/reports' && (method === 'GET' || method === 'POST')) return adminFriends(request, env);
  // Werbe-Mails: Double-Opt-in und Abmelden (ohne Anmeldung), siehe marketing.ts
  if (path === '/m/confirm' || path === '/m/unsub') {
    const res = await marketingPublicRoute(request, env, path, method);
    if (res) return res;
  }
  if (method === 'POST' && path === '/v1/admin/marketing/run') return adminRunMarketing(request, env);
  const adminClaim = path.match(/^\/v1\/admin\/market\/claims\/(o_[\w-]{1,32})$/);
  if (method === 'POST' && adminClaim) return adminDecideClaim(request, env, adminClaim[1]);
  const adminRep = path.match(/^\/v1\/admin\/market\/orders\/(o_[\w-]{1,32})\/report$/);
  if (method === 'GET' && adminRep) return adminReport(request, env, adminRep[1]);

  const user = await authenticate(request, env);

  if (path === '/v1/me') {
    if (method === 'GET') {
      // Konten aus der Zeit vor der Testphase: Gerät nachträglich zuordnen.
      const me = await linkDevice(env, user, request.headers.get('x-ks-device'));
      // Einladungsbonus gutschreiben, sobald die Eingeladene genug eigene Teile hat.
      await settleReferral(env, me);
      // Offene Einladungs-Gutschriften werden zum Geschenkmonat, sobald kein Abo mehr läuft.
      const current = (await settleOwedRewards(env, me)) ? ((await getUser(env, me.id)) ?? me) : me;
      // Für „lange nicht geöffnet“ (nur Konten mit freiwilliger E-Mail).
      ctx.waitUntil(touchMarketing(env, me.id));
      // Aktiver Tag für die Kennzahlen (anonym, ohne Inhalte).
      await recordActive(env, current);
      return json(200, { user: current, plan: PLANS[current.plan], rewards: await rewardsSummary(env, current.id), extras: extrasStatus(env, current.id), releases: await storeReleases(env), ...(await quotaStatus(env, current)) });
    }
    if (method === 'DELETE') return deleteAccount(env, user);
  }
  if (method === 'POST' && path === '/v1/auth/recovery-code') return createRecoveryCode(env, user);
  // Prüfer-Zugang für die Store-Prüfung (review.ts)
  if (method === 'POST' && path === '/v1/redeem') return redeemCode(request, env, user);
  if (method === 'POST' && path === '/v1/net/probe') return netProbe(request);
  if (method === 'POST' && path === '/v1/metrics') return postMetrics(request, env, user);
  // Fehlermeldungen und Ideen aus der App (feedback.ts)
  if (method === 'POST' && path === '/v1/feedback') return postFeedback(request, env, user);
  // Zusatzkäufe: Schalter und gekaufte Gutscheine (extras.ts)
  if (method === 'GET' && path === '/v1/extras') return extrasRoute(env, user);

  if (method === 'POST' && path === '/v1/anthropic/v1/messages') return proxyClaude(request, env, user, ctx);
  if (method === 'GET' && path === '/v1/gemini/v1beta/models') return geminiModels(env);
  const gemini = path.match(/^\/v1\/gemini\/v1beta\/models\/([^/:]+):generateContent$/);
  if (method === 'POST' && gemini) return proxyGemini(request, env, user, decodeURIComponent(gemini[1]), ctx);

  if (method === 'GET' && path === '/v1/partners/offers') return listOffers(request, env, user);
  if (method === 'POST' && path === '/v1/partners/click') return clickOffer(request, env, user);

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

  if (path === '/v1/marketing') {
    if (method === 'GET') return marketingStatus(env, user);
    if (method === 'POST') return marketingSubscribe(request, env, user);
    if (method === 'DELETE') return marketingUnsubscribe(env, user);
  }

  // Reise-Entwürfe aus weitergeleiteten Buchungsmails (siehe tripInbox.ts)
  if (method === 'GET' && path === '/v1/trip-inbox') return listTripInbox(env, user);
  const tripDraft = path.match(/^\/v1\/trip-inbox\/(r_[\w-]{1,32})$/);
  if (tripDraft && method === 'DELETE') return deleteTripDraft(env, user, tripDraft[1]);

  if (method === 'GET' && path === '/v1/mail') return mailStatus(env, user);
  if (path === '/v1/mail/address') {
    if (method === 'POST') return createMailAddress(env, user);
    if (method === 'DELETE') return deleteMailAddress(env, user);
  }

  if (path.startsWith('/v1/market/')) return marketRoute(request, env, user, path, method);
  if (path.startsWith('/v1/polls') || path.startsWith('/v1/referral')) {
    const res = await pollsApiRoute(request, env, user, path, method);
    if (res) return res;
  }

  if (path === '/v1/family') {
    const res = await familyRoute(request, env, user, path, method);
    if (res) return res;
  }

  if (path.startsWith('/v1/household')) {
    const res = await householdRoute(request, env, user, path, method);
    if (res) return res;
  }

  if (path.startsWith('/v1/friends')) {
    const res = await friendsRoute(request, env, user, ctx, path, method);
    if (res) return res;
  }

  if (path === '/v1/backup') {
    if (method === 'GET') return backupInfo(env, user);
    if (method === 'DELETE') return deleteBackup(env, user);
  }
  if (method === 'GET' && path === '/v1/backup/files') return listBackupFiles(env, user);
  const backup = path.match(/^\/v1\/backup\/(state|files\/[^/]+)$/);
  if (backup) {
    const name = backup[1] === 'state' ? 'state' : decodeURIComponent(backup[1].slice('files/'.length));
    if (method === 'PUT') return name === 'state' ? putBackupState(request, env, user) : putBackupFile(request, env, user, name);
    if (method === 'GET') return getBackup(env, user, name);
    if (method === 'DELETE' && name !== 'state') return deleteBackupFile(env, user, name);
  }

  throw new HttpError(404, 'not_found_error', 'Nicht gefunden.');
}

async function marketRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response> {
  if (method === 'GET' && path === '/v1/market/status') return marketStatus(env, user);
  if (method === 'GET' && path === '/v1/market/me') return myMarket(env, user);
  if (method === 'POST' && path === '/v1/market/seller/onboard') return sellerOnboard(env, user);
  if (method === 'POST' && path === '/v1/market/seller/refresh') return sellerRefresh(env, user);
  if (path === '/v1/market/listings') {
    if (method === 'GET') return listListings(request, env, user);
    if (method === 'POST') return createListing(request, env, user);
  }
  const listing = path.match(/^\/v1\/market\/listings\/(l_[\w-]{1,32})(?:\/(photos\/\d{1,2}|publish|buy))?$/);
  if (listing) {
    const [, id, sub] = listing;
    if (!sub) {
      if (method === 'GET') return getListingDetail(env, user, id);
      if (method === 'PATCH') return updateListing(request, env, user, id);
      if (method === 'DELETE') return removeListing(env, user, id);
    } else if (sub.startsWith('photos/')) {
      const n = Number(sub.slice(7));
      if (method === 'PUT') return putListingPhoto(request, env, user, id, n);
      if (method === 'GET') return getListingPhoto(env, user, id, n);
    } else if (method === 'POST' && sub === 'publish') return publishListing(env, user, id);
    else if (method === 'POST' && sub === 'buy') return buyListing(env, user, id);
  }
  const order = path.match(/^\/v1\/market\/orders\/(o_[\w-]{1,32})(?:\/([a-z_]+)(?:\/(\d{1,2}))?)?$/);
  if (order) {
    const [, id, sub, n] = order;
    if (!sub && method === 'GET') return orderDetail(env, user, id);
    if (sub === 'messages' && (method === 'GET' || method === 'POST')) return orderMessages(request, env, user, id);
    if (sub === 'rating' && method === 'POST') return rateOrder(request, env, user, id);
    if (sub === 'claim_photos' && n && method === 'PUT') return putClaimPhoto(request, env, user, id, Number(n));
    if (sub && !n && method === 'POST') return orderAction(request, env, user, id, sub);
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
  // Marktplatz-Fristen (Auto-Freigabe, Auszahlung, Stornos) und Ablauf der Abstimmungen alle 15 Minuten, siehe wrangler.toml.
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runMarketJobs(env));
    ctx.waitUntil(runPollJobs(env));
    ctx.waitUntil(runFriendsJobs(env));
    ctx.waitUntil(runGuardJobs(env));
    ctx.waitUntil(runMarketingJobs(env));
    ctx.waitUntil(runMetricJobs(env));
    ctx.waitUntil(cleanupTripInbox(env));
    ctx.waitUntil(cleanupFeedback(env));
    ctx.waitUntil(runRolloutJobs(env).then(() => undefined));
  },
  // Bestellmails über Cloudflare Email Routing (Adressen siehe wrangler.toml, `addresses`).
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    await receiveMail(message, env);
  },
} satisfies ExportedHandler<Env>;

/** Höchstgröße der Verbindungsprobe (die App schickt ca. 160 KB). */
const NET_PROBE_MAX = 300_000;

/**
 * POST /v1/net/probe – Verbindungsanzeige der App: liest den Körper ganz (damit die gemessene Zeit den Upload
 * enthält) und antwortet sofort. Kein KI-Aufruf, nichts wird gespeichert.
 */
async function netProbe(request: Request): Promise<Response> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > NET_PROBE_MAX) throw new HttpError(413, 'request_too_large', 'Anfrage zu groß.');
  const body = await request.arrayBuffer();
  if (body.byteLength > NET_PROBE_MAX) throw new HttpError(413, 'request_too_large', 'Anfrage zu groß.');
  return json(200, { bytes: body.byteLength }, { 'cache-control': 'no-store' });
}

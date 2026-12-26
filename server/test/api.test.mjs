// Integrationstest: echter Worker (lokal, workerd + D1 + R2), Anbieter werden durch einen Mock-Server ersetzt.
// Start: npm test (im Ordner server)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

import { unstable_dev } from 'wrangler';

import { IMAGE_PORT, isMailExtraction, mailMessage, serveImage } from './fixtures/mailMock.mjs';

const PERSIST = '.wrangler-test';
let worker;
let mock;
let mockMode = 'ok';
let priceSearches = 0;
/** Bestellmails: Aufrufe an die KI und zuletzt gesehener Text. */
let mailCalls = 0;
let lastMailText = '';
let images;
/** Aufrufe an den Stripe-Mock (Pfad + Formular). */
const stripeCalls = [];
let stripeAccountSeq = 0;
const WEBHOOK_AUTH = 'Bearer test-webhook';
/** Aufrufe an den RevenueCat-Mock (Methode + Pfad + Body) und welche Abos er meldet. */
const rcCalls = [];
const rcSubscriptions = {};
/** An den Brevo-Mock geschickte Mails. */
const brevoMails = [];
/** An den Expo-Push-Mock geschickte Nachrichten. */
const pushes = [];

before(async () => {
  rmSync(PERSIST, { recursive: true, force: true });
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'kleiderschrank', '--local', '--persist-to', PERSIST], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
  mock = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      if (mockMode === 'fail') {
        res.writeHead(500, { 'content-type': 'application/json' });
        return res.end('{"error":{"message":"boom"}}');
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      if (req.url === '/push') {
        const sent = JSON.parse(body);
        pushes.push(...sent);
        return res.end(JSON.stringify({ data: sent.map((m) => (m.to.includes('weg') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' })) }));
      }
      if (req.headers['api-key'] === 'brevo-test') {
        brevoMails.push(JSON.parse(body));
        return res.end('{"messageId":"m1"}');
      }
      if (req.headers.authorization === 'Bearer rc_secret_test') {
        rcCalls.push({ method: req.method, path: req.url, body: body ? JSON.parse(body) : null });
        const sub = req.url.match(/^\/v1\/subscribers\/([^/]+)$/);
        if (sub) return res.end(JSON.stringify({ subscriber: { subscriptions: rcSubscriptions[decodeURIComponent(sub[1])] ?? {} } }));
        return res.end('{}');
      }
      if (req.headers.authorization === 'Bearer sk_stripe_test') {
        const form = Object.fromEntries(new URLSearchParams(body));
        stripeCalls.push({ path: req.url, form });
        if (req.url === '/v1/accounts') return res.end(JSON.stringify({ id: `acct_${++stripeAccountSeq}` }));
        if (req.url.startsWith('/v1/accounts/')) return res.end(JSON.stringify({ id: req.url.slice(13), payouts_enabled: true }));
        if (req.url === '/v1/account_links') return res.end(JSON.stringify({ url: 'https://connect.stripe.test/onboard' }));
        if (req.url === '/v1/checkout/sessions') return res.end(JSON.stringify({ id: `cs_${form['metadata[order_id]']}`, url: 'https://checkout.stripe.test/pay' }));
        if (req.url === '/v1/refunds') return res.end(JSON.stringify({ id: `re_${stripeCalls.length}` }));
        if (req.url === '/v1/transfers') return res.end(JSON.stringify({ id: `tr_${stripeCalls.length}` }));
        res.writeHead(404);
        return res.end('{}');
      }
      if (req.url.startsWith('/v1/messages')) {
        assert.equal(req.headers['x-api-key'], 'sk-test');
        const parsed = JSON.parse(body);
        if (isMailExtraction(parsed)) {
          mailCalls++;
          lastMailText = parsed.messages[0].content;
          return res.end(JSON.stringify(mailMessage(parsed)));
        }
        if (body.includes('"web_search"')) {
          priceSearches++;
          const text = 'Bei Zalando gefunden.\n{"price_eur": 79.95, "low_eur": 59, "high_eur": 99, "source_url": "https://www.zalando.de/hemd"}';
          return res.end(JSON.stringify({ id: 'msg', model: 'claude-haiku-5-5', content: [{ type: 'text', text }], usage: { input_tokens: 8000, output_tokens: 300, server_tool_use: { web_search_requests: 2 } } }));
        }
        return res.end(JSON.stringify({ id: 'msg', content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1000, output_tokens: 200 } }));
      }
      if (req.url.startsWith('/v1beta/models?')) return res.end(JSON.stringify({ models: [{ name: 'models/gemini-nano-banana-2.1-image', supportedGenerationMethods: ['generateContent'] }] }));
      assert.equal(req.headers['x-goog-api-key'], 'g-test');
      if (req.url.includes('/gemini-3.8-flash:')) return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"center":"button","waistband_visible":true}' }] } }], usageMetadata: { promptTokenCount: 1167, candidatesTokenCount: 49, thoughtsTokenCount: 294 } }));
      const parts = mockMode === 'noimage' ? [{ text: 'blocked' }] : [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }];
      return res.end(JSON.stringify({ candidates: [{ content: { parts } }], usageMetadata: { promptTokenCount: 800, candidatesTokenCount: 1120 } }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  images = createServer(serveImage);
  await new Promise((r) => images.listen(IMAGE_PORT, '127.0.0.1', r));
  const base = `http://127.0.0.1:${mock.address().port}`;
  worker = await unstable_dev('src/index.ts', {
    experimental: { disableExperimentalWarning: true },
    persistTo: PERSIST,
    logLevel: 'error',
    vars: {
      ANTHROPIC_BASE_URL: base,
      GEMINI_BASE_URL: base,
      ANTHROPIC_API_KEY: 'sk-test',
      GEMINI_API_KEY: 'g-test',
      REVENUECAT_WEBHOOK_AUTH: WEBHOOK_AUTH,
      REVENUECAT_API_KEY: 'rc_secret_test',
      REVENUECAT_BASE_URL: base,
      INVITE_OFFER_CODE_IOS: 'TUCKLYFREUNDIN',
      ADMIN_TOKEN: 'admin-test',
      // Einstiegs-Probezeit hat ihren eigenen Test; sonst gilt hier die kostenlose Stufe ab dem ersten Tag.
      AUTO_TRIAL_DAYS: '0',
      // Kennzahlen: hier zählt alles; nur das von den Tests zurückdatierte Konto liegt davor.
      METRICS_SINCE: '2020-01-01',
      MARKET_ENABLED: '1',
      STRIPE_SECRET_KEY: 'sk_stripe_test',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
      STRIPE_BASE_URL: base,
      MAIL_DOMAIN: 'mail.test',
      POLLS_ENABLED: '1',
      LEGAL_IMPRINT_URL: 'https://example.test/impressum',
      LEGAL_PRIVACY_URL: 'https://example.test/datenschutz',
      POLL_IP_SECRET: 'poll-secret-test',
      FRIENDS_ENABLED: '1',
      FRIENDS_PUBLIC_URL: 'https://tuckly.test',
      PUSH_ENABLED: '1',
      EXPO_PUSH_URL: `${base}/push`,
      ALLOW_INSECURE_FETCH: '1',
      BREVO_API_KEY: 'brevo-test',
      BREVO_BASE_URL: base,
      PUBLIC_API_URL: 'https://api.test',
      // Kostenschutz: In den übrigen Tests sollen nur die Kontingente greifen; eigene Tests setzen ihn zur Laufzeit scharf.
      GUARD_CONFIG: JSON.stringify({ globalDayUsd: 100000, trialDayUsd: 100000, trialLifetimeUsd: 100000, userPerMinute: 100000, userPerHour: 100000, ipPerMinute: 100000 }),
      GUARD_DEV_ACCOUNTS: 'u_dev_from_env',
      TESTER_CODE_SHA256: 'ee63b0fe46af96bcf104781c0cfb97f9a35e1cf31cf52abc58aaff3bef0bba7d',
      TESTER_UNTIL: '2099-01-01',
      TESTER_MAX: '2',
      REVIEW_CODE_SHA256: '0787fa8a9f113d45acdacb06636d6988d97e07046a35c282e4acd0db099b1de0',
    },
  });
});

after(async () => {
  await worker?.stop();
  mock?.close();
  images?.close();
  rmSync(PERSIST, { recursive: true, force: true });
});

async function call(path, { token, method = 'GET', body, headers = {} } = {}) {
  const res = await worker.fetch(path, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

let ipCounter = 0;
/** Jedes Testkonto von einer eigenen Adresse, damit die IP-Bremse nur dort greift, wo sie getestet wird. */
async function newAccount({ device, ip = `10.0.0.${++ipCounter}` } = {}) {
  const { status, json } = await call('/v1/auth/anonymous', { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: device ? { device } : undefined });
  assert.equal(status, 201);
  return json;
}

const claude = (token, kind, ref) =>
  call('/v1/anthropic/v1/messages', {
    token,
    method: 'POST',
    headers: { 'x-ks-kind': kind, ...(ref ? { 'x-ks-ref': ref } : {}) },
    body: { model: 'claude-opus-5-5', max_tokens: 1000, messages: [{ role: 'user', content: 'x' }] },
  });

const gemini = (token, kind, ref, model = 'gemini-nano-banana-2.1-image') =>
  call(`/v1/gemini/v1beta/models/${model}:generateContent`, {
    token,
    method: 'POST',
    headers: { 'x-ks-kind': kind, ...(ref ? { 'x-ks-ref': ref } : {}) },
    body: { contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }, { text: 'x' }] }] },
  });

const quota = async (token, key) => (await call('/v1/me', { token })).json.quotas.find((q) => q.key === key);

test('ohne Anmeldung kein Zugriff auf die KI', async () => {
  const res = await claude(undefined, 'garment-analysis', 'g_1');
  assert.equal(res.status, 401);
});

const admin = (body) => call('/v1/admin/plan', { method: 'POST', headers: { authorization: 'Bearer admin-test' }, body });

/** Konto mit Abo (für alles, was zur kostenlosen Stufe nicht gehört). */
async function paidAccount(plan = 'plus', extra = {}) {
  const account = await newAccount(extra.account);
  assert.equal((await admin({ userId: account.userId, plan, ...extra.plan })).status, 200);
  return account;
}

const chatAsk = (token, ref = 'c_test1') =>
  call('/v1/anthropic/v1/messages', {
    token,
    method: 'POST',
    headers: { 'x-ks-kind': 'style-chat', 'x-ks-ref': ref },
    body: { model: 'claude-sonnet-5-5', max_tokens: 3000, messages: [{ role: 'user', content: 'Was ziehe ich morgen an?' }] },
  });

test('neues Konto startet dauerhaft kostenlos mit kleinen Limits', async () => {
  const { token } = await newAccount();
  const me = await call('/v1/me', { token });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.plan, 'free');
  assert.equal(me.json.user.trialExpired, false);
  assert.equal(me.json.user.trialEndsAt, null);
  assert.equal(me.json.user.storeTrial, false);
  assert.equal((await quota(token, 'items')).limit, 40);
  assert.deepEqual(await quota(token, 'newItems'), { key: 'newItems', used: 0, limit: 50, lifetime: true });
  assert.equal((await quota(token, 'shopPhotos')).limit, 3);
  assert.deepEqual(await quota(token, 'tryOns'), { key: 'tryOns', used: 0, limit: 2, lifetime: true });
  assert.equal((await quota(token, 'avatars')).limit, 0);
  assert.equal((await quota(token, 'styleChat')).limit, 0);
});

test('Kostenlos bleibt nutzbar (auch nach Jahren), Abo-Funktionen sind gesperrt; Abo schaltet frei und Ablauf wieder zurück', async () => {
  mockMode = 'ok';
  const { token, userId } = await newAccount();
  // Konto so alt wie man will: keine Testphase, die abläuft
  d1(`UPDATE users SET created_at = ${Date.now() - 400 * 86400_000}, trial_started_at = ${Date.now() - 400 * 86400_000} WHERE id = '${userId}'`);
  assert.equal((await call('/v1/me', { token })).json.user.trialExpired, false);
  assert.equal((await claude(token, 'garment-analysis', 'g_t1')).status, 200);
  assert.equal((await gemini(token, 'shop-photo', 'g_t1')).status, 200);
  assert.equal((await gemini(token, 'try-on')).status, 200);
  // Studio, Modell, Stil-Chat, Shop-Anprobe, Gruppenfoto: nur im Abo
  const locked = [
    [await gemini(token, 'garment-fit', 'g_t1'), 'studio'],
    [await gemini(token, 'avatar'), 'studio'],
    [await gemini(token, 'avatar-back'), 'studio'],
    [await chatAsk(token), 'styleChat'],
    [await claude(token, 'shop-check', 's_t1'), 'shopTryOn'],
    [await claude(token, 'photo-detect', 'grp_t1'), 'groupPhoto'],
    [await gemini(token, 'garment-extract', 'g_t1'), 'groupPhoto'],
  ];
  for (const [res, feature] of locked) {
    assert.equal(res.status, 402, feature);
    assert.equal(res.json.error.quota, 'feature');
    assert.equal(res.json.error.feature, feature);
  }
  // Gesperrtes kostet nichts
  assert.equal((await quota(token, 'tryOns')).used, 1);
  assert.equal((await quota(token, 'items')).used, 1);
  // Cloud-Sicherung schreiben nur im Abo; Neupreis-Suche ebenso
  assert.equal((await call('/v1/backup/state', { token, method: 'PUT', body: { garments: [] } })).status, 402);
  assert.equal((await call('/v1/backup/files/g_1.png', { token, method: 'PUT', body: 'PNGDATA', headers: { 'content-type': 'image/png' } })).status, 402);
  const price = await call('/v1/prices/lookup', { token, method: 'POST', body: { brand: 'Marke Ohne Treffer', category: 'tops', subcategory: 'Bluse', gender: 'women', name: 'Bluse', ref: 'g_t1' } });
  assert.equal(price.status, 402);
  assert.equal(price.json.error.feature, 'value');
  // Mit Abo geht alles
  assert.equal((await admin({ userId, plan: 'plus' })).status, 200);
  assert.equal((await gemini(token, 'garment-fit', 'g_t1')).status, 200);
  assert.equal((await chatAsk(token)).status, 200);
  assert.equal((await call('/v1/backup/state', { token, method: 'PUT', body: { garments: [] } })).status, 200);
  // Abo abgelaufen: zurück auf Kostenlos. Teile bleiben, Sicherung lässt sich weiter lesen.
  assert.equal((await admin({ userId, plan: 'free' })).status, 200);
  assert.equal((await quota(token, 'items')).used, 1);
  assert.equal((await claude(token, 'garment-analysis', 'g_t2')).status, 200);
  assert.equal((await gemini(token, 'garment-fit', 'g_t1')).status, 402);
  assert.equal((await call('/v1/backup/state', { token })).status, 200);
});

test('Probezeit im Store (14 Tage gratis): Abo-Funktionen mit eigenem kleinen Budget, nach der ersten Zahlung das volle Abo', async () => {
  mockMode = 'ok';
  const { token, userId } = await newAccount();
  const hook = (event) => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event } });
  const t0 = Date.now();
  assert.equal((await hook({ type: 'INITIAL_PURCHASE', period_type: 'TRIAL', app_user_id: userId, product_id: 'plus_yearly', price: 0, expiration_at_ms: t0 + 14 * 86400_000, event_timestamp_ms: t0 })).status, 200);
  let me = (await call('/v1/me', { token })).json;
  assert.equal(me.user.plan, 'plus');
  assert.equal(me.user.storeTrial, true);
  assert.equal((await quota(token, 'items')).limit, 120);
  assert.equal((await quota(token, 'shopPhotos')).limit, 12);
  assert.deepEqual(await quota(token, 'tryOns'), { key: 'tryOns', used: 0, limit: 10, lifetime: true });
  assert.deepEqual(await quota(token, 'styleChat'), { key: 'styleChat', used: 0, limit: 10, lifetime: true });
  assert.equal((await quota(token, 'avatars')).limit, 1);
  // Shop-Fotos: 12 Teile, das 13. nicht
  for (let i = 0; i < 12; i++) assert.equal((await gemini(token, 'shop-photo', `g_st${i}`)).status, 200);
  const photo = await gemini(token, 'shop-photo', 'g_st12');
  assert.equal(photo.status, 402);
  assert.equal(photo.json.error.quota, 'shopPhotos');
  assert.match(photo.json.error.message, /Probezeit/);
  // Anpassen ans Studio-Modell: 24 Bilder insgesamt
  for (let i = 0; i < 24; i++) assert.equal((await gemini(token, 'garment-fit', `g_st${i % 12}`)).status, 200, `Anpassung ${i + 1}`);
  assert.equal((await gemini(token, 'garment-fit', 'g_st0')).status, 402);
  // Anproben: 10, einmalig; Shop-Anprobe prüft höchstens so oft
  for (let i = 0; i < 10; i++) assert.equal((await gemini(token, 'try-on')).status, 200);
  const tryOn = await gemini(token, 'try-on');
  assert.equal(tryOn.status, 402);
  assert.match(tryOn.json.error.message, /Probezeit/);
  for (let i = 0; i < 10; i++) assert.equal((await claude(token, 'shop-check', `s_st${i}`)).status, 200);
  assert.equal((await claude(token, 'shop-check', 's_st10')).status, 402);
  // Stil-Chat: 10 Fragen
  for (let i = 0; i < 10; i++) assert.equal((await chatAsk(token, 'c_st')).status, 200);
  const chat = await chatAsk(token, 'c_st');
  assert.equal(chat.status, 402);
  assert.equal(chat.json.error.quota, 'styleChat');
  assert.match(chat.json.error.message, /10 Stil-Fragen der Probezeit/);
  // Ein Modell
  assert.equal((await gemini(token, 'avatar')).status, 200);
  assert.equal((await gemini(token, 'avatar')).status, 402);
  // Kostenkonto: noch kein Geld geflossen, also kein Mindestwert aus dem Abo-Preis (anders als beim bezahlten Abo)
  const creditOf = async (id) => (await call(`/v1/admin/guard?user=${id}`, { headers: { authorization: 'Bearer admin-test' } })).json.account;
  const paid = await paidAccount('plus');
  const trialCredit = await creditOf(userId);
  assert.equal(trialCredit.earnedUsd, 0);
  assert.ok(trialCredit.limitUsd < (await creditOf(paid.userId)).limitUsd - 1, JSON.stringify(trialCredit));
  // Erste Zahlung: volle Mengen
  assert.equal((await hook({ type: 'RENEWAL', period_type: 'NORMAL', app_user_id: userId, product_id: 'plus_yearly', price: 59.99, expiration_at_ms: t0 + 379 * 86400_000, event_timestamp_ms: t0 + 1 })).status, 200);
  me = (await call('/v1/me', { token })).json;
  assert.equal(me.user.storeTrial, false);
  assert.equal((await quota(token, 'shopPhotos')).limit, null);
  assert.equal((await quota(token, 'tryOns')).lifetime, false);
  assert.equal((await gemini(token, 'shop-photo', 'g_st12')).status, 200);
  assert.equal((await gemini(token, 'garment-fit', 'g_st12')).status, 200);
  assert.equal((await chatAsk(token, 'c_st')).status, 200);
  // Probezeit gekündigt und abgelaufen: zurück auf Kostenlos
  const other = await newAccount();
  await hook({ type: 'INITIAL_PURCHASE', period_type: 'TRIAL', app_user_id: other.userId, product_id: 'premium_monthly', price: 0, expiration_at_ms: t0 + 14 * 86400_000, event_timestamp_ms: t0 });
  assert.equal((await call('/v1/me', { token: other.token })).json.user.storeTrial, true);
  await hook({ type: 'EXPIRATION', app_user_id: other.userId, event_timestamp_ms: t0 + 5 });
  const back = (await call('/v1/me', { token: other.token })).json.user;
  assert.equal(back.plan, 'free');
  assert.equal(back.storeTrial, false);
});

test('Stil-Chat: eigenes Kontingent, Rückgabe bei Fehlern', async () => {
  mockMode = 'ok';
  const { token, userId } = await paidAccount('plus', { plan: { period: 'month' } });
  const ask = () => chatAsk(token);
  assert.equal((await ask()).status, 200);
  assert.deepEqual(await quota(token, 'styleChat'), { key: 'styleChat', used: 1, limit: 40, lifetime: false });
  // Fehler beim Anbieter: Frage zählt nicht
  mockMode = 'fail';
  assert.equal((await ask()).status, 500);
  mockMode = 'ok';
  assert.equal((await quota(token, 'styleChat')).used, 1);
  for (let i = 1; i < 40; i++) assert.equal((await ask()).status, 200);
  const over = await ask();
  assert.equal(over.status, 402);
  assert.equal(over.json.error.quota, 'styleChat');
  assert.equal(over.json.error.message, 'Deine Stil-Fragen für diesen Monat sind aufgebraucht.');
  // Zählt weder Teile noch Anproben
  assert.equal((await quota(token, 'items')).used, 0);
  assert.equal((await quota(token, 'tryOns')).used, 0);
  // Premium 120
  assert.equal((await admin({ userId, plan: 'premium' })).status, 200);
  assert.equal((await quota(token, 'styleChat')).limit, 120);
});

test('Stil-Chat: festes Modell, begrenzte Antwortlänge und Anfragegröße', async () => {
  mockMode = 'ok';
  const { token } = await paidAccount();
  const ask = (body) => call('/v1/anthropic/v1/messages', { token, method: 'POST', headers: { 'x-ks-kind': 'style-chat', 'x-ks-ref': 'c_pin1' }, body });
  const msg = [{ role: 'user', content: 'Was ziehe ich an?' }];
  // Anderes (teureres) Modell: abgelehnt
  assert.equal((await ask({ model: 'claude-opus-5-5', max_tokens: 3000, messages: msg })).status, 400);
  // Zu lange Antwort verlangt: abgelehnt
  assert.equal((await ask({ model: 'claude-sonnet-5-5', max_tokens: 3001, messages: msg })).status, 400);
  // Zu große Anfrage (> 200 KB): abgelehnt
  assert.equal((await ask({ model: 'claude-sonnet-5-5', max_tokens: 3000, messages: [{ role: 'user', content: 'x'.repeat(210 * 1024) }] })).status, 413);
  // Nichts davon kostet eine Frage
  assert.equal((await quota(token, 'styleChat')).used, 0);
  assert.equal((await ask({ model: 'claude-sonnet-5-5', max_tokens: 3000, messages: msg })).status, 200);
  assert.equal((await quota(token, 'styleChat')).used, 1);
  // Andere Arten dürfen weiterhin andere Modelle und große Anfragen nutzen
  assert.equal((await claude(token, 'garment-analysis', 'g_pin1')).status, 200);
});

test('Anpassung prüfen: festes Modell, kurze Antwort, zählt am Teil', async () => {
  mockMode = 'ok';
  const { token } = await paidAccount();
  const ask = (body, ref = 'g_fc1') => claudeBody(token, 'fit-check', ref, body);
  const msg = [{ role: 'user', content: 'x' }];
  assert.equal((await ask({ model: 'claude-opus-5-5', max_tokens: 1000, messages: msg })).status, 400);
  assert.equal((await ask({ model: 'claude-sonnet-5-5', max_tokens: 1201, messages: msg })).status, 400);
  assert.equal((await ask({ model: 'claude-sonnet-5-5', max_tokens: 1200, messages: msg }, null)).status, 400); // Teil-ID fehlt
  assert.equal((await ask({ model: 'claude-sonnet-5-5', max_tokens: 1200, messages: msg })).status, 200);
  // Prüfung und Anpassung teilen sich die Obergrenze je Teil.
  for (let i = 0; i < 29; i++) assert.equal((await gemini(token, 'garment-fit', 'g_fc1')).status, 200);
  assert.equal((await ask({ model: 'claude-sonnet-5-5', max_tokens: 1200, messages: msg })).status, 429);
  assert.equal((await quota(token, 'tryOns')).used, 0);
});

test('Code-Eingaben (Vorschau und Übernahme): IP-Bremse', async () => {
  const headers = { 'cf-connecting-ip': '198.51.100.9' };
  for (let i = 0; i < 10; i++) assert.equal((await call('/v1/backup/peek', { method: 'POST', headers, body: { code: 'AAAA-AAAA-AAAA-AAAA' } })).status, 404);
  for (let i = 0; i < 10; i++) assert.equal((await call('/v1/auth/recover', { method: 'POST', headers, body: { code: 'AAAA-AAAA-AAAA-AAAA' } })).status, 404);
  const blocked = await call('/v1/backup/peek', { method: 'POST', headers, body: { code: 'AAAA-AAAA-AAAA-AAAA' } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.error.type, 'rate_limit_error');
  assert.equal((await call('/v1/auth/recover', { method: 'POST', headers, body: { code: 'AAAA-AAAA-AAAA-AAAA' } })).status, 429);
  // Andere Adresse: unberührt
  assert.equal((await call('/v1/backup/peek', { method: 'POST', headers: { 'cf-connecting-ip': '198.51.100.10' }, body: { code: 'AAAA-AAAA-AAAA-AAAA' } })).status, 404);
});

test('Gleiches Gerät: einmalige Mengen der kostenlosen Stufe gelten je Gerät (auch nach Neuinstallation)', async () => {
  mockMode = 'ok';
  const device = 'android-1234567890abcdef';
  // Konto ohne Gerät verbraucht seine Anproben
  const legacy = await newAccount();
  for (let i = 0; i < 2; i++) assert.equal((await gemini(legacy.token, 'try-on')).status, 200);
  for (let i = 0; i < 3; i++) assert.equal((await gemini(legacy.token, 'shop-photo', `g_dev${i}`)).status, 200);
  assert.equal((await call('/v1/me', { token: legacy.token })).json.user.hasDevice, false);
  // Beim nächsten Abruf meldet die App ihr Gerät.
  const linked = (await call('/v1/me', { token: legacy.token, headers: { 'x-ks-device': device } })).json;
  assert.equal(linked.user.hasDevice, true);
  // Neu installiert: neues Konto, aber Verbrauch vom Gerät.
  const again = await newAccount({ device });
  const me = (await call('/v1/me', { token: again.token })).json;
  assert.equal(me.quotas.find((q) => q.key === 'tryOns').used, 2);
  assert.equal(me.quotas.find((q) => q.key === 'shopPhotos').used, 3);
  assert.equal(me.quotas.find((q) => q.key === 'newItems').used, 3);
  assert.equal((await gemini(again.token, 'try-on')).status, 402);
  assert.equal((await gemini(again.token, 'shop-photo', 'g_devX')).status, 402);
  // Konto gelöscht und neu angelegt: weiterhin kein frisches Kontingent.
  assert.equal((await call('/v1/me', { token: again.token, method: 'DELETE' })).status, 200);
  const third = await newAccount({ device });
  assert.equal((await gemini(third.token, 'try-on')).status, 402);
  // Anderes Gerät: frisch
  const other = await newAccount({ device: 'android-ffffffffffffffff' });
  const fresh = (await call('/v1/me', { token: other.token })).json;
  assert.equal(fresh.quotas.find((q) => q.key === 'tryOns').used, 0);
  // Ungültige Kennung wird ignoriert
  const odd = await newAccount({ device: 'x' });
  assert.equal((await call('/v1/me', { token: odd.token })).json.user.hasDevice, false);
});

test('Viele neue Konten von einer Adresse: ab dem 21. ohne kostenlose KI', async () => {
  mockMode = 'ok';
  const ip = '192.0.2.77';
  let last;
  for (let i = 0; i < 21; i++) last = await newAccount({ ip });
  const me = (await call('/v1/me', { token: last.token })).json;
  assert.equal(me.user.trialExpired, true);
  const blocked = await claude(last.token, 'garment-analysis', 'g_mass1');
  assert.equal(blocked.status, 402);
  assert.equal(blocked.json.error.quota, 'trial');
  // Mit Abo geht es auch dort
  assert.equal((await admin({ userId: last.userId, plan: 'plus' })).status, 200);
  assert.equal((await claude(last.token, 'garment-analysis', 'g_mass1')).status, 200);
  const fresh = await newAccount();
  assert.equal((await call('/v1/me', { token: fresh.token })).json.user.trialExpired, false);
});

test('Claude-Proxy leitet weiter und zählt das Teil', async () => {
  mockMode = 'ok';
  const { token } = await newAccount();
  const res = await claude(token, 'garment-analysis', 'g_a1');
  assert.equal(res.status, 200);
  assert.equal(res.json.id, 'msg');
  assert.equal((await quota(token, 'items')).used, 1);
  // Art fehlt → abgelehnt
  const bad = await call('/v1/anthropic/v1/messages', { token, method: 'POST', body: { model: 'claude-opus-5-5', max_tokens: 10, messages: [] } });
  assert.equal(bad.status, 400);
  // nicht erlaubtes Modell
  const model = await call('/v1/anthropic/v1/messages', { token, method: 'POST', headers: { 'x-ks-kind': 'garment-analysis', 'x-ks-ref': 'g_a1' }, body: { model: 'gpt-x', max_tokens: 10 } });
  assert.equal(model.status, 400);
});

test('Verbindungsanzeige: Probe liest den Upload, Bildaufruf meldet die Rechenzeit beim Dienst', async () => {
  const { token } = await newAccount();
  assert.equal((await call('/v1/net/probe', { method: 'POST', body: 'x'.repeat(1000) })).status, 401);
  const probe = await call('/v1/net/probe', { token, method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x'.repeat(160000) });
  assert.equal(probe.status, 200);
  assert.equal(probe.json.bytes, 160000);
  assert.equal((await call('/v1/net/probe', { token, method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x'.repeat(400000) })).status, 413);
  const res = await worker.fetch('/v1/gemini/v1beta/models/gemini-nano-banana-2.1-image:generateContent', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-ks-kind': 'try-on' },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }, { text: 'x' }] }] }),
  });
  await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('x-ks-upstream-ms') ?? '', /^\d+$/);
  assert.match(res.headers.get('access-control-expose-headers') ?? '', /x-ks-upstream-ms/);
});

test('Schrank voll: Kostenlos nimmt höchstens 40 Teile auf, auf Lebenszeit 50 Aufnahmen', async () => {
  mockMode = 'ok';
  const { token } = await newAccount();
  for (let i = 0; i < 40; i++) assert.equal((await claude(token, 'garment-analysis', `g_full${i}`)).status, 200);
  const full = await claude(token, 'garment-analysis', 'g_full40');
  assert.equal(full.status, 402);
  assert.equal(full.json.error.quota, 'items');
  assert.match(full.json.error.message, /Platz für 40 Teile/);
  // Weitere Analyse eines vorhandenen Teils ist erlaubt
  assert.equal((await claude(token, 'garment-analysis', 'g_full3')).status, 200);
  // Löschen gibt Platz frei
  assert.equal((await call('/v1/garments/g_full0', { token, method: 'DELETE' })).status, 200);
  assert.equal((await claude(token, 'garment-analysis', 'g_full40')).status, 200);
  // Abgleich: alles außer zwei Teilen ist weg
  const sync = await call('/v1/garments/sync', { token, method: 'POST', body: { ids: ['g_full1', 'g_full2'] } });
  assert.equal(sync.json.released, 38);
  assert.equal((await quota(token, 'items')).used, 2);
  // Aussortieren und neu aufnehmen geht nicht endlos: 50 Aufnahmen insgesamt
  for (let i = 41; i < 50; i++) assert.equal((await claude(token, 'garment-analysis', `g_full${i}`)).status, 200, `Aufnahme ${i + 1}`);
  const over = await claude(token, 'garment-analysis', 'g_full50');
  assert.equal(over.status, 402);
  assert.equal(over.json.error.quota, 'newItems');
});

test('Anprobe-Prüfung: festes Textmodell, kostenloser zweiter Versuch zählt nicht als Anprobe, ist aber begrenzt', async () => {
  mockMode = 'ok';
  const { token } = await newAccount();
  const check = (model = 'gemini-3.8-flash', kind = 'try-on-check', gen = {}) =>
    call(`/v1/gemini/v1beta/models/${model}:generateContent`, {
      token,
      method: 'POST',
      headers: { 'x-ks-kind': kind },
      body: {
        contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }, { text: 'x' }] }],
        generationConfig: { maxOutputTokens: 1500, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT' }, ...gen },
      },
    });
  assert.equal((await gemini(token, 'try-on')).status, 200);
  const res = await check();
  assert.equal(res.status, 200);
  assert.match(res.json.candidates[0].content.parts[0].text, /waistband_visible/);
  // Textmodell nur für die Prüfung, Prüfung nur mit diesem Modell, Antwortlänge begrenzt.
  assert.equal((await check('gemini-nano-banana-2.1-image')).status, 400);
  assert.equal((await check('gemini-3.8-flash', 'try-on')).status, 400);
  assert.equal((await check('gemini-3.8-flash', 'try-on-check', { maxOutputTokens: 4000 })).status, 400);
  assert.equal((await gemini(token, 'try-on-redo')).status, 200);
  assert.equal((await quota(token, 'tryOns')).used, 1);
  assert.equal((await gemini(token, 'try-on-redo')).status, 200);
  assert.equal((await gemini(token, 'try-on-redo')).status, 402);
  assert.equal((await gemini(token, 'try-on')).status, 200);
});

test('Kostenlos: 3 Shop-Fotos und 2 Anproben zum Ausprobieren, Pro-Modell nur für Shop-Fotos', async () => {
  mockMode = 'ok';
  const { token } = await newAccount();
  for (let i = 0; i < 3; i++) assert.equal((await gemini(token, 'shop-photo', `g_s${i}`)).status, 200);
  // Zweiter Versuch für dasselbe Teil zählt nicht erneut
  assert.equal((await gemini(token, 'shop-photo', 'g_s0', 'gemini-3-pro-image')).status, 200);
  const fourth = await gemini(token, 'shop-photo', 'g_s3');
  assert.equal(fourth.status, 402);
  assert.equal(fourth.json.error.quota, 'shopPhotos');
  assert.equal((await gemini(token, 'try-on', null, 'gemini-3-pro-image')).status, 400);
  for (let i = 0; i < 2; i++) assert.equal((await gemini(token, 'try-on')).status, 200);
  const third = await gemini(token, 'try-on');
  assert.equal(third.status, 402);
  assert.equal(third.json.error.quota, 'tryOns');
  assert.match(third.json.error.message, /zum Ausprobieren/);
  // KI-Prüfung nur für Teile mit Shop-Foto
  assert.equal((await claude(token, 'studio-check', 'g_s1')).status, 200);
});

test('Shop-Anprobe im Abo: Prüfen höchstens so oft wie Anproben, kein Teil im Schrank', async () => {
  mockMode = 'ok';
  const { token } = await paidAccount('plus', { plan: { storeTrial: true } });
  const itemsBefore = (await quota(token, 'items')).used;
  for (let i = 0; i < 10; i++) assert.equal((await claude(token, 'shop-check', `s_${i}`)).status, 200);
  const over = await claude(token, 'shop-check', 's_10');
  assert.equal(over.status, 402);
  assert.equal(over.json.error.quota, 'tryOns');
  assert.equal((await quota(token, 'items')).used, itemsBefore);
});

test('Anpassen ans Studio-Modell zählt zum Teil, nicht zu den Anproben; Obergrenze je Teil', async () => {
  mockMode = 'ok';
  const { token } = await paidAccount();
  assert.equal((await gemini(token, 'garment-fit')).status, 400); // Teil-ID fehlt
  // Je Anpassung zwei Bilder (angezogen + Maske), Prüfung, ggf. Korrektur, Vorder- und Rückansicht: Obergrenze 30 Aufrufe je Teil.
  for (let i = 0; i < 30; i++) assert.equal((await gemini(token, 'garment-fit', 'g_fit1')).status, 200);
  assert.equal((await gemini(token, 'garment-fit', 'g_fit1')).status, 429);
  assert.equal((await gemini(token, 'garment-fit', 'g_fit1', 'gemini-3-pro-image')).status, 400);
  assert.equal((await quota(token, 'items')).used, 1);
  assert.equal((await quota(token, 'tryOns')).used, 0);
});

test('Gruppenfoto: Erkennen über Claude, Lösen eines Teils zählt zum Teil (höchstens 2 je Teil)', async () => {
  mockMode = 'ok';
  const { token } = await paidAccount();
  assert.equal((await claude(token, 'photo-detect', 'grp_1')).status, 200);
  assert.equal((await gemini(token, 'garment-extract')).status, 400); // Teil-ID fehlt
  assert.equal((await gemini(token, 'garment-extract', 'g_ext1')).status, 200);
  assert.equal((await gemini(token, 'garment-extract', 'g_ext1')).status, 200);
  assert.equal((await gemini(token, 'garment-extract', 'g_ext1')).status, 429);
  assert.equal((await quota(token, 'items')).used, 1);
  assert.equal((await quota(token, 'tryOns')).used, 0);
});

test('Rückansicht des persönlichen Modells: begrenzt, ohne Pro-Modell, zählt nicht als Anprobe', async () => {
  mockMode = 'ok';
  const { token } = await paidAccount();
  assert.equal((await gemini(token, 'avatar-back', undefined, 'gemini-3-pro-image')).status, 400);
  // Plus: 1 Modell-Wechsel im Jahr → höchstens (1 + 1) × 2 Rückansichten.
  for (let i = 0; i < 4; i++) assert.equal((await gemini(token, 'avatar-back')).status, 200);
  assert.equal((await gemini(token, 'avatar-back')).status, 402);
  assert.equal((await quota(token, 'tryOns')).used, 0);
});

test('Fehler beim Anbieter oder kein Bild: Kontingent wird zurückgegeben', async () => {
  const { token } = await newAccount();
  mockMode = 'fail';
  assert.equal((await gemini(token, 'try-on')).status, 500);
  mockMode = 'noimage';
  assert.equal((await gemini(token, 'try-on')).status, 200);
  mockMode = 'ok';
  assert.equal((await quota(token, 'tryOns')).used, 0);
});

test('RevenueCat-Webhook schaltet Plus frei und Ablauf zurück auf Kostenlos', async () => {
  mockMode = 'ok';
  const { token, userId } = await newAccount();
  const hook = (event, auth = WEBHOOK_AUTH) => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: auth }, body: { event } });
  assert.equal((await hook({ type: 'INITIAL_PURCHASE', app_user_id: userId, product_id: 'plus_yearly' }, 'Bearer falsch')).status, 401);
  const t0 = Date.now();
  assert.equal((await hook({ type: 'INITIAL_PURCHASE', app_user_id: userId, product_id: 'plus_yearly', expiration_at_ms: t0 + 86400_000, event_timestamp_ms: t0 })).status, 200);
  let me = await call('/v1/me', { token });
  assert.equal(me.json.user.plan, 'plus');
  assert.equal(me.json.user.billingPeriod, 'year');
  assert.equal((await quota(token, 'items')).limit, 120);
  assert.equal((await quota(token, 'shopPhotos')).limit, null);
  // Stufenwechsel
  await hook({ type: 'PRODUCT_CHANGE', app_user_id: userId, product_id: 'plus_yearly', new_product_id: 'premium_monthly:p1m', expiration_at_ms: t0 + 86400_000, event_timestamp_ms: t0 + 1 });
  me = await call('/v1/me', { token });
  assert.equal(me.json.user.plan, 'premium');
  // Veraltetes Ereignis wird ignoriert
  await hook({ type: 'EXPIRATION', app_user_id: userId, event_timestamp_ms: t0 - 1000 });
  assert.equal((await call('/v1/me', { token })).json.user.plan, 'premium');
  await hook({ type: 'EXPIRATION', app_user_id: userId, event_timestamp_ms: t0 + 2 });
  assert.equal((await call('/v1/me', { token })).json.user.plan, 'free');
});

test('RevenueCat-Webhook: TRANSFER zieht das Abo auf das neue Konto um', async () => {
  mockMode = 'ok';
  const a = await newAccount();
  const b = await newAccount();
  const hook = (event) => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event } });
  const t0 = Date.now();
  await hook({ type: 'INITIAL_PURCHASE', app_user_id: a.userId, product_id: 'premium_yearly', expiration_at_ms: t0 + 86400_000, event_timestamp_ms: t0 });
  assert.equal((await hook({ type: 'TRANSFER', transferred_from: [a.userId], transferred_to: [b.userId], event_timestamp_ms: t0 + 1 })).status, 200);
  const meB = await call('/v1/me', { token: b.token });
  assert.equal(meB.json.user.plan, 'premium');
  assert.equal(meB.json.user.billingPeriod, 'year');
  assert.equal((await call('/v1/me', { token: a.token })).json.user.plan, 'free');
  // Nichts zu übertragen: bleibt ruhig
  assert.equal((await hook({ type: 'TRANSFER', transferred_from: [a.userId], transferred_to: [b.userId], event_timestamp_ms: t0 + 2 })).json.ignored, 'no plan to transfer');
});

test('Wiederherstellungscode überträgt das Konto, altes Gerät wird abgemeldet', async () => {
  const { token, userId } = await newAccount();
  const { json } = await call('/v1/auth/recovery-code', { token, method: 'POST' });
  assert.match(json.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const rec = await call('/v1/auth/recover', { method: 'POST', body: { code: json.code.toLowerCase().replace(/-/g, ' ') } });
  assert.equal(rec.status, 200);
  assert.equal(rec.json.userId, userId);
  assert.equal((await call('/v1/me', { token })).status, 401);
  assert.equal((await call('/v1/me', { token: rec.json.token })).status, 200);
  assert.equal((await call('/v1/auth/recover', { method: 'POST', body: { code: 'AAAA-AAAA-AAAA-AAAA' } })).status, 404);
});

test('Cloud-Sicherung und Konto löschen', async () => {
  const { token } = await paidAccount();
  assert.equal((await call('/v1/backup/state', { token, method: 'PUT', body: { garments: [1, 2] } })).status, 200);
  assert.deepEqual((await call('/v1/backup/state', { token })).json, { garments: [1, 2] });
  assert.equal((await call('/v1/backup/files/g_1.png', { token, method: 'PUT', body: 'PNGDATA', headers: { 'content-type': 'image/png' } })).status, 200);
  assert.deepEqual((await call('/v1/backup/files', { token })).json.files, ['g_1.png']);
  assert.equal((await call('/v1/backup/files/..%2Fx', { token, method: 'PUT', body: 'x' })).status, 400);

  // Meta-Angaben und ETag: GET /v1/backup kennt den Stand, ohne ihn zu laden.
  const meta = (garments) => ({ 'x-ks-backup-meta': JSON.stringify({ v: 1, savedAt: 1, installId: 'i_a', garments, own: garments, outfits: 1, files: 1 }) });
  const put1 = await call('/v1/backup/state', { token, method: 'PUT', body: { n: 1 }, headers: meta(12) });
  assert.equal(put1.status, 200);
  let info = (await call('/v1/backup', { token })).json;
  assert.equal(info.exists, true);
  assert.equal(info.etag, put1.json.etag);
  assert.equal(info.meta.garments, 12);
  assert.equal(info.bytesUsed, 7);
  assert.ok(info.bytesLimit >= 50 * 1024 * 1024);

  // If-Match: veralteter Stand wird abgelehnt, aktueller angenommen; der vorige bleibt als state.prev.json.
  const put2 = await call('/v1/backup/state', { token, method: 'PUT', body: { n: 2 }, headers: { ...meta(12), 'if-match': put1.json.etag } });
  assert.equal(put2.status, 200);
  const stale = await call('/v1/backup/state', { token, method: 'PUT', body: { n: 3 }, headers: { ...meta(12), 'if-match': put1.json.etag } });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.error.type, 'backup_conflict');
  assert.deepEqual((await call('/v1/backup/state', { token })).json, { n: 2 });

  // Leerer Schrank überschreibt keinen vollen – außer ausdrücklich gewollt.
  const empty = await call('/v1/backup/state', { token, method: 'PUT', body: { n: 0 }, headers: meta(0) });
  assert.equal(empty.status, 409);
  assert.equal(empty.json.error.reason, 'empty');
  assert.equal((await call('/v1/backup/state', { token, method: 'PUT', body: { n: 0 }, headers: { ...meta(0), 'x-ks-force': '1' } })).status, 200);
  assert.deepEqual((await call('/v1/backup/state', { token })).json, { n: 0 });

  // Vorschau mit dem Code: zeigt die Sicherung, übernimmt das Konto aber nicht.
  const { json: rc } = await call('/v1/auth/recovery-code', { token, method: 'POST' });
  const peek = await call('/v1/backup/peek', { method: 'POST', body: { code: rc.code } });
  assert.equal(peek.status, 200);
  assert.equal(peek.json.exists, true);
  // Nur, was die Vorschau braucht
  assert.deepEqual(Object.keys(peek.json).sort(), ['exists', 'meta']);
  assert.deepEqual(Object.keys(peek.json.meta).sort(), ['garments', 'outfits', 'savedAt']);
  assert.equal(peek.json.meta.garments, 0);
  assert.equal((await call('/v1/me', { token })).status, 200);
  assert.equal((await call('/v1/backup/peek', { method: 'POST', body: { code: 'AAAA-AAAA-AAAA-AAAA' } })).status, 404);

  // Einzelne Datei löschen, Speicher wird frei.
  assert.equal((await call('/v1/backup/files/g_1.png', { token, method: 'DELETE' })).status, 200);
  assert.deepEqual((await call('/v1/backup/files', { token })).json.files, []);
  assert.equal((await call('/v1/backup', { token })).json.bytesUsed, 0);

  // Speicherlimit: Plus = 50 MB + 4 MB × 120 Teile = 530 MB. Ohne große Uploads: Zähler direkt füllen.
  const userId = (await call('/v1/me', { token })).json.user.id;
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'kleiderschrank', '--local', '--persist-to', PERSIST, '--command',
    `INSERT INTO backup_files (user_id, name, bytes) VALUES ('${userId}', 'big.png', ${530 * 1024 * 1024 - 3})`], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
  const full = await call('/v1/backup/files/g_2.png', { token, method: 'PUT', body: 'PNGDATA', headers: { 'content-type': 'image/png' } });
  assert.equal(full.status, 413);
  assert.equal(full.json.error.type, 'backup_full');
  assert.equal((await call('/v1/backup/files/g_2.png', { token, method: 'PUT', body: 'PN', headers: { 'content-type': 'image/png' } })).status, 200);

  // Ganze Sicherung löschen.
  assert.equal((await call('/v1/backup', { token, method: 'DELETE' })).status, 200);
  info = (await call('/v1/backup', { token })).json;
  assert.equal(info.exists, false);
  assert.equal(info.bytesUsed, 0);
  assert.equal((await call('/v1/backup/state', { token })).status, 404);

  // Konto löschen räumt auch die Speicher-Zähler ab.
  assert.equal((await call('/v1/backup/files/g_3.png', { token, method: 'PUT', body: 'PNGDATA', headers: { 'content-type': 'image/png' } })).status, 200);
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  assert.equal((await call('/v1/me', { token })).status, 401);
  const left = execFileSync('npx', ['wrangler', 'd1', 'execute', 'kleiderschrank', '--local', '--persist-to', PERSIST, '--json', '--command',
    `SELECT COUNT(*) AS n FROM backup_files WHERE user_id = '${userId}'`], { env: { ...process.env, CI: '1' } }).toString();
  assert.equal(JSON.parse(left)[0].results[0].n, 0);
});

test('Admin kann eine Stufe von Hand setzen (Tester)', async () => {
  const { token, userId } = await newAccount();
  const set = (auth) => call('/v1/admin/plan', { method: 'POST', headers: { authorization: auth }, body: { userId, plan: 'premium' } });
  assert.equal((await set('Bearer falsch')).status, 401);
  assert.equal((await set('Bearer admin-test')).status, 200);
  const me = await call('/v1/me', { token });
  assert.equal(me.json.user.plan, 'premium');
  assert.equal(me.json.user.planExpiresAt, null);
});

test('Browser-Erweiterung: koppeln, senden, abholen, entkoppeln', async () => {
  const { token } = await newAccount();
  // Ohne Kopplung kein Senden; App-Token gilt nicht für den Eingang
  assert.equal((await call('/v1/inbox', { method: 'POST', body: { imageBase64: 'AAAA' } })).status, 401);
  assert.equal((await call('/v1/inbox', { token, method: 'POST', body: { imageBase64: 'AAAA' } })).status, 401);

  const pc = await call('/v1/extension/pair-code', { token, method: 'POST' });
  assert.equal(pc.status, 201);
  assert.match(pc.json.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await call('/v1/extension/pair', { method: 'POST', body: { code: 'AAAA-BBBB' } })).status, 404);
  const paired = await call('/v1/extension/pair', { method: 'POST', body: { code: pc.json.code.toLowerCase() } });
  assert.equal(paired.status, 201);
  const ext = paired.json.token;
  assert.match(ext, /^kx_/);
  // Code ist nur einmal gültig
  assert.equal((await call('/v1/extension/pair', { method: 'POST', body: { code: pc.json.code } })).status, 404);
  // Erweiterungs-Token darf nichts anderes
  assert.equal((await call('/v1/me', { token: ext })).status, 401);
  assert.equal((await call('/v1/inbox', { token: ext })).status, 401);

  const product = { name: 'Oversized Blazer', brand: 'H&M', url: 'https://www2.hm.com/x', fit: { cut: 'oversized', modelHeightCm: 178, modelSize: 'S' } };
  const sent = await call('/v1/inbox', { token: ext, method: 'POST', body: { imageBase64: Buffer.from('bild').toString('base64'), mimeType: 'image/jpeg', product } });
  assert.equal(sent.status, 201);
  assert.equal((await call('/v1/inbox', { token: ext, method: 'POST', body: { imageBase64: 'AAAA', mimeType: 'text/html' } })).status, 400);
  assert.equal((await call('/v1/inbox', { token: ext, method: 'POST', body: { imageUrl: 'http://example.com/a.jpg' } })).status, 400);
  // Zu großes Bild ohne content-length (chunked): Abbruch beim Lesen statt alles in den Speicher
  assert.equal((await call('/v1/inbox', { token: ext, method: 'POST', body: { imageUrl: `http://127.0.0.1:${IMAGE_PORT}/img/huge.png` } })).status, 413);

  const list = await call('/v1/inbox', { token });
  assert.equal(list.status, 200);
  assert.equal(list.json.items.length, 1);
  assert.deepEqual(list.json.items[0].product, product);
  const id = list.json.items[0].id;
  const img = await worker.fetch(`/v1/inbox/${id}/image`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.equal(await img.text(), 'bild');

  // Andere Konten sehen nichts
  const other = await newAccount();
  assert.equal((await call('/v1/inbox', { token: other.token })).json.items.length, 0);
  assert.equal((await worker.fetch(`/v1/inbox/${id}/image`, { headers: { authorization: `Bearer ${other.token}` } })).status, 404);

  assert.equal((await call(`/v1/inbox/${id}`, { token, method: 'DELETE' })).status, 200);
  assert.equal((await call('/v1/inbox', { token })).json.items.length, 0);

  assert.equal((await call('/v1/extension', { token })).json.paired, 1);
  assert.equal((await call('/v1/extension', { token, method: 'DELETE' })).status, 200);
  assert.equal((await call('/v1/inbox', { token: ext, method: 'POST', body: { imageBase64: 'AAAA' } })).status, 401);
});

// ---------------------------------------------------------------------------
// Kostenschutz (guard.ts)

const guardAdmin = (method, body) => call('/v1/admin/guard', { method, headers: { authorization: 'Bearer admin-test' }, body });
const claudeBody = (token, kind, ref, body, headers = {}) =>
  call('/v1/anthropic/v1/messages', { token, method: 'POST', headers: { 'x-ks-kind': kind, ...(ref ? { 'x-ks-ref': ref } : {}), ...headers }, body });
const geminiBody = (token, kind, ref, body, model = 'gemini-nano-banana-2.1-image') =>
  call(`/v1/gemini/v1beta/models/${model}:generateContent`, { token, method: 'POST', headers: { 'x-ks-kind': kind, ...(ref ? { 'x-ks-ref': ref } : {}) }, body });
const img = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } };
const inline = { inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } };

test('Kostenschutz: nur erlaubte Anfragen (keine Server-Werkzeuge, Ausgabe begrenzt, keine Fremd-URLs, passende Art)', async () => {
  mockMode = 'ok';
  const { token } = await paidAccount();
  const base = { model: 'claude-opus-5-5', max_tokens: 1000, messages: [{ role: 'user', content: 'x' }] };
  const bad = [
    { ...base, tools: [{ type: 'web_search_20250305', name: 'web_search' }] },
    { ...base, max_tokens: 9000 },
    { ...base, service_tier: 'priority' },
    { ...base, mcp_servers: [{ type: 'url', url: 'https://x.test' }] },
    { ...base, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'url', url: 'https://x.test/a.jpg' } }] }] },
    { ...base, messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'AAAA' } }] }] },
    { ...base, messages: [{ role: 'user', content: Array(13).fill(img) }] },
    { ...base, messages: [{ role: 'user', content: 'x'.repeat(200_001) }] },
    { ...base, output_config: { effort: 'low', task_budget: 1 } },
  ];
  for (const body of bad) {
    const res = await claudeBody(token, 'garment-analysis', 'g_val1', body);
    assert.equal(res.status, 400, JSON.stringify(res.json));
  }
  // Eigene Werkzeuge und erlaubte Felder gehen durch
  const ok = await claudeBody(token, 'garment-analysis', 'g_val1', { ...base, output_config: { effort: 'low' }, tools: [{ name: 'x', input_schema: { type: 'object' } }], messages: [{ role: 'user', content: [img, { type: 'text', text: 'x' }] }] });
  assert.equal(ok.status, 200);
  // Bild-Arten nicht über Claude und umgekehrt
  assert.equal((await claude(token, 'garment-fit', 'g_val1')).status, 400);
  assert.equal((await gemini(token, 'garment-analysis', 'g_val1')).status, 400);

  const gBase = { contents: [{ parts: [inline, { text: 'x' }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:4' } } };
  const gBad = [
    { ...gBase, tools: [{ google_search: {} }] },
    { ...gBase, generationConfig: { ...gBase.generationConfig, candidateCount: 4 } },
    { ...gBase, generationConfig: { ...gBase.generationConfig, imageConfig: { imageSize: '4K' } } },
    { ...gBase, generationConfig: { ...gBase.generationConfig, maxOutputTokens: 60000 } },
    { ...gBase, cachedContent: 'cachedContents/x' },
    { contents: [{ parts: [{ fileData: { fileUri: 'https://x.test/a.jpg' } }] }] },
    { contents: [{ parts: Array(13).fill(inline) }] },
  ];
  for (const body of gBad) {
    const res = await geminiBody(token, 'garment-fit', 'g_val1', body);
    assert.equal(res.status, 400, JSON.stringify(res.json));
  }
  assert.equal((await geminiBody(token, 'garment-fit', 'g_val1', gBase)).status, 200);
  // Abgelehnte Anfragen landen als Auffälligkeit im Protokoll
  const status = await guardAdmin('GET');
  assert.ok(status.json.events.some((e) => e.type === 'rejected' && /server_tool/.test(e.detail)));
});

test('Kostenschutz: Verwaltung nur mit Admin-Token, unbekannte Werte abgelehnt', async () => {
  assert.equal((await call('/v1/admin/guard')).status, 401);
  assert.equal((await call('/v1/admin/guard', { headers: { authorization: 'Bearer falsch' } })).status, 401);
  assert.equal((await guardAdmin('POST', { gibtsNicht: 1 })).status, 400);
  const res = await guardAdmin('GET');
  assert.equal(res.status, 200);
  assert.ok(res.json.config.devAccounts.includes('u_dev_from_env'));
  assert.equal(typeof res.json.today.globalUsd, 'number');
  assert.ok(res.json.today.globalUsd > 0);
});

test('Kostenschutz: Tagesdeckel je Konto, Entwickler-Konten ausgenommen, Override „enabled: false“', async () => {
  mockMode = 'ok';
  try {
    assert.equal((await guardAdmin('POST', { userDayUsd: { free: 0.05 } })).status, 200);
    const { token, userId } = await newAccount();
    let blocked;
    for (let i = 0; i < 15 && !blocked; i++) {
      const res = await claude(token, 'garment-analysis', `g_cap${i}`);
      if (res.status !== 200) blocked = res;
    }
    assert.ok(blocked, 'Deckel greift');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.error.reason, 'userDay');
    assert.equal(blocked.json.error.guard, true);
    // Ein abgelehnter Aufruf verbraucht kein Kontingent
    const used = (await quota(token, 'newItems')).used;
    assert.equal((await claude(token, 'garment-analysis', 'g_capX')).status, 429);
    assert.equal((await quota(token, 'newItems')).used, used);
    // Entwickler-Konto (zur Laufzeit eingetragen): eigener, hoher Deckel
    assert.equal((await guardAdmin('POST', { devAccounts: [userId] })).status, 200);
    assert.equal((await claude(token, 'garment-analysis', 'g_capX')).status, 200);
    assert.equal((await guardAdmin('POST', { devAccounts: null })).status, 200);
    assert.equal((await claude(token, 'garment-analysis', 'g_capY')).status, 429);
    // Notfall-Override: Deckel aus
    assert.equal((await guardAdmin('POST', { enabled: false })).status, 200);
    assert.equal((await claude(token, 'garment-analysis', 'g_capY')).status, 200);
    const status = await guardAdmin('GET');
    assert.ok(status.json.topUsersToday.some((u) => u.userId === userId && u.usd > 0.02));
    assert.ok(status.json.events.some((e) => e.type === 'cap_userDay' && e.user_id === userId));
  } finally {
    await guardAdmin('DELETE');
  }
});

test('Kostenschutz: Kostenkonto = Startguthaben + Anteil am Nettoerlös, Kaufmeldungen nur einmal gebucht', async () => {
  mockMode = 'ok';
  try {
    assert.equal((await guardAdmin('POST', { trialLifetimeUsd: 0.05, freeLifetimeUsd: 0.05, creditShare: 0.5 })).status, 200);
    const { token, userId } = await newAccount();
    let blocked;
    for (let i = 0; i < 15 && !blocked; i++) {
      const res = await claude(token, 'garment-analysis', `g_cr${i}`);
      if (res.status !== 200) blocked = res;
    }
    assert.ok(blocked, 'Kostenkonto greift');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.error.reason, 'creditTrial');
    // Kauf: 10 $ − 16 % Steuer − 15 % Provision = 6,90 $ netto, davon 50 % fürs Kostenkonto
    const event = { id: 'evt_credit_1', type: 'INITIAL_PURCHASE', app_user_id: userId, product_id: 'plus_monthly', price: 10, tax_percentage: 0.16, commission_percentage: 0.15, expiration_at_ms: Date.now() + 30 * 86400_000, event_timestamp_ms: Date.now() };
    const hook = () => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event } });
    assert.equal((await hook()).status, 200);
    assert.equal((await hook()).status, 200); // doppelt zugestellt
    assert.equal((await claude(token, 'garment-analysis', 'g_crP')).status, 200);
    let st = await call(`/v1/admin/guard?user=${userId}`, { headers: ADMIN });
    assert.ok(Math.abs(st.json.account.earnedUsd - 6.9) < 1e-9, JSON.stringify(st.json.account));
    assert.ok(Math.abs(st.json.account.limitUsd - 3.5) < 1e-9);
    assert.ok(st.json.account.spentUsd > 0);
    // Erstattung bucht zurück; von Hand aufstocken geht über /v1/admin/plan
    await call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event: { ...event, id: 'evt_credit_2', type: 'CANCELLATION', price: -10 } } });
    assert.equal((await call('/v1/admin/plan', { method: 'POST', headers: ADMIN, body: { userId, plan: 'plus', period: 'month', creditUsd: 1 } })).status, 200);
    st = await call(`/v1/admin/guard?user=${userId}`, { headers: ADMIN });
    assert.ok(Math.abs(st.json.account.earnedUsd - 1) < 1e-9, JSON.stringify(st.json.account));
    // Mindestwert: ein Abrechnungszeitraum des aktuellen Abos (falls die Kaufmeldung fehlt)
    assert.ok(st.json.account.limitUsd > 0.05 + 0.5 * 4);
  } finally {
    await guardAdmin('DELETE');
  }
});

test('Kostenschutz: Anfragebremse je Konto und je IP-Adresse', async () => {
  mockMode = 'ok';
  try {
    await guardAdmin('POST', { userPerMinute: 3 });
    const { token } = await newAccount();
    for (let i = 0; i < 3; i++) {
      const r = await claude(token, 'garment-analysis', 'g_rate1');
      assert.equal(r.status, 200, JSON.stringify(r.json));
    }
    const res = await claude(token, 'garment-analysis', 'g_rate1');
    assert.equal(res.status, 429);
    assert.equal(res.json.error.reason, 'user_minute');
    // Zwei Konten hinter derselben Adresse teilen sich die IP-Grenze
    await guardAdmin('POST', { userPerMinute: null, ipPerMinute: 4 });
    const a = await newAccount();
    const b = await newAccount();
    const viaIp = (t, ref) => claudeBody(t, 'garment-analysis', ref, { model: 'claude-opus-5-5', max_tokens: 100, messages: [{ role: 'user', content: 'x' }] }, { 'cf-connecting-ip': '203.0.113.9' });
    for (const [t, ref] of [[a.token, 'g_ip1'], [a.token, 'g_ip1'], [b.token, 'g_ip2'], [b.token, 'g_ip2']]) assert.equal((await viaIp(t, ref)).status, 200);
    const ip = await viaIp(b.token, 'g_ip2');
    assert.equal(ip.status, 429);
    assert.equal(ip.json.error.reason, 'ip_minute');
  } finally {
    await guardAdmin('DELETE');
  }
});

test('Kostenschutz: Notbremse (globaler Tagesdeckel) mit Warnung, Not-Aus mit Ausnahme für Entwickler', async () => {
  mockMode = 'ok';
  const { token, userId } = await newAccount();
  try {
    const before = (await guardAdmin('GET')).json.today.globalUsd;
    await guardAdmin('POST', { globalDayUsd: before + 0.001 });
    const res = await claude(token, 'garment-analysis', 'g_glob1');
    assert.equal(res.status, 429);
    assert.equal(res.json.error.reason, 'global');
    const events = (await guardAdmin('GET')).json.events;
    assert.ok(events.some((e) => e.type === 'alert' && /Notbremse/.test(e.detail)));
    // Not-Aus: alle stehen, Entwickler-Konten laufen weiter
    await guardAdmin('POST', { globalDayUsd: null, paused: true, devAccounts: [userId] });
    const other = await newAccount();
    const paused = await claude(other.token, 'garment-analysis', 'g_glob2');
    assert.equal(paused.status, 429);
    assert.equal(paused.json.error.reason, 'paused');
    assert.equal((await claude(token, 'garment-analysis', 'g_glob1')).status, 200);
  } finally {
    await guardAdmin('DELETE');
  }
  assert.equal((await claude(token, 'garment-analysis', 'g_glob3')).status, 200);
});

test('Kostenschutz: Bild-KI ohne Bild gibt das Kontingent nur begrenzt oft zurück', async () => {
  const { token } = await newAccount();
  try {
    await guardAdmin('POST', { refundsPerDay: 1 });
    mockMode = 'noimage';
    assert.equal((await gemini(token, 'try-on')).status, 200);
    assert.equal((await quota(token, 'tryOns')).used, 0);
    assert.equal((await gemini(token, 'try-on')).status, 200);
    assert.equal((await quota(token, 'tryOns')).used, 1);
  } finally {
    mockMode = 'ok';
    await guardAdmin('DELETE');
  }
});

test('Kostenschutz: massenhaft neue Konten von einer Adresse werden abgelehnt', async () => {
  try {
    await guardAdmin('POST', { signupsPerIpDay: 2 });
    const ip = '198.51.100.77';
    await newAccount({ ip });
    await newAccount({ ip });
    const res = await call('/v1/auth/anonymous', { method: 'POST', headers: { 'cf-connecting-ip': ip } });
    assert.equal(res.status, 429);
  } finally {
    await guardAdmin('DELETE');
  }
});

test('Neupreis-Suche: einmal je Marke + Art für alle Konten, ohne Marke abgelehnt', async () => {
  const a = await paidAccount();
  const b = await paidAccount();
  const item = { brand: 'Tommy Hilfiger', category: 'tops', subcategory: 'Hemd', gender: 'men', name: 'Blaues Hemd', ref: 'g_price1' };
  const first = await call('/v1/prices/lookup', { token: a.token, method: 'POST', body: item });
  assert.equal(first.status, 200);
  assert.equal(first.json.price, 80);
  assert.equal(first.json.source, 'https://www.zalando.de/hemd');
  assert.equal(first.json.cached, false);
  const before = priceSearches;
  const second = await call('/v1/prices/lookup', { token: b.token, method: 'POST', body: { ...item, brand: 'tommy  HILFIGER', name: 'Weißes Hemd' } });
  assert.equal(second.json.price, 80);
  assert.equal(second.json.cached, true);
  assert.equal(priceSearches, before);
  assert.equal((await call('/v1/prices/lookup', { token: a.token, method: 'POST', body: { ...item, brand: '' } })).status, 400);
  assert.equal((await call('/v1/prices/lookup', { method: 'POST', body: item })).status, 401);
});

// ── Marktplatz ─────────────────────────────────────────────────────────────────

const ADMIN = { authorization: 'Bearer admin-test' };
const HOUR = 3_600_000;

async function grant(userId, plan = 'plus') {
  const r = await call('/v1/admin/plan', { method: 'POST', headers: ADMIN, body: { userId, plan } });
  assert.equal(r.status, 200);
}

async function stripeEvent(type, object) {
  const payload = JSON.stringify({ type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_test').update(`${t}.${payload}`).digest('hex');
  const res = await worker.fetch('/v1/webhooks/stripe', { method: 'POST', headers: { 'stripe-signature': `t=${t},v1=${sig}` }, body: payload });
  return res.status;
}

async function putPhoto(path, token) {
  const res = await worker.fetch(path, { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, body: new Uint8Array(500).fill(7) });
  return res.status;
}

const TRAITS = {
  category: 'tops',
  subcategory: 'T-Shirt',
  name: 'Weißes T-Shirt',
  colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }],
  styleTags: ['sportlich'],
  formality: 2,
  size: 'M',
  brand: 'Nike',
  condition: 'very_good',
};

async function publishedListing(seller, priceCents = 2500) {
  const created = await call('/v1/market/listings', { token: seller.token, method: 'POST', body: { title: 'Weißes Nike-Shirt', priceCents, shippingCents: 500, traits: TRAITS } });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const id = created.json.listing.id;
  for (const n of [0, 1, 2, 3]) assert.equal(await putPhoto(`/v1/market/listings/${id}/photos/${n}`, seller.token), 200);
  const pub = await call(`/v1/market/listings/${id}/publish`, { token: seller.token, method: 'POST' });
  assert.equal(pub.status, 200, JSON.stringify(pub.json));
  return id;
}

/** Kauf bis „bezahlt“. */
async function paidOrder(buyer, listingId) {
  const buy = await call(`/v1/market/listings/${listingId}/buy`, { token: buyer.token, method: 'POST' });
  assert.equal(buy.status, 201, JSON.stringify(buy.json));
  assert.equal(await stripeEvent('checkout.session.completed', { id: `cs_${buy.json.orderId}`, payment_status: 'paid', payment_intent: `pi_${buy.json.orderId}` }), 200);
  return buy.json.orderId;
}

const act = (who, orderId, action, body) => call(`/v1/market/orders/${orderId}/${action}`, { token: who.token, method: 'POST', body: body ?? {} });
const runJobs = (now) => call('/v1/admin/market/run', { method: 'POST', headers: ADMIN, body: { now } });
const orderStatus = async (who, id) => (await call(`/v1/market/orders/${id}`, { token: who.token })).json.order.status;

test('Marktplatz: Abo-Pflicht, Pflichtfotos, Kauf mit Treuhand und Auszahlung nach Freigabe', async () => {
  const seller = await newAccount();
  const buyer = await newAccount();
  const free = await newAccount();

  const status = await call('/v1/market/status', { token: free.token });
  assert.equal(status.json.enabled, true);
  assert.equal(status.json.canTrade, false);
  const denied = await call('/v1/market/listings', { token: free.token, method: 'POST', body: { title: 'Shirt', priceCents: 1000, shippingCents: 0, traits: TRAITS } });
  assert.equal(denied.status, 403);
  assert.equal(denied.json.error.type, 'market_subscription');

  await grant(seller.userId);
  await grant(buyer.userId);

  // Ohne echte Fotos keine Veröffentlichung
  const draft = await call('/v1/market/listings', { token: seller.token, method: 'POST', body: { title: 'Shirt', priceCents: 1000, shippingCents: 0, traits: TRAITS } });
  assert.equal((await call(`/v1/market/listings/${draft.json.listing.id}/publish`, { token: seller.token, method: 'POST' })).json.error.type, 'photos_missing');
  // Kontaktdaten in der Beschreibung werden abgelehnt
  const sneaky = await call('/v1/market/listings', { token: seller.token, method: 'POST', body: { title: 'Shirt', description: 'Zahl per PayPal', priceCents: 1000, shippingCents: 0, traits: TRAITS } });
  assert.equal(sneaky.json.error.type, 'contact_info');

  const listingId = await publishedListing(seller);
  const feed = await call('/v1/market/listings', { token: buyer.token });
  assert.ok(feed.json.listings.some((l) => l.id === listingId));
  assert.equal(feed.json.listings.find((l) => l.id === listingId).traits.brand, 'Nike');
  assert.ok(!(await call('/v1/market/listings', { token: seller.token })).json.listings.some((l) => l.id === listingId));

  // Kaufen: reserviert, zweiter Kauf scheitert, falsche Webhook-Signatur wird abgelehnt
  const buy = await call(`/v1/market/listings/${listingId}/buy`, { token: buyer.token, method: 'POST' });
  assert.equal(buy.json.checkoutUrl, 'https://checkout.stripe.test/pay');
  assert.equal((await call(`/v1/market/listings/${listingId}/buy`, { token: buyer.token, method: 'POST' })).status, 409);
  const bad = await worker.fetch('/v1/webhooks/stripe', { method: 'POST', headers: { 'stripe-signature': 't=1,v1=00' }, body: '{}' });
  assert.equal(bad.status, 401);
  const orderId = buy.json.orderId;
  assert.equal(await stripeEvent('checkout.session.completed', { id: `cs_${orderId}`, payment_status: 'paid', payment_intent: 'pi_1' }), 200);
  assert.equal(await orderStatus(buyer, orderId), 'paid');

  // Chat ohne Kontaktdaten
  assert.equal((await call(`/v1/market/orders/${orderId}/messages`, { token: buyer.token, method: 'POST', body: { text: 'Meine IBAN: DE89 3704 0044 0532 0130 00' } })).json.error.type, 'contact_info');
  const msgs = await call(`/v1/market/orders/${orderId}/messages`, { token: seller.token, method: 'POST', body: { text: 'Geht morgen raus!' } });
  assert.equal(msgs.json.messages.length, 1);

  // Nur der Verkäufer versendet, nur mit Sendungsnummer
  assert.equal((await act(buyer, orderId, 'ship', { tracking: '00340434' })).status, 409);
  assert.equal((await act(seller, orderId, 'ship', {})).status, 400);
  assert.equal((await act(seller, orderId, 'ship', { tracking: '00340434161094' })).json.order.status, 'shipped');
  assert.equal((await act(buyer, orderId, 'accept')).json.order.status, 'released');

  // Auszahlung erst mit eingerichtetem Verkäuferkonto und erst 24 h nach Freigabe
  assert.equal((await runJobs(Date.now() + 2 * HOUR)).json.changed, 0);
  await runJobs(Date.now() + 25 * HOUR);
  assert.equal(await orderStatus(seller, orderId), 'released');
  const onboard = await call('/v1/market/seller/onboard', { token: seller.token, method: 'POST' });
  assert.equal(onboard.json.url, 'https://connect.stripe.test/onboard');
  assert.equal((await call('/v1/market/seller/refresh', { token: seller.token, method: 'POST' })).json.payoutsEnabled, true);
  await runJobs(Date.now() + 25 * HOUR);
  assert.equal(await orderStatus(seller, orderId), 'paid_out');
  const t = stripeCalls.filter((c) => c.path === '/v1/transfers').at(-1);
  // 25 € + 5 € Versand − (2,50 € + 0,50 €)
  assert.equal(t.form.amount, '2700');
  assert.equal((await call('/v1/market/me', { token: seller.token })).json.listings.find((l) => l.id === listingId).status, 'sold');
  assert.equal((await call(`/v1/market/listings/${listingId}`, { token: buyer.token })).json.seller.completedSales, 1);
});

test('Marktplatz: Reklamation mit Fotos, Schweigen des Verkäufers, Preisnachlass', async () => {
  const seller = await newAccount();
  const buyer = await newAccount();
  await grant(seller.userId);
  await grant(buyer.userId);
  const orderId = await paidOrder(buyer, await publishedListing(seller, 4000));
  await act(seller, orderId, 'ship', { tracking: 'JJD000390007' });

  assert.equal((await act(buyer, orderId, 'claim', { reason: 'damaged', text: 'Loch im Ärmel' })).json.error.type, 'photos_missing');
  for (const n of [1, 2]) assert.equal(await putPhoto(`/v1/market/orders/${orderId}/claim_photos/${n}`, buyer.token), 200);
  assert.equal((await act(buyer, orderId, 'claim', { reason: 'damaged', text: 'Loch im Ärmel' })).json.order.status, 'claimed');

  // 48 Stunden keine Antwort = anerkannt
  await runJobs(Date.now() + 49 * HOUR);
  assert.equal(await orderStatus(seller, orderId), 'claim_valid');
  assert.equal((await act(seller, orderId, 'offer_discount', { percent: 95 })).status, 400);
  assert.equal((await act(seller, orderId, 'offer_discount', { percent: 25 })).json.order.status, 'offer_discount');
  const accepted = await act(buyer, orderId, 'discount_accept');
  assert.equal(accepted.json.order.status, 'released');
  assert.equal(accepted.json.order.refundedCents, 1000);
  assert.equal(accepted.json.order.payoutCents, 3000 + 500 - 350);
  assert.equal(stripeCalls.filter((c) => c.path === '/v1/refunds').at(-1).form.amount, '1000');
});

test('Marktplatz: Widerspruch, Rücknahme und Fristen', async () => {
  const seller = await newAccount();
  const buyer = await newAccount();
  await grant(seller.userId);
  await grant(buyer.userId);

  // Nicht versendet: nach 5 Tagen storniert und voll erstattet, Inserat wieder aktiv
  const l1 = await publishedListing(seller, 1500);
  const o1 = await paidOrder(buyer, l1);
  await runJobs(Date.now() + 5 * 24 * HOUR + 1000);
  assert.equal(await orderStatus(buyer, o1), 'cancelled');
  assert.equal(stripeCalls.filter((c) => c.path === '/v1/refunds').at(-1).form.amount, '2000');
  assert.equal((await call(`/v1/market/listings/${l1}`, { token: buyer.token })).json.listing.status, 'active');

  // Widerspruch → Support gibt Käufer recht → Rücknahme → Erstattung nach Bestätigung
  const o2 = await paidOrder(buyer, l1);
  await act(seller, o2, 'ship', { tracking: 'JJD000390008' });
  await act(buyer, o2, 'claim', { reason: 'not_arrived', text: 'Paket nie angekommen' });
  assert.equal((await act(seller, o2, 'claim_dispute', { note: 'Laut DHL zugestellt' })).json.order.status, 'disputed');
  const cases = await call('/v1/admin/market/claims', { headers: ADMIN });
  assert.ok(cases.json.cases.some((c) => c.id === o2));
  assert.equal((await call(`/v1/admin/market/claims/${o2}`, { method: 'POST', headers: ADMIN, body: { valid: true } })).status, 200);
  await act(seller, o2, 'offer_return');
  await act(buyer, o2, 'return_ship', { tracking: 'JJD000390009' });
  assert.equal((await act(seller, o2, 'return_received')).json.order.status, 'refunded');
  const report = await call(`/v1/admin/market/orders/${o2}/report`, { headers: ADMIN });
  assert.ok(report.json.events.length >= 6);
});

test('Marktplatz: Sofortsperre bei Betrug erstattet offene Verkäufe und sperrt das Gerät', async () => {
  const seller = await newAccount({ device: 'scammer-device-1' });
  const buyer = await newAccount();
  await grant(seller.userId);
  await grant(buyer.userId);
  const o = await paidOrder(buyer, await publishedListing(seller, 3000));
  await act(seller, o, 'ship', { tracking: 'BRICK0000001' });

  assert.equal((await call('/v1/admin/market/ban', { method: 'POST', headers: ADMIN, body: { userId: seller.userId, reason: 'Ziegelstein statt Pullover' } })).json.refunded, 1);
  assert.equal(await orderStatus(buyer, o), 'refunded');
  const again = await call('/v1/market/listings', { token: seller.token, method: 'POST', body: { title: 'Shirt', priceCents: 1000, shippingCents: 0, traits: TRAITS } });
  assert.equal(again.json.error.type, 'market_banned');

  // Neues Konto auf demselben Gerät ist ebenfalls gesperrt
  const second = await newAccount({ device: 'scammer-device-1' });
  await grant(second.userId);
  assert.equal((await call('/v1/market/status', { token: second.token })).json.denial, 'banned');
});

test('Bestellmails: Adresse, Auslesen, Eingang, Grenzen, Konto löschen, Funktion aus', async () => {
  mockMode = 'ok';
  const { token, userId } = await paidAccount();
  const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
  const ingest = async (to, raw, from = 'anna@example.com') => {
    const res = await worker.fetch(`/v1/admin/mail/ingest?to=${encodeURIComponent(to)}`, {
      method: 'POST',
      body: raw,
      headers: { authorization: 'Bearer admin-test', 'x-mail-from': from, 'content-type': 'message/rfc822' },
    });
    return { status: res.status, json: await res.json() };
  };
  const mailItems = async () => (await call('/v1/inbox', { token })).json.items.filter((i) => i.source === 'mail');

  // Status ohne Adresse, dann anlegen
  assert.deepEqual((await call('/v1/mail', { token })).json, { enabled: true, address: null, recent: [] });
  const created = await call('/v1/mail/address', { token, method: 'POST' });
  assert.equal(created.status, 201);
  const address = created.json.address;
  assert.match(address, /^schrank-[a-hjkmnp-z2-9]{8}@mail\.test$/);
  assert.equal((await call('/v1/mail', { token })).json.address, address);

  // Testeingang nur mit Admin-Token
  assert.equal((await worker.fetch(`/v1/admin/mail/ingest?to=${address}`, { method: 'POST', body: 'x', headers: { authorization: 'Bearer falsch' } })).status, 401);
  // Unbekannte Adresse bzw. fremde Domain
  assert.equal((await ingest('schrank-aaaaaaaa@mail.test', fixture('zalando.eml'))).json.status, 'unknown');
  assert.equal((await ingest(address.replace('mail.test', 'other.test'), fixture('zalando.eml'))).json.status, 'unknown');

  // Zalando-ähnlich (quoted-printable): drei Teile mit Bild, Logo/Pixel/Social/Empfehlung nicht
  const z = await ingest(address.toUpperCase(), fixture('zalando.eml'));
  assert.equal(z.status, 200);
  assert.deepEqual(z.json, { status: 'ok', items: 3, skipped: 0, shop: 'Zalando' });
  assert.equal(mailCalls, 1);
  // Persönliche Angaben gehen nicht an die KI; Bilder und Links nur als Nummern
  assert.ok(!lastMailText.includes('anna.beispiel@example.com'));
  assert.ok(!lastMailText.includes('170 1234567'));
  assert.ok(!lastMailText.includes('DE89'));
  assert.ok(!lastMailText.includes('http'));
  assert.ok(!lastMailText.includes('color:red'));
  let items = await mailItems();
  assert.equal(items.length, 3);
  const pullover = items.find((i) => i.product.name.startsWith('Feinstrick'));
  assert.deepEqual(pullover.product, {
    name: 'Feinstrick-Pullover mit V-Ausschnitt',
    brand: 'Esprit',
    url: 'https://shop.example/p/pullover-123',
    price: 39.99,
    currency: 'EUR',
    colors: ['Dunkelgrau'],
    size: 'M',
    quantity: 1,
    shop: 'Zalando',
    orderedAt: '2026-11-28',
  });
  assert.ok(pullover.batch);
  const img = await worker.fetch(`/v1/inbox/${pullover.id}/image`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.ok((await img.arrayBuffer()).byteLength > 1000);
  // Dieselbe Mail noch einmal: nichts doppelt
  assert.deepEqual((await ingest(address, fixture('zalando.eml'))).json, { status: 'ok', items: 0, skipped: 0, shop: 'Zalando' });
  assert.equal((await mailItems()).length, 3);

  // Gmail-Weiterleitung (base64): ein Bild fehlt → übersprungen und gezählt
  assert.deepEqual((await ingest(address, fixture('gmail-zara.eml'))).json, { status: 'ok', items: 1, skipped: 1, shop: 'Zara' });
  // Bild als Anhang (cid:)
  assert.deepEqual((await ingest(address, fixture('cid-image.eml'))).json, { status: 'ok', items: 1, skipped: 0, shop: 'COS' });
  // JSON-LD: ohne KI; CHF-Preis wird nicht als Kaufpreis übernommen
  const callsBefore = mailCalls;
  assert.deepEqual((await ingest(address, fixture('jsonld-order.eml'))).json, { status: 'ok', items: 2, skipped: 0, shop: 'Mango' });
  assert.equal(mailCalls, callsBefore);
  items = await mailItems();
  assert.equal(items.length, 7);
  const bluse = items.find((i) => i.product.name.startsWith('Spitzenbluse'));
  assert.equal(bluse.product.price, undefined);
  assert.equal(bluse.product.currency, 'CHF');
  assert.equal(items.find((i) => i.product.name.startsWith('Tweed')).product.orderedAt, '2026-11-25');
  // Newsletter: keine Bestellung, nichts im Eingang
  assert.deepEqual((await ingest(address, fixture('newsletter.eml'))).json, { status: 'no_order', items: 0, skipped: 0 });
  // Gmail-Bestätigung: Code im Protokoll, zählt nicht
  assert.equal((await ingest(address, fixture('gmail-verify.eml'), 'forwarding-noreply@google.com')).json.status, 'verify');
  // Umschlag-Absender ist eine Bounce-Adresse, nur die Kopfzeile „From“ nennt forwarding-noreply@google.com
  assert.equal((await ingest(address, fixture('gmail-verify.eml'), 'bounce+abc123=mail.test@bounces.google.com')).json.status, 'verify');
  // Kaputte Mail
  assert.equal((await ingest(address, new Uint8Array([0xff, 0xfe, 0x00]))).json.status, 'no_order');
  // Zu groß
  assert.equal((await ingest(address, 'X'.repeat(5 * 1024 * 1024 + 10))).status, 413);

  const status = (await call('/v1/mail', { token })).json;
  assert.equal(status.recent.length, 5);
  assert.deepEqual(status.recent[1], { at: status.recent[1].at, status: 'verify', items: 0, skipped: 0, shop: null, code: '834201775' });
  assert.deepEqual(status.recent[2], { at: status.recent[2].at, status: 'verify', items: 0, skipped: 0, shop: null, code: '834201775' });
  assert.equal(status.recent[3].status, 'no_order');

  // Erweiterungs-Eingang zählt getrennt; App-Liste bringt source mit
  assert.ok((await call('/v1/inbox', { token })).json.items.every((i) => i.source === 'mail'));

  // Abgeholt: löschen wie bisher
  assert.equal((await call(`/v1/inbox/${pullover.id}`, { token, method: 'DELETE' })).status, 200);
  assert.equal((await mailItems()).length, 6);

  // Tagesgrenze: 10 Mails je Tag (bisher gezählt: Zalando ×2, Zara, COS, Mango, Newsletter, kaputt = 7)
  for (let i = 0; i < 3; i++) assert.equal((await ingest(address, fixture('newsletter.eml'))).json.status, 'no_order');
  assert.equal((await ingest(address, fixture('newsletter.eml'))).json.status, 'limit');

  // Erneuern: alte Adresse nimmt nichts mehr an
  const rotated = (await call('/v1/mail/address', { token, method: 'POST' })).json.address;
  assert.notEqual(rotated, address);
  assert.equal((await ingest(address, fixture('zalando.eml'))).json.status, 'unknown');
  // Abschalten
  assert.equal((await call('/v1/mail/address', { token, method: 'DELETE' })).status, 200);
  assert.equal((await call('/v1/mail', { token })).json.address, null);
  assert.equal((await ingest(rotated, fixture('zalando.eml'))).json.status, 'unknown');

  // Testphase vorbei: keine Verarbeitung (eigener Status „trial“, nicht die Tagesgrenze)
  const late = await newAccount();
  const lateAddress = (await call('/v1/mail/address', { token: late.token, method: 'POST' })).json.address;
  assert.equal((await admin({ userId: late.userId, plan: 'free', trialStartedAt: Date.now() - 15 * 86400_000 })).status, 200);
  assert.equal((await ingest(lateAddress, fixture('zalando.eml'))).json.status, 'trial');
  assert.equal((await call('/v1/mail', { token: late.token })).json.recent[0].status, 'trial');

  // Konto löschen räumt Adresse und Protokoll ab
  const fresh = (await call('/v1/mail/address', { token, method: 'POST' })).json.address;
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  assert.equal((await ingest(fresh, fixture('newsletter.eml'))).json.status, 'unknown');
  const left = execFileSync('npx', ['wrangler', 'd1', 'execute', 'kleiderschrank', '--local', '--persist-to', PERSIST, '--json', '--command',
    `SELECT (SELECT COUNT(*) FROM mail_aliases WHERE user_id = '${userId}') + (SELECT COUNT(*) FROM mail_log WHERE user_id = '${userId}') + (SELECT COUNT(*) FROM shop_inbox WHERE user_id = '${userId}') AS n`], { env: { ...process.env, CI: '1' } }).toString();
  assert.equal(JSON.parse(left)[0].results[0].n, 0);

  // Funktion aus (MAIL_DOMAIN leer): kein Hinweis, keine Adresse, kein Eingang
  const OFF = '.wrangler-test-mailoff';
  rmSync(OFF, { recursive: true, force: true });
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'kleiderschrank', '--local', '--persist-to', OFF], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
  const off = await unstable_dev('src/index.ts', {
    experimental: { disableExperimentalWarning: true },
    persistTo: OFF,
    logLevel: 'error',
    vars: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', GEMINI_BASE_URL: 'http://127.0.0.1:9', ADMIN_TOKEN: 'admin-test', MAIL_DOMAIN: '' },
  });
  try {
    const acc = await (await off.fetch('/v1/auth/anonymous', { method: 'POST' })).json();
    const auth = { authorization: `Bearer ${acc.token}` };
    assert.deepEqual(await (await off.fetch('/v1/mail', { headers: auth })).json(), { enabled: false, address: null, recent: [] });
    assert.equal((await off.fetch('/v1/mail/address', { method: 'POST', headers: auth })).status, 404);
    assert.equal((await off.fetch('/v1/admin/mail/ingest?to=schrank-aaaaaaaa@mail.test', { method: 'POST', body: 'x', headers: { authorization: 'Bearer admin-test' } })).status, 404);
  } finally {
    await off.stop();
    rmSync(OFF, { recursive: true, force: true });
  }
});

// 1×1-PNG (Inhalt egal, Signatur zählt)
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const slotOf = (img) => ({ img, left: 10, top: 5, width: 50, height: 40 });
const pollBody = (question = 'Welches für <b>Samstag</b>?') => ({
  question,
  images: [{ mime: 'image/png', data: PNG }, { mime: 'image/png', data: PNG }, { mime: 'image/png', data: PNG }],
  options: [
    { title: 'Blaues Kleid', garmentIds: ['g_dress', 'g_shoes'], slots: [slotOf(0), slotOf(2)] },
    { title: 'Jeans & Bluse', garmentIds: ['g_jeans', 'g_shoes'], slots: [slotOf(1), slotOf(2)] },
  ],
});

/** Öffentliche Seite/Stimme ohne Anmeldung, mit Cookie und Adresse. */
async function publicFetch(path, { method = 'GET', cookie, ip = '203.0.113.5', form, body } = {}) {
  const headers = { 'cf-connecting-ip': ip, ...(cookie ? { cookie } : {}) };
  if (form !== undefined) headers['content-type'] = 'application/x-www-form-urlencoded';
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(path, { method, headers, redirect: 'manual', body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  return { status: res.status, headers: res.headers, text: await res.text() };
}

const d1 = (sql, persist = PERSIST) =>
  JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'kleiderschrank', '--local', '--persist-to', persist, '--json', '--command', sql], { env: { ...process.env, CI: '1' } }).toString())[0].results;

test('Abstimmung und Einladungsbonus: anlegen, abstimmen, Grenzen, Ablauf, löschen, Einladung, Konto löschen, Funktion aus', async () => {
  const owner = await newAccount({ device: 'android-poll-owner-0001' });
  const token = owner.token;
  assert.deepEqual((await call('/v1/polls/status', { token })).json, { enabled: true, referral: true, appUrl: null });

  // Ungültig: nur ein Outfit, Bild ohne Signatur, doppelte Outfits
  const one = pollBody();
  one.options = [one.options[0]];
  one.images = one.images.slice(0, 1);
  one.options[0].slots = [slotOf(0)];
  assert.equal((await call('/v1/polls', { token, method: 'POST', body: one })).status, 400);
  const fake = pollBody();
  fake.images[0] = { mime: 'image/png', data: btoa('<svg onload=alert(1)>') };
  assert.equal((await call('/v1/polls', { token, method: 'POST', body: fake })).status, 400);
  const dup = pollBody();
  dup.options = [dup.options[0], { title: 'y', slots: [slotOf(2), slotOf(0)] }, { title: 'x', slots: [slotOf(1)] }];
  assert.equal((await call('/v1/polls', { token, method: 'POST', body: dup })).json.error.reason, 'duplicate_options');

  // Anlegen
  const created = await call('/v1/polls', { token, method: 'POST', body: pollBody() });
  assert.equal(created.status, 201);
  const { id, url } = created.json;
  assert.match(url, new RegExp(`/p/${id}$`));
  const days = (created.json.expiresAt - Date.now()) / 86400_000;
  assert.ok(days > 6.9 && days <= 7);

  // Öffentliche Seite: Frage escaped, keine Skripte, Bilder vom eigenen Server, Impressum/Datenschutz
  const pageRes = await publicFetch(`/p/${id}`);
  assert.equal(pageRes.status, 200);
  assert.match(pageRes.headers.get('content-security-policy'), /default-src 'none'/);
  assert.ok(pageRes.text.includes('Welches für &lt;b&gt;Samstag&lt;/b&gt;?'));
  assert.ok(!pageRes.text.includes('<script'));
  assert.ok(pageRes.text.includes('Für A stimmen') && pageRes.text.includes('Für B stimmen'));
  assert.ok(pageRes.text.includes(`/p/${id}/img/2`));
  assert.ok(pageRes.text.includes('href="https://example.test/impressum"') && pageRes.text.includes('href="https://example.test/datenschutz"'));
  assert.ok(!pageRes.text.includes('kleiderschrank.app'), 'keine Platzhalter-Links');
  assert.ok(pageRes.text.includes('og:title') && !pageRes.text.includes('og:image'), 'Vorschau ohne Teil-Bild');
  assert.ok(!pageRes.text.includes('g_dress'), 'Teil-IDs bleiben privat');
  const img = await publicFetch(`/p/${id}/img/0`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await publicFetch(`/p/${id}/img/3`)).status, 404);

  // Abstimmen per Formular: Cookie, zurück zur Seite, Ergebnis sichtbar
  const vote = await publicFetch(`/p/${id}/vote`, { method: 'POST', form: 'option=1', ip: '203.0.113.10' });
  assert.equal(vote.status, 303);
  assert.equal(vote.headers.get('location'), `/p/${id}`);
  const cookie = vote.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^ksv=/);
  const after = await publicFetch(`/p/${id}`, { cookie });
  assert.ok(after.text.includes('Danke für deine Stimme'));
  assert.ok(after.text.includes('Deine Wahl'));
  assert.ok(after.text.includes('100 %'));
  assert.ok(after.text.includes(`href="/p/${id}?aendern=1"`) && after.text.includes('Stimme ändern'));
  const changing = await publicFetch(`/p/${id}?aendern=1`, { cookie });
  assert.ok(changing.text.includes('Für A stimmen') && changing.text.includes('Bisher'));
  // IP nur als Hash mit geheimem Zusatz gespeichert
  const stored = d1(`SELECT ip_hash FROM poll_votes WHERE poll_id = '${id}'`)[0].ip_hash;
  assert.equal(stored, createHmac('sha256', 'polls:poll-secret-test').update(`pollip:${id}:203.0.113.10`).digest('hex'));
  // Noch einmal mit demselben Cookie: Stimme ändern (zählt nicht doppelt), gleiche Wahl = schon abgestimmt
  const again = await publicFetch(`/p/${id}/vote`, { method: 'POST', body: { option: 0 }, cookie, ip: '203.0.113.10' });
  assert.equal(again.status, 200);
  assert.equal(JSON.parse(again.text).result, 'changed');
  assert.deepEqual(JSON.parse(again.text).counts, [1, 0]);
  const back = await publicFetch(`/p/${id}/vote`, { method: 'POST', form: 'option=1', cookie, ip: '203.0.113.10' });
  assert.equal(back.headers.get('location'), `/p/${id}`);
  const same = await publicFetch(`/p/${id}/vote`, { method: 'POST', body: { option: 1 }, cookie, ip: '203.0.113.10' });
  assert.equal(JSON.parse(same.text).result, 'already');
  assert.deepEqual(JSON.parse(same.text).counts, [0, 1]);
  // Ungültige Option
  assert.equal((await publicFetch(`/p/${id}/vote`, { method: 'POST', body: { option: 5 }, ip: '203.0.113.11' })).status, 400);

  // Gleiches Netz: höchstens 8 Stimmen je Abstimmung, dann Bremse (Formular: Hinweis auf der Seite)
  for (let i = 0; i < 8; i++) {
    const r = await publicFetch(`/p/${id}/vote`, { method: 'POST', body: { option: 0 }, ip: '198.51.100.99' });
    assert.equal(JSON.parse(r.text).result, 'ok');
  }
  const limited = await publicFetch(`/p/${id}/vote`, { method: 'POST', body: { option: 0 }, ip: '198.51.100.99' });
  assert.equal(limited.status, 429);
  assert.deepEqual(JSON.parse(limited.text), { result: 'limit' }, 'ohne Zahlen');
  const limitedForm = await publicFetch(`/p/${id}/vote`, { method: 'POST', form: 'option=0', ip: '198.51.100.99' });
  assert.equal(limitedForm.headers.get('location'), `/p/${id}?e=limit`);
  assert.equal(limitedForm.headers.get('set-cookie'), null);

  // Ergebnis in der App (nur Erstellerin), Liste
  const result = (await call(`/v1/polls/${id}`, { token })).json.poll;
  assert.equal(result.total, 9);
  assert.deepEqual(result.options.map((o) => o.votes), [8, 1]);
  assert.deepEqual(result.options[0].garmentIds, ['g_dress', 'g_shoes']);
  assert.equal(result.closed, false);
  const stranger = await newAccount();
  assert.equal((await call(`/v1/polls/${id}`, { token: stranger.token })).status, 404);
  assert.equal((await call(`/v1/polls/${id}`, { token: stranger.token, method: 'DELETE' })).status, 404);
  assert.equal((await call('/v1/polls', { token })).json.polls.length, 1);

  // Höchstens 5 laufende Abstimmungen
  for (let i = 0; i < 4; i++) assert.equal((await call('/v1/polls', { token, method: 'POST', body: pollBody(`Frage ${i}`) })).status, 201);
  const sixth = await call('/v1/polls', { token, method: 'POST', body: pollBody() });
  assert.equal(sixth.status, 429);
  assert.equal(sixth.json.error.type, 'poll_limit');

  // Neue je Tag: Anlegen und gleich Löschen umgeht die Grenze nicht
  const daily = await newAccount({ device: 'android-poll-daily-0009' });
  for (let i = 0; i < 10; i++) {
    const c = await call('/v1/polls', { token: daily.token, method: 'POST', body: pollBody() });
    assert.equal(c.status, 201, `Abstimmung ${i + 1}`);
    assert.equal((await call(`/v1/polls/${c.json.id}`, { token: daily.token, method: 'DELETE' })).status, 200);
  }
  const eleventh = await call('/v1/polls', { token: daily.token, method: 'POST', body: pollBody() });
  assert.equal(eleventh.status, 429);
  assert.match(eleventh.json.error.message, /Für heute/);

  // Löschen: sofort weg (Seite, Bild, Ergebnis)
  const extra = (await call('/v1/polls', { token })).json.polls.find((p) => p.question === 'Frage 3');
  assert.equal((await call(`/v1/polls/${extra.id}`, { token, method: 'DELETE' })).status, 200);
  assert.equal((await publicFetch(`/p/${extra.id}`)).status, 404);
  assert.equal((await publicFetch(`/p/${extra.id}/img/0`)).status, 404);
  assert.equal((await call(`/v1/polls/${extra.id}`, { token })).status, 404);

  // Ablauf nach 7 Tagen: Seite freundlich beendet, Bilder und Stimmen gelöscht, Endstand bleibt der Erstellerin
  const run = (now) => call('/v1/admin/polls/run', { method: 'POST', headers: { authorization: 'Bearer admin-test' }, body: { now } });
  assert.equal((await call('/v1/admin/polls/run', { method: 'POST', body: {} })).status, 401);
  assert.equal((await run(Date.now() + 7 * 86400_000 + 60_000)).json.closed, 4);
  const ended = await publicFetch(`/p/${id}`, { cookie });
  assert.equal(ended.status, 410);
  assert.ok(ended.text.includes('Diese Abstimmung ist beendet'));
  assert.equal((await publicFetch(`/p/${id}/img/0`)).status, 404);
  assert.equal((await publicFetch(`/p/${id}/vote`, { method: 'POST', form: 'option=0' })).status, 410);
  const final = (await call(`/v1/polls/${id}`, { token })).json.poll;
  assert.equal(final.closed, true);
  assert.deepEqual(final.options.map((o) => o.votes), [8, 1]);
  assert.equal(d1(`SELECT COUNT(*) AS n FROM poll_votes WHERE poll_id = '${id}'`)[0].n, 0);
  // Nach weiteren 30 Tagen ist auch der Endstand weg
  assert.equal((await run(Date.now() + 38 * 86400_000)).json.removed, 4);
  assert.equal((await call(`/v1/polls/${id}`, { token })).status, 404);
  assert.equal((await publicFetch('/p/unbekannt1')).status, 404);

  // ── Einladungsbonus ──
  const ref = (await call('/v1/referral', { token })).json;
  assert.match(ref.code, /^[A-Z2-9]{6}$/);
  assert.equal(ref.canRedeem, true);
  assert.equal((await call('/v1/referral', { token })).json.code, ref.code, 'Code bleibt gleich');
  const redeem = (t, code) => call('/v1/referral/redeem', { token: t, method: 'POST', body: { code } });
  assert.equal((await redeem(token, ref.code)).json.error.reason, 'own_code');
  const friend = await newAccount({ device: 'android-poll-friend-0002' });
  assert.equal((await redeem(friend.token, 'ZZZZZZ')).status, 404);
  const redeemed = await redeem(friend.token, ref.code.toLowerCase().replace(/^(...)/, '$1-'));
  assert.equal(redeemed.status, 200);
  assert.equal(redeemed.json.redeemed.status, 'pending');
  assert.equal(redeemed.json.redeemed.garments, 0);
  assert.equal(redeemed.json.canRedeem, false);
  assert.equal((await redeem(friend.token, ref.code)).json.error.reason, 'already');
  // Gleiches Handy wie die Freundin (neu installiert): kein zweiter Bonus
  const reinstall = await newAccount({ device: 'android-poll-friend-0002' });
  assert.equal((await redeem(reinstall.token, ref.code)).json.error.reason, 'device_used');
  // Gleiches Handy wie die Einladende
  const sameDevice = await newAccount({ device: 'android-poll-owner-0001' });
  assert.equal((await redeem(sameDevice.token, ref.code)).json.error.reason, 'same_device');
  // Ohne Gerätekennung
  const noDevice = await newAccount();
  assert.equal((await redeem(noDevice.token, ref.code)).json.error.reason, 'no_device');
  // Zu spät (Konto älter als 30 Tage)
  const late = await newAccount({ device: 'android-poll-late-00003' });
  d1(`UPDATE users SET created_at = ${Date.now() - 31 * 86400_000} WHERE id = '${late.userId}'`);
  assert.equal((await redeem(late.token, ref.code)).json.error.reason, 'too_late');

  // Bonus erst ab 5 eigenen Teilen und einem Tag Kontoalter – dann für beide 5 Anproben extra
  mockMode = 'ok';
  for (let i = 0; i < 4; i++) assert.equal((await claude(friend.token, 'garment-analysis', `g_ref_${i}`)).status, 200);
  assert.equal((await quota(friend.token, 'tryOns')).limit, 2);
  assert.equal((await quota(token, 'tryOns')).limit, 2);
  assert.equal((await claude(friend.token, 'garment-analysis', 'g_ref_4')).status, 200);
  assert.equal((await quota(friend.token, 'tryOns')).limit, 2, 'Konto noch keinen Tag alt');
  const waiting = (await call('/v1/referral', { token: friend.token })).json.redeemed;
  assert.equal(waiting.status, 'pending');
  assert.equal(waiting.garments, 5);
  assert.ok(waiting.readyAt > Date.now());
  d1(`UPDATE users SET created_at = ${Date.now() - 25 * 3600_000} WHERE id = '${friend.userId}'`);
  assert.equal((await quota(friend.token, 'tryOns')).limit, 7, 'Abruf von /v1/me schreibt gut');
  assert.equal((await quota(token, 'tryOns')).limit, 7);
  const info = (await call('/v1/referral', { token })).json;
  assert.equal(info.invited, 1);
  assert.equal((await call('/v1/referral', { token: friend.token })).json.redeemed.status, 'credited');
  // Nur einmal: erneuter Abruf schreibt nicht noch einmal gut
  assert.equal((await quota(friend.token, 'tryOns')).limit, 7);
  // Extra-Anproben werden nach dem regulären Kontingent verbraucht
  for (let i = 0; i < 7; i++) assert.equal((await gemini(friend.token, 'try-on')).status, 200, `Anprobe ${i + 1}`);
  assert.equal((await gemini(friend.token, 'try-on')).status, 402);
  const used = await quota(friend.token, 'tryOns');
  assert.equal(used.limit - used.used, 0);

  // Grenze je Einladende auf Lebenszeit: gelöschte Eingeladene machen keinen Platz frei (vorher 5 → 45 Anproben)
  const host = await newAccount({ device: 'android-poll-host-000010' });
  const hostCode = (await call('/v1/referral', { token: host.token })).json.code;
  const fakes = [];
  for (let k = 0; k < 11; k++) {
    const f = await newAccount({ device: `android-poll-fake-${String(k).padStart(6, '0')}` });
    // eigene Adresse je Freundin (die Code-Bremse je Netz ist hier nicht Thema)
    assert.equal((await call('/v1/referral/redeem', { token: f.token, method: 'POST', body: { code: hostCode }, headers: { 'cf-connecting-ip': `192.0.2.${k + 1}` } })).status, 200);
    for (let i = 0; i < 5; i++) assert.equal((await claude(f.token, 'garment-analysis', `g_fake_${k}_${i}`)).status, 200);
    fakes.push(f);
  }
  // Frisch angelegt: noch keine Gutschrift, auch nicht für die Einladende
  assert.equal((await quota(fakes[0].token, 'tryOns')).limit, 2);
  assert.equal((await quota(host.token, 'tryOns')).limit, 2);
  d1(`UPDATE users SET created_at = ${Date.now() - 25 * 3600_000} WHERE id IN (${fakes.map((f) => `'${f.userId}'`).join(',')})`);
  for (const f of fakes) {
    assert.equal((await quota(f.token, 'tryOns')).limit, 7, 'Eingeladene bekommt ihren Bonus');
    assert.equal((await call('/v1/me', { token: f.token, method: 'DELETE' })).status, 200);
  }
  assert.equal((await quota(host.token, 'tryOns')).limit, 2 + 10 * 5, 'höchstens 10 Gutschriften');
  assert.equal((await call('/v1/referral', { token: host.token })).json.capReached, true);

  // Konto löschen: Abstimmungen, Bilder, Code weg
  const kept = await call('/v1/polls', { token, method: 'POST', body: pollBody('Letzte') });
  assert.equal(kept.status, 201);
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  assert.equal((await publicFetch(`/p/${kept.json.id}`)).status, 404);
  assert.equal(d1(`SELECT (SELECT COUNT(*) FROM polls WHERE user_id = '${owner.userId}') + (SELECT COUNT(*) FROM referral_codes WHERE user_id = '${owner.userId}') AS n`)[0].n, 0);
  assert.equal(d1(`SELECT COUNT(*) AS n FROM referrals WHERE invitee_id = '${friend.userId}'`)[0].n, 1, 'Einladung der Freundin bleibt');

  // Funktion aus: Status aus, alles andere 404, öffentliche Seite unbekannt
  await withWorker({ POLLS_ENABLED: '0' }, async (off) => {
    const acc = await (await off.fetch('/v1/auth/anonymous', { method: 'POST' })).json();
    const auth = { authorization: `Bearer ${acc.token}`, 'content-type': 'application/json' };
    assert.deepEqual(await (await off.fetch('/v1/polls/status', { headers: auth })).json(), { enabled: false, referral: false, appUrl: null });
    assert.equal((await off.fetch('/v1/polls', { method: 'POST', headers: auth, body: JSON.stringify(pollBody()) })).status, 404);
    assert.equal((await off.fetch('/v1/polls', { headers: auth })).status, 404);
    assert.equal((await off.fetch('/v1/referral', { headers: auth })).status, 404);
    assert.equal((await off.fetch('/v1/referral/redeem', { method: 'POST', headers: auth, body: '{"code":"ABCDEF"}' })).status, 404);
    assert.equal((await off.fetch('/p/abcdefgh')).status, 404);
  });

  // Eingeschaltet, aber Impressum/Datenschutz fehlen: Status aus mit Grund, Seiten freundlich „noch nicht verfügbar“ (503)
  await withWorker({ POLLS_ENABLED: '1', LEGAL_IMPRINT_URL: 'https://example.test/impressum', LEGAL_PRIVACY_URL: '' }, async (noLegal, persist) => {
    const acc = await (await noLegal.fetch('/v1/auth/anonymous', { method: 'POST' })).json();
    const auth = { authorization: `Bearer ${acc.token}`, 'content-type': 'application/json' };
    assert.deepEqual(await (await noLegal.fetch('/v1/polls/status', { headers: auth })).json(), { enabled: false, referral: false, appUrl: null, reason: 'legal_missing' });
    const blocked = await noLegal.fetch('/v1/polls', { method: 'POST', headers: auth, body: JSON.stringify(pollBody()) });
    assert.equal(blocked.status, 503);
    assert.equal((await blocked.json()).error.reason, 'legal_missing');
    // Eine früher angelegte Abstimmung: Seite 503 ohne Platzhalter-Links, Bild und Stimme gesperrt
    const pid = 'legal0001';
    execFileSync('npx', ['wrangler', 'd1', 'execute', 'kleiderschrank', '--local', '--persist-to', persist, '--command',
      `INSERT INTO polls (id, user_id, created_at, expires_at, question, options, image_count) VALUES ('${pid}', '${acc.userId}', ${Date.now()}, ${Date.now() + 86400_000}, 'Q', '[{"title":"a","garmentIds":[],"slots":[{"img":0,"left":0,"top":0,"width":50,"height":50}]},{"title":"b","garmentIds":[],"slots":[{"img":0,"left":0,"top":0,"width":50,"height":50}]}]', 1)`], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
    const page = await noLegal.fetch(`/p/${pid}`);
    assert.equal(page.status, 503);
    const html = await page.text();
    assert.ok(html.includes('Noch nicht verfügbar'));
    assert.ok(!html.includes('kleiderschrank.app') && !html.includes('Impressum'));
    assert.equal((await noLegal.fetch(`/p/${pid}/img/0`)).status, 404);
    assert.equal((await noLegal.fetch(`/p/${pid}/vote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"option":0}' })).status, 503);
  });
});

/** Zweiten Worker mit eigenen Einstellungen und eigener Datenbank starten, danach wieder abräumen. */
async function withWorker(vars, fn) {
  const dir = `.wrangler-test-polls-${Math.random().toString(36).slice(2, 8)}`;
  rmSync(dir, { recursive: true, force: true });
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'kleiderschrank', '--local', '--persist-to', dir], { stdio: 'ignore', env: { ...process.env, CI: '1' } });
  const w = await unstable_dev('src/index.ts', {
    experimental: { disableExperimentalWarning: true },
    persistTo: dir,
    logLevel: 'error',
    vars: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', GEMINI_BASE_URL: 'http://127.0.0.1:9', ...vars },
  });
  try {
    await fn(w, dir);
  } finally {
    await w.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}

test('Familie: Stufe gilt für beide Erwachsenen, Kinderprofile als gemeinsames Dokument mit Grenzen', async () => {
  const anna = await paidAccount('family');
  const ben = await newAccount();
  const solo = await paidAccount('premium');
  const plus = await paidAccount('plus');
  const now = Date.now();
  const child = (id, name) => ({ id, name, birth: '2026-06-01', size: 68, updatedAt: now });
  const item = (id, childId, count = 1, extra = {}) => ({ id, childId, kind: 'body_long', size: 68, warmth: 2, count, updatedAt: now, ...extra });
  const put = (acc, rev, doc) => call('/v1/family', { token: acc.token, method: 'PUT', body: { rev, doc } });

  // Plus hat keine Kinderprofile, Premium eines, Familie so viele wie gebucht
  const none = await call('/v1/family', { token: plus.token });
  assert.equal(none.json.enabled, true);
  assert.equal(none.json.maxChildren, 0);
  assert.equal(none.json.baby, false, 'Baby-Modus ist aus, bis er freigegeben ist');
  assert.equal((await put(plus, 0, { v: 1, children: [child('c1', 'Mia')], items: [] })).status, 402);
  assert.equal((await call('/v1/family', { token: solo.token })).json.maxChildren, 1);
  assert.equal((await put(solo, 0, { v: 1, children: [child('c1', 'Mia'), child('c2', 'Tom')], items: [] })).status, 402);
  const soloSaved = await put(solo, 0, { v: 1, children: [child('s1', 'Lia <b>')], items: [item('i1', 's1', 3), item('ix', 'fremd')] });
  assert.equal(soloSaved.status, 200);
  assert.equal(soloSaved.json.rev, 1);
  assert.equal(soloSaved.json.doc.children[0].name, 'Lia b');
  assert.equal(soloSaved.json.doc.items.length, 1, 'Teile ohne Kind fallen weg');

  // Familie: Ben tritt bei und hat ohne eigenes Abo dieselbe Stufe
  assert.equal((await call('/v1/me', { token: ben.token })).json.user.plan, 'free');
  await call('/v1/household', { token: anna.token, method: 'POST', body: { name: 'Anna' } });
  const invite = await call('/v1/household/invite', { token: anna.token, method: 'POST' });
  assert.equal((await call('/v1/household/join', { token: ben.token, method: 'POST', body: { code: invite.json.invite.code, name: 'Ben' } })).status, 200);
  const benMe = await call('/v1/me', { token: ben.token });
  assert.equal(benMe.json.user.plan, 'family');
  assert.equal(benMe.json.user.sharedFrom, anna.userId);
  assert.equal(benMe.json.user.storeTrial, false);
  assert.equal(benMe.json.plan.id, 'family');

  // Ein Kind gebucht: zweites wird abgelehnt, bis mehr gebucht ist
  const first = await put(ben, 0, { v: 1, children: [child('c1', 'Mia')], items: [item('i1', 'c1', 4, { tog: 9 }), { ...item('i2', 'c1'), kind: 'sleeping_bag', tog: 2.5 }] });
  assert.equal(first.status, 200);
  assert.equal(first.json.doc.items[0].tog, undefined, 'TOG nur am Schlafsack');
  assert.equal(first.json.doc.items[1].tog, 2.5);
  const seen = await call('/v1/family', { token: anna.token });
  assert.equal(seen.json.shared, true);
  assert.equal(seen.json.rev, 1);
  assert.equal(seen.json.doc.children[0].name, 'Mia');
  const two = { v: 1, children: [child('c1', 'Mia'), child('c2', 'Tom')], items: first.json.doc.items };
  const tooMany = await put(anna, 1, two);
  assert.equal(tooMany.status, 402);
  assert.equal(tooMany.json.error.reason, 'children');
  assert.equal((await admin({ userId: anna.userId, plan: 'family', children: 2 })).status, 200);
  assert.equal((await call('/v1/family', { token: ben.token })).json.maxChildren, 2);
  assert.equal((await put(anna, 1, two)).status, 200);

  // Alter Stand: 409 mit dem aktuellen Dokument
  const stale = await put(ben, 1, { v: 1, children: [child('c1', 'Mia')], items: [] });
  assert.equal(stale.status, 409);
  assert.equal(stale.json.rev, 2);
  assert.equal(stale.json.doc.children.length, 2);
  // Gelöschtes Kind (Vermerk) zählt nicht mit, 150 Teile je Kind, Aussortiertes zählt nicht
  const tomGone = { ...child('c2', 'Tom'), deletedAt: now };
  assert.equal((await put(ben, 2, { v: 1, children: [child('c1', 'Mia'), tomGone, child('c3', 'Ole')], items: [] })).status, 200);
  const full = Array.from({ length: 6 }, (_, i) => item(`f${i}`, 'c1', 30));
  const over = await put(ben, 3, { v: 1, children: [child('c1', 'Mia')], items: full });
  assert.equal(over.status, 409);
  assert.equal(over.json.error.reason, 'items');
  full[5].archivedAt = now;
  assert.equal((await put(ben, 3, { v: 1, children: [child('c1', 'Mia')], items: full })).status, 200);

  // Ben verlässt den Haushalt: Stufe weg, Kopie der Liste bleibt lesbar, Ändern gesperrt
  assert.equal((await call('/v1/household/me', { token: ben.token, method: 'DELETE' })).status, 200);
  const benAlone = await call('/v1/me', { token: ben.token });
  assert.equal(benAlone.json.user.plan, 'free');
  assert.equal(benAlone.json.user.sharedFrom, undefined);
  const copy = await call('/v1/family', { token: ben.token });
  assert.equal(copy.json.shared, false);
  assert.equal(copy.json.maxChildren, 0);
  assert.equal(copy.json.doc.children[0].name, 'Mia');
  assert.equal((await put(ben, copy.json.rev, copy.json.doc)).status, 402);
  assert.equal((await call('/v1/family', { token: anna.token })).json.doc.items.length, 6);

  // Premium mit eigenem Kind tritt einem Haushalt bei: ihre Liste wandert in den Haushalt
  const invite2 = await call('/v1/household/invite', { token: anna.token, method: 'POST' });
  assert.equal((await call('/v1/household/join', { token: solo.token, method: 'POST', body: { code: invite2.json.invite.code, name: 'Sol' } })).status, 200);
  const joined = await call('/v1/family', { token: solo.token });
  assert.deepEqual(joined.json.doc.children.map((c) => c.name).sort(), ['Lia b', 'Mia']);
  assert.equal((await call('/v1/me', { token: solo.token })).json.user.plan, 'premium', 'eigenes Premium geht vor');
});

test('Haushalt: einladen, beitreten, Schrank teilen, vorschlagen; nur wer zahlt, darf im Schrank des anderen bauen', async () => {
  const anna = await paidAccount('plus');
  const ben = await newAccount();
  const fremd = await paidAccount('plus');
  const png = { 'content-type': 'image/png' };

  // Ohne Verknüpfung: Status leer, Anlegen nur mit Abo
  assert.deepEqual((await call('/v1/household', { token: ben.token })).json, { enabled: true, household: null });
  const locked = await call('/v1/household', { token: ben.token, method: 'POST', body: { name: 'Ben' } });
  assert.equal(locked.status, 402);
  assert.equal((await call('/v1/household', { token: anna.token, method: 'POST', body: { name: '  ' } })).status, 400);
  const created = await call('/v1/household', { token: anna.token, method: 'POST', body: { name: ' Anna <3 ' } });
  assert.equal(created.status, 201);
  const code = created.json.invite.code;
  assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal(created.json.household.me.name, 'Anna 3');
  assert.equal(created.json.household.partner, null);
  assert.ok(created.json.household.invite.expiresAt > Date.now());
  assert.equal((await call('/v1/household', { token: anna.token, method: 'POST', body: { name: 'Anna' } })).status, 409);

  // Beitreten: falscher Code, eigener Code, dann richtig (Schreibweise egal, ohne Abo)
  assert.equal((await call('/v1/household/join', { token: ben.token, method: 'POST', body: { code: 'ZZZZ-ZZZZ', name: 'Ben' } })).status, 404);
  assert.equal((await call('/v1/household/join', { token: ben.token, method: 'POST', body: { code: 'ABC', name: 'Ben' } })).status, 400);
  const joined = await call('/v1/household/join', { token: ben.token, method: 'POST', body: { code: `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`, name: 'Ben' } });
  assert.equal(joined.status, 200);
  assert.equal(joined.json.household.partner.name, 'Anna 3');
  assert.equal(joined.json.household.canAct, false);
  // Code gilt nur einmal, Haushalt ist voll
  assert.equal((await call('/v1/household/join', { token: fremd.token, method: 'POST', body: { code, name: 'X' } })).status, 404);
  assert.equal((await call('/v1/household/invite', { token: anna.token, method: 'POST' })).status, 409);
  const status = (await call('/v1/household', { token: anna.token })).json.household;
  assert.equal(status.partner.name, 'Ben');
  assert.equal(status.canAct, true);
  assert.equal(status.invite, null);

  // Ben teilt seinen Schrank (Stand + Bilder)
  const state = { v: 1, savedAt: 1, wardrobeType: 'men', model: null, garments: [{ id: 'g_1' }, { id: 'g_2' }] };
  assert.equal((await call('/v1/household/wardrobe/files/g_1.png', { token: ben.token, method: 'PUT', body: 'PNG-BEN', headers: png })).status, 200);
  assert.equal((await call('/v1/household/wardrobe/files/..%2Fx', { token: ben.token, method: 'PUT', body: 'x', headers: png })).status, 400);
  assert.equal((await call('/v1/household/wardrobe/files/g_2.png', { token: ben.token, method: 'PUT', body: 'x', headers: { 'content-type': 'text/html' } })).status, 400);
  assert.equal((await call('/v1/household/wardrobe', { token: ben.token, method: 'PUT', body: 'kein json' })).status, 400);
  const put = await call('/v1/household/wardrobe', { token: ben.token, method: 'PUT', body: state });
  assert.equal(put.status, 200);
  assert.equal(put.json.count, 2);
  assert.deepEqual((await call('/v1/household/wardrobe/files', { token: ben.token })).json.files, ['g_1.png']);
  const seen = (await call('/v1/household', { token: anna.token })).json.household.partner;
  assert.equal(seen.wardrobe.count, 2);
  assert.equal(seen.wardrobe.etag, put.json.etag);

  // Anna (Abo) liest Bens Schrank; Ben (kostenlos) darf Annas Schrank nicht lesen; Fremde gar nichts
  assert.deepEqual((await call('/v1/household/partner/wardrobe', { token: anna.token })).json, state);
  assert.equal((await call('/v1/household/partner/files/g_1.png', { token: anna.token })).json, 'PNG-BEN');
  assert.equal((await call('/v1/household/wardrobe/files/a_1.png', { token: anna.token, method: 'PUT', body: 'PNG-ANNA', headers: png })).status, 200);
  assert.equal((await call('/v1/household/wardrobe', { token: anna.token, method: 'PUT', body: { ...state, garments: [{ id: 'a_1' }] } })).status, 200);
  assert.equal((await call('/v1/household/partner/wardrobe', { token: ben.token })).status, 402);
  assert.equal((await call('/v1/household/partner/wardrobe', { token: fremd.token })).status, 404);
  assert.equal((await call('/v1/household/partner/files/g_1.png', { token: fremd.token })).status, 404);

  // Vorschlag: nur mit Abo; Ben sieht ihn, lädt die mitgeschickten Bilder und nimmt an
  assert.equal((await call('/v1/household/suggestions', { token: ben.token, method: 'POST', body: { garmentIds: ['a_1'] } })).status, 402);
  assert.equal((await call('/v1/household/suggestions', { token: anna.token, method: 'POST', body: { garmentIds: [] } })).status, 400);
  const sent = await call('/v1/household/suggestions', {
    token: anna.token,
    method: 'POST',
    body: { garmentIds: ['g_1', 'g_2', 'g_1', '../x'], withFiles: ['a_1.png', '../../etc'], note: ' Für <b>Samstag</b>\n ' },
  });
  assert.equal(sent.status, 201);
  assert.deepEqual(sent.json.suggestion.garmentIds, ['g_1', 'g_2']);
  assert.deepEqual(sent.json.suggestion.withFiles, ['a_1.png']);
  assert.equal(sent.json.suggestion.note, 'Für b Samstag /b');
  const id = sent.json.suggestion.id;
  assert.equal((await call('/v1/household', { token: ben.token })).json.household.newSuggestions, 1);
  const inbox = (await call('/v1/household/suggestions', { token: ben.token })).json;
  assert.equal(inbox.incoming.length, 1);
  assert.equal(inbox.outgoing.length, 0);
  assert.equal((await call('/v1/household/suggestions', { token: anna.token })).json.outgoing[0].id, id);
  assert.equal((await call('/v1/household/partner/files/a_1.png', { token: ben.token })).json, 'PNG-ANNA');
  // Nur die Empfängerin beantwortet, nur der Absender zieht zurück
  assert.equal((await call(`/v1/household/suggestions/${id}`, { token: anna.token, method: 'POST', body: { status: 'saved' } })).status, 404);
  assert.equal((await call(`/v1/household/suggestions/${id}`, { token: ben.token, method: 'POST', body: { status: 'quatsch' } })).status, 400);
  assert.equal((await call(`/v1/household/suggestions/${id}`, { token: ben.token, method: 'POST', body: { status: 'saved' } })).status, 200);
  assert.equal((await call('/v1/household', { token: ben.token })).json.household.newSuggestions, 0);
  assert.equal((await call('/v1/household/suggestions', { token: anna.token })).json.outgoing[0].status, 'saved');
  assert.equal((await call(`/v1/household/suggestions/${id}`, { token: ben.token, method: 'DELETE' })).status, 404);

  // Freigaben: Ben will keine Vorschläge mehr, dann teilt er gar nicht mehr (Bilder sofort weg)
  assert.equal((await call('/v1/household/me', { token: ben.token, method: 'PATCH', body: { allowSuggest: false } })).json.household.me.allowSuggest, false);
  assert.equal((await call('/v1/household/suggestions', { token: anna.token, method: 'POST', body: { garmentIds: ['g_1'] } })).status, 403);
  const off = await call('/v1/household/me', { token: ben.token, method: 'PATCH', body: { shareWardrobe: false, name: 'Benni' } });
  assert.equal(off.json.household.me.shareWardrobe, false);
  assert.equal(off.json.household.me.wardrobe, null);
  const partnerOff = (await call('/v1/household', { token: anna.token })).json.household.partner;
  assert.equal(partnerOff.name, 'Benni');
  assert.equal(partnerOff.wardrobe, null);
  assert.equal((await call('/v1/household/partner/wardrobe', { token: anna.token })).status, 403);
  assert.equal((await call('/v1/household/partner/files/g_1.png', { token: anna.token })).status, 403);
  assert.equal((await call('/v1/household/wardrobe', { token: ben.token, method: 'PUT', body: state })).status, 409);
  assert.equal((await d1(`SELECT COUNT(*) AS n FROM share_files WHERE user_id = '${ben.userId}'`))[0].n, 0);
  // Wieder an: neu hochladen, alles geht wieder
  await call('/v1/household/me', { token: ben.token, method: 'PATCH', body: { shareWardrobe: true, allowSuggest: true } });
  assert.equal((await call('/v1/household/partner/files/g_1.png', { token: anna.token })).status, 404);
  assert.equal((await call('/v1/household/wardrobe', { token: ben.token, method: 'PUT', body: state })).status, 200);
  assert.equal((await call('/v1/household/suggestions', { token: anna.token, method: 'POST', body: { garmentIds: ['g_1'] } })).status, 201);

  // Abo endet: Anna darf nicht mehr in Bens Schrank, die Verknüpfung bleibt
  await admin({ userId: anna.userId, plan: 'free' });
  assert.equal((await call('/v1/household/partner/wardrobe', { token: anna.token })).status, 402);
  assert.equal((await call('/v1/household', { token: anna.token })).json.household.canAct, false);
  await admin({ userId: anna.userId, plan: 'plus' });

  // Ben löst die Verknüpfung: sein Geteiltes und alle Vorschläge weg, Anna bleibt allein und kann neu einladen
  const left = await call('/v1/household/me', { token: ben.token, method: 'DELETE' });
  assert.deepEqual(left.json, { enabled: true, household: null });
  assert.equal((await call('/v1/household/suggestions', { token: anna.token })).json.outgoing.length, 0);
  assert.equal((await call('/v1/household', { token: anna.token })).json.household.partner, null);
  assert.equal((await call('/v1/household/partner/wardrobe', { token: anna.token })).status, 409);
  const again = await call('/v1/household/invite', { token: anna.token, method: 'POST' });
  assert.equal(again.status, 200);
  assert.equal((await call('/v1/household/join', { token: ben.token, method: 'POST', body: { code: again.json.invite.code, name: 'Ben' } })).status, 200);

  // Konto löschen räumt den Haushalt mit auf
  assert.equal((await call('/v1/me', { token: anna.token, method: 'DELETE' })).status, 200);
  assert.equal((await d1(`SELECT COUNT(*) AS n FROM household_members WHERE user_id = '${anna.userId}'`))[0].n, 0);
  assert.equal((await d1(`SELECT COUNT(*) AS n FROM share_files WHERE user_id = '${anna.userId}'`))[0].n, 0);
  const alone = (await call('/v1/household', { token: ben.token })).json.household;
  assert.equal(alone.partner, null);
  assert.equal((await call('/v1/household/partner/files/a_1.png', { token: ben.token })).status, 409);
});

test('Haushalt: abgelaufene Einladung, Bremse für Code-Versuche, Funktion aus', async () => {
  const anna = await paidAccount('premium');
  const ben = await newAccount();
  const { json } = await call('/v1/household', { token: anna.token, method: 'POST', body: { name: 'Anna' } });
  await d1(`UPDATE household_invites SET expires_at = 1`);
  assert.equal((await call('/v1/household/join', { token: ben.token, method: 'POST', body: { code: json.invite.code, name: 'Ben' } })).status, 404);
  assert.equal((await call('/v1/household', { token: anna.token })).json.household.invite, null);
  const headers = { 'cf-connecting-ip': '198.51.100.77' };
  let last = 0;
  for (let i = 0; i < 21; i++) last = (await call('/v1/household/join', { token: ben.token, method: 'POST', headers, body: { code: 'AAAAAAAA', name: 'Ben' } })).status;
  assert.equal(last, 429);

  await withWorker({ HOUSEHOLD_ENABLED: '0', ADMIN_TOKEN: 'admin-test' }, async (w) => {
    const signup = await w.fetch('/v1/auth/anonymous', { method: 'POST', headers: { 'cf-connecting-ip': '10.9.9.9' } });
    const { token } = await signup.json();
    const auth = { authorization: `Bearer ${token}` };
    assert.deepEqual(await (await w.fetch('/v1/household', { headers: auth })).json(), { enabled: false, household: null });
    assert.equal((await w.fetch('/v1/household/join', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ code: 'AAAAAAAA', name: 'x' }) })).status, 404);
  });
});

test('Abo: Modell-Wechsel je Kalenderjahr (Plus 1), Anzeige „im Jahr“', async () => {
  mockMode = 'ok';
  const { token, userId } = await newAccount();
  await grant(userId, 'plus');
  assert.equal((await gemini(token, 'avatar')).status, 200);
  const second = await gemini(token, 'avatar');
  assert.equal(second.status, 402);
  assert.equal(second.json.error.quota, 'avatars');
  const q = await quota(token, 'avatars');
  assert.equal(q.limit, 1);
  assert.equal(q.yearly, true);
});

test('Prüfer-Code schaltet Premium für 30 Tage frei, falscher Code nicht', async () => {
  const { token } = await newAccount();
  const redeem = (code) => call('/v1/redeem', { token, method: 'POST', body: { code } });
  assert.equal((await call('/v1/redeem', { method: 'POST', body: { code: 'TESTCODE1234' } })).status, 401);
  const wrong = await redeem('FALSCH-12345');
  assert.equal(wrong.status, 400);
  assert.equal(wrong.json.error.type, 'invalid_code');
  assert.equal((await call('/v1/me', { token })).json.user.plan, 'free');
  // Schreibweise egal: klein, mit Bindestrichen und Leerzeichen
  const ok = await redeem(' testc-ode12 34 ');
  assert.equal(ok.status, 200);
  const days = (ok.json.expiresAt - Date.now()) / 86400_000;
  assert.ok(days > 29.9 && days <= 30, `${days} Tage`);
  const me = (await call('/v1/me', { token })).json;
  assert.equal(me.user.plan, 'premium');
  // Erneut einlösen verlängert nicht doppelt und bleibt Premium
  assert.equal((await redeem('TESTCODE1234')).status, 200);
  assert.equal((await call('/v1/me', { token })).json.user.plan, 'premium');
});

test('Tester-Code: Premium mit festem Kostenrahmen, begrenzte Plätze, Testkauf verkleinert nichts', async () => {
  const redeem = (token) => call('/v1/redeem', { token, method: 'POST', body: { code: 'tester-code-99' } });
  const a = await newAccount();
  const res = await redeem(a.token);
  assert.equal(res.status, 200);
  assert.equal(res.json.tester, true);
  const me = (await call('/v1/me', { token: a.token })).json;
  assert.equal(me.user.plan, 'premium');
  assert.ok(me.user.testerUntil > Date.now());
  assert.equal(me.quotas.find((q) => q.key === 'newItems').limit, 600);
  const guard = () => call(`/v1/admin/guard?user=${a.userId}`, { headers: { authorization: 'Bearer admin-test' } });
  assert.equal((await guard()).json.account.limitUsd, 12);
  // Probezeit-Kauf (Plus): Stufe wechselt, aber ohne die kleinen Probe-Mengen; nach Ablauf wieder Premium.
  await admin({ userId: a.userId, plan: 'plus', period: 'month', storeTrial: true });
  const bought = (await call('/v1/me', { token: a.token })).json;
  assert.equal(bought.user.plan, 'plus');
  assert.equal(bought.user.storeTrial, false);
  assert.equal(bought.quotas.find((q) => q.key === 'newItems').limit, 300);
  assert.equal((await guard()).json.account.limitUsd, 12);
  await admin({ userId: a.userId, plan: 'free' });
  assert.equal((await call('/v1/me', { token: a.token })).json.user.plan, 'premium');
  // Plätze: zwei Konten, erneutes Einlösen zählt nicht doppelt.
  assert.equal((await redeem((await newAccount()).token)).status, 200);
  assert.equal((await redeem(a.token)).status, 200);
  const full = await redeem((await newAccount()).token);
  assert.equal(full.status, 409);
  assert.equal(full.json.error.reason, 'full');
});

test('Fehlermeldung: Text, geprüfte Angaben und Bild; nur mit Admin lesbar; geht mit dem Konto', async () => {
  const { token } = await newAccount();
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
  const send = (body, t = token) => call('/v1/feedback', { token: t, method: 'POST', body });
  assert.equal((await call('/v1/feedback', { method: 'POST', body: { kind: 'bug', text: 'abc' } })).status, 401);
  assert.equal((await send({ kind: 'bug', text: ' ' })).status, 400);
  assert.equal((await send({ kind: 'spam', text: 'abc' })).status, 400);
  assert.equal((await send({ kind: 'bug', text: 'abc', images: [Buffer.from('<svg/>').toString('base64')] })).status, 400);
  const ok = await send({ kind: 'bug', text: 'Studio bleibt weiß', context: { app: '0.3.0', screen: '/studio', email: 'a@b.c' }, images: [jpeg] });
  assert.equal(ok.status, 201);
  const auth = { authorization: 'Bearer admin-test' };
  assert.equal((await call('/v1/admin/feedback')).status, 401);
  const find = async () => (await call('/v1/admin/feedback', { headers: auth })).json.items.find((i) => i.id === ok.json.id);
  const item = await find();
  assert.equal(item.text, 'Studio bleibt weiß');
  assert.deepEqual(item.context, { app: '0.3.0', screen: '/studio', plan: 'free' });
  assert.equal(item.images, 1);
  assert.equal((await call(`/v1/admin/feedback/${item.id}/1`)).status, 401);
  assert.equal((await call(`/v1/admin/feedback/${item.id}/1`, { headers: auth })).status, 200);
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  assert.equal(await find(), undefined);
  assert.equal((await call(`/v1/admin/feedback/${item.id}/1`, { headers: auth })).status, 404);
});

test('Einstiegs-Probezeit ohne Store (AUTO_TRIAL_DAYS): 14 Tage Plus mit kleinen Mengen, danach kostenlos; je Gerät einmal', async () => {
  await withWorker({ AUTO_TRIAL_DAYS: '14', ADMIN_TOKEN: 'admin-test' }, async (w, dir) => {
    const req = async (path, { token, method = 'GET', body, headers = {} } = {}) => {
      const res = await w.fetch(path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, json: await res.json() };
    };
    const device = 'android-intro-000000001';
    const created = await req('/v1/auth/anonymous', { method: 'POST', body: { device }, headers: { 'cf-connecting-ip': '10.9.0.1' } });
    assert.equal(created.status, 201);
    const { token, userId } = created.json;
    let me = (await req('/v1/me', { token })).json;
    assert.equal(me.user.plan, 'plus');
    assert.equal(me.user.storeTrial, true);
    assert.equal(me.user.introTrial, true);
    const days = (me.user.planExpiresAt - Date.now()) / 86400_000;
    assert.ok(days > 13.9 && days <= 14, `Probezeit ${days} Tage`);
    assert.equal(me.quotas.find((q) => q.key === 'shopPhotos').limit, 12);
    assert.equal(me.quotas.find((q) => q.key === 'tryOns').limit, 10);
    // Abo-Funktion offen, Meldung verweist aufs Abo (es folgt keine Zahlung)
    const fit = await req('/v1/gemini/v1beta/models/gemini-nano-banana-2.1-image:generateContent', { token, method: 'POST', headers: { 'x-ks-kind': 'garment-fit', 'x-ks-ref': 'g_intro1' }, body: { contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }, { text: 'x' }] }] } });
    assert.notEqual(fit.status, 402);
    // Nach 14 Tagen: kostenlose Stufe, Teile bleiben
    d1(`UPDATE users SET trial_started_at = ${Date.now() - 15 * 86400_000} WHERE id = '${userId}'`, dir);
    d1(`UPDATE trial_devices SET trial_started_at = ${Date.now() - 15 * 86400_000}`, dir);
    me = (await req('/v1/me', { token })).json;
    assert.equal(me.user.plan, 'free');
    assert.equal(me.user.storeTrial, false);
    assert.equal(me.user.introTrial, false);
    assert.equal(me.quotas.find((q) => q.key === 'items').limit, 40);
    // Neu installiert auf demselben Gerät: keine zweite Probezeit
    const again = await req('/v1/auth/anonymous', { method: 'POST', body: { device }, headers: { 'cf-connecting-ip': '10.9.0.2' } });
    assert.equal((await req('/v1/me', { token: again.json.token })).json.user.plan, 'free');
    // Mit echtem Abo zählt das Abo
    assert.equal((await req('/v1/admin/plan', { method: 'POST', headers: { authorization: 'Bearer admin-test' }, body: { userId, plan: 'premium' } })).status, 200);
    me = (await req('/v1/me', { token })).json;
    assert.equal(me.user.plan, 'premium');
    assert.equal(me.user.introTrial, false);
  });
});

test('Einladen: Gratismonat für die Einladende erst, wenn die Eingeladene zahlt', async () => {
  mockMode = 'ok';
  const hook = (event) => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event } });
  const inviter = await newAccount({ device: 'android-reward-inviter-01' });
  const code = (await call('/v1/referral', { token: inviter.token })).json.code;
  const friend = await newAccount({ device: 'android-reward-friend-001' });
  const redeemed = await call('/v1/referral/redeem', { token: friend.token, method: 'POST', body: { code }, headers: { 'cf-connecting-ip': `198.51.100.${++ipCounter % 250}` } });
  assert.equal(redeemed.status, 200);
  assert.deepEqual(redeemed.json.inviteOffer, { iosCode: 'TUCKLYFREUNDIN', appleAppId: null }, 'Eingeladene bekommt das Store-Angebot');
  assert.equal((await call('/v1/me', { token: friend.token })).json.user.plan, 'free', 'kein Server-Geschenk für die Eingeladene');

  // Probezeit im Store (Preis 0): noch keine Belohnung
  const t0 = Date.now();
  await hook({ id: 'evt_rw_trial', type: 'INITIAL_PURCHASE', period_type: 'TRIAL', price: 0, app_user_id: friend.userId, product_id: 'plus_monthly', expiration_at_ms: t0 + 30 * 86400_000, event_timestamp_ms: t0 });
  assert.equal((await call('/v1/me', { token: inviter.token })).json.user.plan, 'free');
  // Erste Zahlung: Einladende (ohne Abo) bekommt einen Monat Plus mit Probezeit-Mengen
  await hook({ id: 'evt_rw_paid', type: 'RENEWAL', period_type: 'NORMAL', price: 6.99, app_user_id: friend.userId, product_id: 'plus_monthly', expiration_at_ms: t0 + 60 * 86400_000, event_timestamp_ms: t0 + 1 });
  const me = (await call('/v1/me', { token: inviter.token })).json;
  assert.equal(me.user.plan, 'plus');
  assert.equal(me.user.storeTrial, true, 'kleine Mengen der Probezeit');
  assert.equal(me.user.giftKind, 'inviter');
  assert.ok(Math.abs(me.user.giftUntil - (Date.now() + 30 * 86400_000)) < 60_000);
  assert.deepEqual(me.rewards, { months: 1, owed: 0 });
  // Zahlerin bekommt den Beginn fürs Jahresabo-Angebot
  assert.equal((await call('/v1/me', { token: friend.token })).json.user.paidSince, t0 + 1);
  // Weitere Zahlung: keine zweite Belohnung
  await hook({ id: 'evt_rw_paid2', type: 'RENEWAL', period_type: 'NORMAL', price: 6.99, app_user_id: friend.userId, product_id: 'plus_monthly', expiration_at_ms: t0 + 90 * 86400_000, event_timestamp_ms: t0 + 2 });
  assert.deepEqual((await call('/v1/me', { token: inviter.token })).json.rewards, { months: 1, owed: 0 });
  // Ende des Abos: Zeitpunkt fürs Rückhol-Angebot
  await hook({ id: 'evt_rw_end', type: 'EXPIRATION', app_user_id: friend.userId, product_id: 'plus_monthly', event_timestamp_ms: t0 + 3 });
  const ended = (await call('/v1/me', { token: friend.token })).json.user;
  assert.equal(ended.plan, 'free');
  assert.equal(ended.paidEndedAt, t0 + 3);
  assert.equal(ended.paidSince, null);
});

test('Einladen: zahlende Einladende bekommt die nächste Abbuchung verschoben, sonst eine Gutschrift', async () => {
  const hook = (event) => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event } });
  const t0 = Date.now();
  const pay = async (userId, id, product = 'plus_monthly') =>
    hook({ id, type: 'INITIAL_PURCHASE', period_type: 'NORMAL', price: 6.99, app_user_id: userId, product_id: product, expiration_at_ms: t0 + 30 * 86400_000, event_timestamp_ms: t0 });
  const invite = async (inviter, device) => {
    const code = (await call('/v1/referral', { token: inviter.token })).json.code;
    const friend = await newAccount({ device });
    assert.equal((await call('/v1/referral/redeem', { token: friend.token, method: 'POST', body: { code }, headers: { 'cf-connecting-ip': `198.51.100.${++ipCounter % 250}` } })).status, 200);
    return friend;
  };

  // Google: verschieben über RevenueCat
  const google = await newAccount({ device: 'android-reward-google-001' });
  await pay(google.userId, 'evt_rw_g');
  rcSubscriptions[google.userId] = { 'plus_monthly:monat': { store: 'play_store', expires_date: new Date(t0 + 20 * 86400_000).toISOString(), period_type: 'normal' } };
  const gf = await invite(google, 'android-reward-gfriend-01');
  await pay(gf.userId, 'evt_rw_gf');
  const defer = rcCalls.find((c) => c.path === `/v1/subscribers/${google.userId}/subscriptions/plus_monthly/defer`);
  assert.deepEqual(defer?.body, { extend_by_days: 30 });
  assert.deepEqual((await call('/v1/me', { token: google.token })).json.rewards, { months: 1, owed: 0 });

  // Apple ohne Transaktions-ID (oder Grenze erreicht): Gutschrift, die nach dem Abo-Ende zum Geschenkmonat wird
  const apple = await newAccount({ device: 'android-reward-apple-0001' });
  await pay(apple.userId, 'evt_rw_a');
  rcSubscriptions[apple.userId] = { plus_monthly: { store: 'app_store', expires_date: new Date(t0 + 20 * 86400_000).toISOString(), period_type: 'normal' } };
  const af = await invite(apple, 'android-reward-afriend-01');
  await pay(af.userId, 'evt_rw_af');
  assert.deepEqual((await call('/v1/me', { token: apple.token })).json.rewards, { months: 0, owed: 1 });
  await hook({ id: 'evt_rw_a_end', type: 'EXPIRATION', app_user_id: apple.userId, product_id: 'plus_monthly', event_timestamp_ms: t0 + 5 });
  const after = (await call('/v1/me', { token: apple.token })).json;
  assert.equal(after.user.plan, 'plus');
  assert.equal(after.user.giftKind, 'inviter');
  assert.deepEqual(after.rewards, { months: 1, owed: 0 });

  // Apple mit Transaktion: verlängern mit Grund „Sonstiges“
  const apple2 = await newAccount({ device: 'android-reward-apple-0002' });
  await pay(apple2.userId, 'evt_rw_a2');
  rcSubscriptions[apple2.userId] = { plus_monthly: { store: 'app_store', store_transaction_id: '2000001', expires_date: new Date(t0 + 20 * 86400_000).toISOString(), period_type: 'normal' } };
  const a2f = await invite(apple2, 'android-reward-afriend-02');
  await pay(a2f.userId, 'evt_rw_a2f');
  assert.deepEqual(rcCalls.find((c) => c.path === `/v1/subscribers/${apple2.userId}/subscriptions/2000001/extend`)?.body, { extend_by_days: 30, extend_reason_code: 2 });
});

test('Partner ohne Abo bekommt beim Beitreten einen Monat Plus (einmal je Gerät)', async () => {
  const anna = await newAccount({ device: 'android-reward-anna-00001' });
  await admin({ userId: anna.userId, plan: 'plus', period: 'month' });
  const ben = await newAccount({ device: 'android-reward-ben-000001' });
  await call('/v1/household', { token: anna.token, method: 'POST', body: { name: 'Anna' } });
  const join = async (who) => {
    const invite = await call('/v1/household/invite', { token: anna.token, method: 'POST' });
    return call('/v1/household/join', { token: who.token, method: 'POST', body: { code: invite.json.invite.code, name: 'Ben' }, headers: { 'cf-connecting-ip': `198.51.100.${++ipCounter % 250}` } });
  };
  assert.equal((await join(ben)).status, 200);
  const me = (await call('/v1/me', { token: ben.token })).json.user;
  assert.equal(me.plan, 'plus');
  assert.equal(me.giftKind, 'partner');
  assert.equal(me.storeTrial, true);
  // Austreten und neu angelegtes Konto auf demselben Handy: kein zweiter Monat
  assert.equal((await call('/v1/me', { token: ben.token, method: 'DELETE' })).status, 200);
  const again = await newAccount({ device: 'android-reward-ben-000001' });
  assert.equal((await join(again)).status, 200);
  assert.equal((await call('/v1/me', { token: again.token })).json.user.plan, 'free');
});

test('freiwillige E-Mail: Einwilligung, Double-Opt-in, Rückhol-Mail, Abmelden', async () => {
  const { token, userId } = await newAccount();
  assert.deepEqual((await call('/v1/marketing', { token })).json, { enabled: true, status: 'none' });
  // Ohne Einwilligung und mit kaputter Adresse: nichts.
  assert.equal((await call('/v1/marketing', { token, method: 'POST', body: { email: 'anna@example.de', lang: 'de' } })).status, 400);
  assert.equal((await call('/v1/marketing', { token, method: 'POST', body: { email: 'kaputt', consent: true } })).status, 400);
  const before = brevoMails.length;
  const sub = await call('/v1/marketing', { token, method: 'POST', body: { email: ' Anna@Example.de ', lang: 'de', consent: true } });
  assert.equal(sub.status, 200);
  assert.equal(sub.json.status, 'pending');
  assert.equal(sub.json.email, 'an•••@example.de');
  const confirmMail = brevoMails[before];
  assert.equal(confirmMail.to[0].email, 'anna@example.de');
  assert.match(confirmMail.subject, /bestätige/);
  const link = confirmMail.textContent.match(/(\/m\/confirm\?t=[\w-]+)/)[1];
  // Vor der Bestätigung keine Werbung (und unbestätigt bleibt die Adresse höchstens 7 Tage).
  const later = Date.now() + 40 * 86_400_000;
  const run = (now) => call('/v1/admin/marketing/run', { method: 'POST', headers: { authorization: 'Bearer admin-test' }, body: { now } });
  assert.equal((await run(Date.now() + 86_400_000)).json.sent, 0);
  // GET zeigt nur den Knopf (Link-Scanner bestätigen nicht), POST bestätigt.
  const page = await call(link);
  assert.equal(page.status, 200);
  assert.match(page.json, /<form method="post"/);
  assert.equal((await call('/v1/marketing', { token })).json.status, 'pending');
  const t = link.split('t=')[1];
  const confirmed = await call('/m/confirm', { method: 'POST', body: `t=${t}`, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(confirmed.status, 200);
  assert.match(confirmed.json, /Danke/);
  assert.equal((await call('/v1/marketing', { token })).json.status, 'confirmed');
  // Link nur einmal gültig.
  assert.equal((await call(link)).status, 404);

  // App heute geöffnet: keine Mail. 40 Tage später ohne App: „Dein Schrank hat noch so viel zu bieten“.
  assert.equal((await run(Date.now())).json.sent, 0);
  const count = brevoMails.length;
  assert.equal((await run(later)).json.sent, 1);
  const mail = brevoMails[count];
  assert.equal(mail.tags[0], 'inactive');
  assert.match(mail.headers['List-Unsubscribe'], /^<https:\/\/api\.test\/m\/unsub\?u=/);
  assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  // Abstand: am nächsten Tag nicht noch einmal.
  assert.equal((await run(later + 86_400_000)).json.sent, 0);

  // Abmelden per Link (One-Click-POST) löscht die Adresse.
  const unsub = mail.headers['List-Unsubscribe'].slice(1, -1).replace('https://api.test', '');
  assert.equal((await call(unsub.replace(/s=\w+/, 's=falsch'))).status, 404);
  const done = await call(unsub, { method: 'POST', body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(done.status, 200);
  assert.deepEqual((await call('/v1/marketing', { token })).json, { enabled: true, status: 'none' });

  // Widerruf in der App und Kontolöschung räumen auf.
  await call('/v1/marketing', { token, method: 'POST', body: { email: 'anna@example.de', lang: 'en', consent: true } });
  assert.equal((await call('/v1/marketing', { token, method: 'DELETE' })).json.status, 'none');
  assert.equal((await call('/v1/marketing', { token })).json.status, 'none');
  assert.ok(userId);
});

test('Kennzahlen: Schritte aus der App, Webhook-Ereignisse, Auswertung mit Trichter, Erlös und Löschen', async () => {
  const ADMIN = { authorization: 'Bearer admin-test' };
  const report = async () => (await call('/v1/admin/metrics', { headers: ADMIN })).json;
  assert.equal((await call('/v1/admin/metrics')).status, 401);
  const before = await report();

  const { token, userId } = await newAccount();
  assert.equal((await call('/v1/me', { token })).status, 200);
  // Unbekannte Namen und Freitext fallen weg; doppelte Meilensteine zählen je Konto einmal im Trichter.
  const sent = await call('/v1/metrics', {
    token,
    method: 'POST',
    body: { events: [{ name: 'consent' }, { name: 'items_1' }, { name: 'items_1' }, { name: 'offer_seen', kind: 'feature_gate' }, { name: 'nudge_sent', kind: 'streak' }, { name: 'nudge_open', kind: 'streak' }, { name: 'hack' }, { name: 'offer_seen', kind: 'Mein Name' }] },
  });
  assert.equal(sent.status, 200);
  assert.equal(sent.json.accepted, 7);
  assert.equal((await call('/v1/metrics', { method: 'POST', body: { events: [] } })).status, 401);

  const hook = (event) => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event } });
  const t0 = Date.now();
  await hook({ id: 'm1', type: 'INITIAL_PURCHASE', period_type: 'TRIAL', app_user_id: userId, product_id: 'plus_monthly', price: 0, expiration_at_ms: t0 + 14 * 86400_000, event_timestamp_ms: t0 });
  await hook({ id: 'm2', type: 'RENEWAL', period_type: 'NORMAL', app_user_id: userId, product_id: 'plus_monthly', price: 7.5, tax_percentage: 0.16, commission_percentage: 0.15, expiration_at_ms: t0 + 30 * 86400_000, event_timestamp_ms: t0 + 1000 });
  await hook({ id: 'm3', type: 'CANCELLATION', app_user_id: userId, product_id: 'plus_monthly', event_timestamp_ms: t0 + 2000 });
  await hook({ id: 'm4', type: 'EXPIRATION', app_user_id: userId, product_id: 'plus_monthly', event_timestamp_ms: t0 + 3000 });
  await hook({ id: 'm5', type: 'INITIAL_PURCHASE', period_type: 'NORMAL', app_user_id: userId, product_id: 'plus_monthly', price: 7.5, tax_percentage: 0.16, commission_percentage: 0.15, expiration_at_ms: t0 + 60 * 86400_000, event_timestamp_ms: t0 + 4000 });

  const r = await report();
  assert.equal(r.accounts.total, before.accounts.total + 1);
  assert.ok(r.active.dau >= 1);
  const step = (name) => r.funnel.window.find((f) => f.step === name).users - before.funnel.window.find((f) => f.step === name).users;
  assert.equal(step('signup'), 1);
  assert.equal(step('items_1'), 1);
  assert.equal(step('offer_seen'), 1);
  assert.equal(step('trial_start'), 1);
  assert.equal(step('paid'), 1);
  const ev = (name) => (r.events30[name] ?? 0) - (before.events30[name] ?? 0);
  assert.equal(ev('cancel'), 1);
  assert.equal(ev('expire'), 1);
  assert.equal(ev('return'), 1);
  assert.equal(ev('items_1'), 2);
  // Erlös: 2 × 7,50 × (1 − 0,16 − 0,15) USD in EUR
  assert.ok(Math.abs(r.money.revenueEur30 - before.money.revenueEur30 - 2 * 7.5 * 0.69 * 0.93) < 0.02);
  assert.ok(r.nudges30.some((n) => n.kind === 'streak' && n.sent >= 1 && n.opened >= 1));
  assert.ok(r.offers30.some((o) => o.kind === 'feature_gate'));
  assert.ok(Array.isArray(r.alerts));
  assert.ok(r.cohorts.length >= 1);

  const html = await worker.fetch('/v1/admin/metrics?format=html', { headers: ADMIN });
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type'), /text\/html/);
  assert.match(await html.text(), /Tuckly Kennzahlen/);

  // Konto löschen: Schritte und aktive Tage mit Konto-Bezug sind weg, die Tagessummen bleiben.
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  const after = await report();
  assert.equal(after.accounts.total, before.accounts.total);
  assert.equal(after.funnel.lifetime.find((f) => f.step === 'paid').users, before.funnel.lifetime.find((f) => f.step === 'paid').users);
  assert.equal((after.events30.cancel ?? 0) - (before.events30.cancel ?? 0), 1);
});

test('Kennzahlen: Nutzung je Funktion, Bilder je Nutzerin, nah am Limit, Zeit bis zum Schritt', async () => {
  const ADMIN = { authorization: 'Bearer admin-test' };
  const report = async () => (await call('/v1/admin/metrics', { headers: ADMIN })).json;
  const before = await report();
  const { token, userId } = await newAccount();
  assert.equal((await call('/v1/me', { token })).status, 200);
  const sent = await call('/v1/metrics', { token, method: 'POST', body: { events: [{ name: 'garment_added' }, { name: 'garment_added' }, { name: 'wear_logged', kind: 'today' }, { name: 'items_1' }] } });
  assert.equal(sent.json.accepted, 4);
  // Drei Anprobe-Fotos im Kostenprotokoll, Anproben-Zähler voll (alle Zeiträume, je nach Stufe des neuen Kontos).
  const month = new Date().toISOString().slice(0, 7);
  const now = Date.now();
  sql(PERSIST, `INSERT INTO usage (user_id, at, kind, model, cost_usd) VALUES ('${userId}', ${now}, 'try-on', 'm', 0.04), ('${userId}', ${now}, 'try-on', 'm', 0.04), ('${userId}', ${now}, 'try-on', 'm', 0.04)`);
  sql(PERSIST, `INSERT INTO counters (user_id, key, period, count) VALUES ('${userId}', 'tryOns', 'lifetime', 999), ('${userId}', 'tryOns', '${month}', 999)`);

  const r = await report();
  const feat = (rep, name) => rep.usage.features.find((f) => f.name === name) ?? { users: 0, count: 0, days: 0 };
  assert.equal(feat(r, 'garment_added').users - feat(before, 'garment_added').users, 1);
  assert.equal(feat(r, 'garment_added').count - feat(before, 'garment_added').count, 2);
  assert.equal(feat(r, 'wear_logged').days - feat(before, 'wear_logged').days, 1);
  assert.ok(r.usage.ai.some((a) => a.kind === 'try-on' && a.calls >= 3));
  const img = r.usage.perUser.find((p) => p.key === 'try-on');
  assert.ok(Object.values(img.byBucket).some((b) => b.max >= 3));
  const nearSum = (rep, key) => Object.values(rep.usage.nearLimit.find((q) => q.key === key).byBucket).reduce((a, b) => a + b.full, 0);
  assert.equal(nearSum(r, 'tryOns') - nearSum(before, 'tryOns'), 1);
  const anySum = (rep) => Object.values(rep.usage.nearAny).reduce((a, b) => a + b, 0);
  assert.ok(anySum(r) - anySum(before) >= 1);
  const t1 = (rep) => rep.usage.timeTo.find((t) => t.step === 'items_1').users;
  assert.equal(t1(r) - t1(before), 1);
  const md = await worker.fetch('/v1/admin/metrics?format=md', { headers: ADMIN });
  const text = await md.text();
  assert.match(text, /## Funktionen \(30 Tage\)/);
  assert.match(text, /## Nah am Limit/);
  assert.match(text, /## Zeit bis zum Schritt/);

  // Konto löschen nimmt auch die Nutzung je Funktion mit.
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  assert.equal(feat(await report(), 'garment_added').users, feat(before, 'garment_added').users);
});

/** SQL direkt auf der lokalen Datenbank eines Test-Workers. */
const sql = (dir, command) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'kleiderschrank', '--local', '--persist-to', dir, '--command', command], { stdio: 'ignore', env: { ...process.env, CI: '1' } });

test('Kennzahlen: Testkäufe, Prüfer-Code, Entwickler- und Altkonten zählen nicht mit, bleiben aber bestehen', async () => {
  const report = async () => (await call('/v1/admin/metrics', { headers: { authorization: 'Bearer admin-test' } })).json;
  const real = ({ generatedAt, hidden, ...rest }) => rest;
  const before = await report();
  const step = (token) => call('/v1/metrics', { token, method: 'POST', body: { events: [{ name: 'consent' }] } });

  // Testkauf (Sandbox): schaltet frei, zählt aber weder als Erlös noch als Konto, Verlängerung oder Kündigung.
  const sandbox = await newAccount();
  const t0 = Date.now();
  const hook = (event) => rcHook({ app_user_id: sandbox.userId, product_id: 'premium_monthly', environment: 'SANDBOX', tax_percentage: 0.16, commission_percentage: 0.15, expiration_at_ms: t0 + 86400_000, ...event });
  await hook({ id: 's1', type: 'INITIAL_PURCHASE', period_type: 'NORMAL', price: 11, event_timestamp_ms: t0 });
  await hook({ id: 's2', type: 'RENEWAL', period_type: 'NORMAL', price: 11, event_timestamp_ms: t0 + 1 });
  await hook({ id: 's3', type: 'CANCELLATION', event_timestamp_ms: t0 + 2 });
  await hook({ id: 's4', type: 'NON_RENEWING_PURCHASE', product_id: 'pack_tryons_20', transaction_id: 'tx_sandbox', price: 3.2, event_timestamp_ms: t0 + 3 });
  assert.equal((await call('/v1/me', { token: sandbox.token })).json.user.plan, 'premium');
  await step(sandbox.token);

  // Altkonto: vor dem Beginn der Zählung angelegt.
  const old = await newAccount();
  sql(PERSIST, `UPDATE users SET created_at = ${Date.parse('2019-12-31T12:00:00Z')} WHERE id = '${old.userId}'`);
  await step(old.token);

  // Store-Prüfung und Entwickler-Konto.
  const reviewer = await newAccount();
  assert.equal((await call('/v1/redeem', { token: reviewer.token, method: 'POST', body: { code: 'TESTCODE1234' } })).status, 200);
  await step(reviewer.token);
  const dev = await newAccount();
  const guard = (body) => call('/v1/admin/guard', { method: 'POST', headers: { authorization: 'Bearer admin-test' }, body });
  assert.equal((await guard({ devAccounts: [dev.userId] })).status, 200);
  await step(dev.token);

  const after = await report();
  assert.deepEqual(real(after), real(before));
  assert.equal(after.hidden.accounts, before.hidden.accounts + 4);
  assert.equal(after.hidden.since, '2020-01-01');
  assert.match(await (await worker.fetch('/v1/admin/metrics?format=md', { headers: { authorization: 'Bearer admin-test' } })).text(), /Nicht mitgezählt: \d+ Test- und Altkonten/);

  await guard({ devAccounts: null });

  // Echter Kauf zählt weiter.
  const paid = await newAccount();
  await rcHook({ id: 's5', type: 'INITIAL_PURCHASE', period_type: 'NORMAL', environment: 'PRODUCTION', app_user_id: paid.userId, product_id: 'premium_monthly', price: 11, expiration_at_ms: t0 + 86400_000, event_timestamp_ms: t0 });
  const last = await report();
  assert.ok(last.money.revenueEurTotal > before.money.revenueEurTotal);
  assert.equal(last.now.paying, before.now.paying + 1);
});

const rcHook = (event) => call('/v1/webhooks/revenuecat', { method: 'POST', headers: { authorization: WEBHOOK_AUTH }, body: { event } });
let extraTx = 0;
/** Einmalkauf wie RevenueCat ihn meldet (Preis in USD, Steuer/Provision wie im Store). */
const buyExtra = (userId, productId, extra = {}) =>
  rcHook({ id: `evt_x${++extraTx}`, type: 'NON_RENEWING_PURCHASE', app_user_id: userId, product_id: productId, transaction_id: `tx_${extraTx}`, price: 3.2, tax_percentage: 0.16, commission_percentage: 0.15, event_timestamp_ms: Date.now(), ...extra });

test('Zusatzkäufe: Anproben-Paket und Modell-Wechsel per Webhook, je Kauf einmal, Erstattung nimmt Unverbrauchtes zurück', async () => {
  mockMode = 'ok';
  const { token, userId } = await paidAccount('plus');
  // Schalter: standardmäßig aus, die App zeigt nichts
  assert.deepEqual((await call('/v1/me', { token })).json.extras, { packs: false, gifts: false });

  const before = (await quota(token, 'tryOns')).limit;
  const bought = await buyExtra(userId, 'pack_tryons_20');
  assert.equal(bought.status, 200);
  assert.equal(bought.json.pack, 'tryOns20');
  assert.equal((await quota(token, 'tryOns')).limit, before + 20);
  // Wiederholte Meldung desselben Kaufs bucht nicht doppelt
  assert.equal((await rcHook({ id: 'evt_again', type: 'NON_RENEWING_PURCHASE', app_user_id: userId, product_id: 'pack_tryons_20', transaction_id: `tx_${extraTx}`, price: 3.2 })).json.duplicate, true);
  assert.equal((await quota(token, 'tryOns')).limit, before + 20);
  // Kein Abo-Wechsel durch den Einmalkauf
  assert.equal((await call('/v1/me', { token })).json.user.plan, 'plus');

  // Erstattung: 20 unverbraucht → zurück
  const refund = await rcHook({ id: 'evt_refund', type: 'CANCELLATION', app_user_id: userId, product_id: 'pack_tryons_20', transaction_id: `tx_${extraTx}`, price: -3.2 });
  assert.equal(refund.json.refunded, true);
  assert.equal((await quota(token, 'tryOns')).limit, before);

  // Modell-Wechsel: Plus hat einen im Jahr; danach erst mit gekauftem Wechsel
  assert.equal((await gemini(token, 'avatar')).status, 200);
  assert.equal((await gemini(token, 'avatar')).status, 402);
  assert.equal((await quota(token, 'avatars')).limit, 1);
  assert.equal((await buyExtra(userId, 'pack_avatar_change:base', { price: 10.7 })).json.pack, 'avatarChange');
  assert.equal((await quota(token, 'avatars')).limit, 2);
  assert.equal((await gemini(token, 'avatar')).status, 200);
  assert.equal((await gemini(token, 'avatar-back')).status, 200);
  const third = await gemini(token, 'avatar');
  assert.equal(third.status, 402);
  assert.equal(third.json.error.quota, 'avatars');
});

test('Abo verschenken: Gutschein per Kauf, einlösen, verlängern, Abo geht vor, Erstattung macht offenen Gutschein ungültig', async () => {
  const buyer = await newAccount();
  assert.equal((await buyExtra(buyer.userId, 'gift_plus_3m', { price: 21.4 })).json.gift, 'plus3');
  assert.equal((await buyExtra(buyer.userId, 'gift_plus_12m', { price: 64.2 })).json.gift, 'plus12');
  const list = (await call('/v1/extras', { token: buyer.token })).json;
  assert.equal(list.giftCodes.length, 2);
  assert.match(list.giftCodes[0].code, /^TG-[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  assert.ok(list.giftCodes.every((g) => g.status === 'open'));
  // Käuferin bleibt kostenlos (Geschenk ist kein eigenes Abo)
  assert.equal((await call('/v1/me', { token: buyer.token })).json.user.plan, 'free');
  const code3 = list.giftCodes.find((g) => g.gift === 'plus3').code;
  const code12 = list.giftCodes.find((g) => g.gift === 'plus12').code;

  const friend = await newAccount();
  const redeem = (t, code) => call('/v1/redeem', { token: t, method: 'POST', body: { code } });
  const ok = await redeem(friend.token, code3.toLowerCase().replace(/-/g, ' '));
  assert.equal(ok.status, 200);
  assert.equal(ok.json.plan, 'plus');
  const days = (ok.json.expiresAt - Date.now()) / 86400_000;
  assert.ok(days > 91 && days <= 92, `${days} Tage`);
  const me = (await call('/v1/me', { token: friend.token })).json;
  assert.equal(me.user.plan, 'plus');
  assert.equal(me.user.storeTrial, false, 'Geschenk = volle Mengen');
  assert.equal((await redeem(friend.token, code3)).status, 409);
  // Zweites Geschenk derselben Stufe verlängert
  const longer = await redeem(friend.token, code12);
  assert.equal(longer.status, 200);
  assert.ok(longer.json.expiresAt - ok.json.expiresAt > 360 * 86400_000);
  const status = (await call('/v1/extras', { token: buyer.token })).json.giftCodes;
  assert.ok(status.every((g) => g.status === 'redeemed'));

  // Laufendes Store-Abo geht vor
  assert.equal((await buyExtra(buyer.userId, 'gift_premium_12m', { price: 107 })).json.gift, 'premium12');
  const premiumCode = (await call('/v1/extras', { token: buyer.token })).json.giftCodes.find((g) => g.gift === 'premium12').code;
  const subscriber = await paidAccount('plus');
  const blocked = await redeem(subscriber.token, premiumCode);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.json.error.reason, 'subscribed');

  // Erstattung: offener Gutschein wird ungültig
  await rcHook({ id: 'evt_gift_refund', type: 'CANCELLATION', app_user_id: buyer.userId, product_id: 'gift_premium_12m', transaction_id: `tx_${extraTx}`, price: -107 });
  const stranger = await newAccount();
  assert.equal((await redeem(stranger.token, premiumCode)).status, 400);
  assert.equal((await call('/v1/extras', { token: buyer.token })).json.giftCodes.find((g) => g.gift === 'premium12').status, 'revoked');

  // Durchprobieren wird gebremst
  for (let i = 0; i < 9; i++) assert.equal((await redeem(stranger.token, 'TG-AAAAA-AAAAA')).status, 400);
  assert.equal((await redeem(stranger.token, 'TG-AAAAA-AAAAB')).status, 429);
});

test('Automatische Freischaltung: Marktplatz ab 5.000 aktiven Konten an 7 Tagen und 1.000 Teilen zum Verkaufen', async () => {
  const seed = (dir, n, forSale) => {
    const now = Date.now();
    sql(dir, `WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${n}) INSERT INTO users (id, token_hash, created_at, last_seen_at, for_sale) SELECT 'u_seed' || i, 'h' || i, ${now}, ${now - 86400_000}, CASE WHEN i <= 100 THEN ${forSale / 100} ELSE 0 END FROM s`);
    const days = [];
    for (let d = 1; d <= 6; d++) days.push(`('${new Date(now - d * 86400_000).toISOString().slice(0, 10)}', ${n}, ${forSale}, ${now})`);
    sql(dir, `INSERT INTO rollout_metrics (day, mau, for_sale, at) VALUES ${days.join(', ')}`);
  };
  const run = (w) => w.fetch('/v1/admin/rollout', { method: 'POST', headers: { authorization: 'Bearer admin-test', 'content-type': 'application/json' }, body: '{"run":true}' }).then((r) => r.json());
  const marketOn = async (w) => {
    const acc = await (await w.fetch('/v1/auth/anonymous', { method: 'POST', headers: { 'cf-connecting-ip': '10.7.7.7' } })).json();
    return (await (await w.fetch('/v1/market/status', { headers: { authorization: `Bearer ${acc.token}` } })).json()).enabled;
  };

  // Ohne Stripe-Schlüssel: nur Nachricht, Marktplatz bleibt aus
  await withWorker({ ADMIN_TOKEN: 'admin-test', MARKET_ENABLED: '0' }, async (w, dir) => {
    seed(dir, 5000, 1200);
    const res = await run(w);
    assert.equal(res.measured, true);
    // Shop-Partner erreichen die Schwelle auch, es fehlt aber noch ein Partner mit Produkten.
    assert.deepEqual(res.notified, ['market', 'partners']);
    assert.deepEqual(res.enabled, []);
    assert.equal(await marketOn(w), false);
    const status = await (await w.fetch('/v1/admin/rollout', { headers: { authorization: 'Bearer admin-test' } })).json();
    assert.equal(status.rules[0].streak, 7);
    assert.deepEqual(status.rules[0].missing, ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']);
  });

  // Mit Stripe: schaltet sich ein; zu wenig Teile zum Verkaufen: bleibt aus
  await withWorker({ ADMIN_TOKEN: 'admin-test', MARKET_ENABLED: '0', STRIPE_SECRET_KEY: 'sk', STRIPE_WEBHOOK_SECRET: 'wh' }, async (w, dir) => {
    seed(dir, 5000, 500);
    assert.deepEqual((await run(w)).enabled, []);
    assert.equal(await marketOn(w), false);
    sql(dir, 'UPDATE users SET for_sale = 10 WHERE id IN (SELECT id FROM users LIMIT 120)');
    sql(dir, 'UPDATE rollout_metrics SET for_sale = 1200');
    assert.deepEqual((await run(w)).enabled, ['market']);
    assert.equal(await marketOn(w), true);
    // Von Hand aus bleibt aus, auch wenn die Schwelle weiter erfüllt ist
    const off = await w.fetch('/v1/admin/rollout', { method: 'POST', headers: { authorization: 'Bearer admin-test', 'content-type': 'application/json' }, body: '{"feature":"market","enabled":false}' });
    assert.equal(off.status, 200);
    assert.deepEqual((await run(w)).enabled, []);
    assert.equal(await marketOn(w), false);
  });
});

test('Shop-Partner: aus ohne Schalter, Import, Angebote, Bild, Klick, automatische Freischaltung', async () => {
  const product = (sku, over = {}) => ({ sku, gapId: 'trench', title: `Trenchcoat ${sku}`, priceCents: 9999, currency: 'EUR', imageUrl: 'https://img.example.com/1.jpg', linkUrl: 'https://track.example.com/go?p=1', ...over });
  const admin = { authorization: 'Bearer admin-test', 'content-type': 'application/json' };
  await withWorker({ ADMIN_TOKEN: 'admin-test', PARTNERS_ENABLED: '0', ALLOW_INSECURE_FETCH: '1' }, async (w, dir) => {
    const acc = await (await w.fetch('/v1/auth/anonymous', { method: 'POST', headers: { 'cf-connecting-ip': '10.8.8.8' } })).json();
    const auth = { authorization: `Bearer ${acc.token}`, 'content-type': 'application/json' };
    const offers = async (q) => (await w.fetch(`/v1/partners/offers?${q}`, { headers: auth })).json();
    const put = (id, body, headers = admin) => w.fetch(`/v1/admin/partners/${id}`, { method: 'PUT', headers, body: JSON.stringify(body) });
    const partner = { name: 'Testshop', countries: ['DE', 'AT'], clickParam: 'clickref', tryOn: true };

    assert.equal((await put('testshop', { partner, products: [product('1')] }, auth)).status, 401);
    const saved = await (await put('testshop', { partner, products: [product('1', { gender: 'women', oldPriceCents: 12999 }), product('2', { gender: 'men' }), product('3', { linkUrl: 'http://unsicher.example.com' })] })).json();
    assert.deepEqual(saved, { saved: 2, rejected: 1 });
    // Leerer Feed überschreibt nichts
    assert.equal((await put('testshop', { partner, products: [] })).status, 400);

    // Aus: keine Angebote, kein Klick
    assert.deepEqual(await offers('gaps=trench&country=DE'), { enabled: false, offers: {} });
    assert.equal((await w.fetch('/v1/partners/click', { method: 'POST', headers: auth, body: '{"id":"x"}' })).status, 404);

    // Schwelle erreicht und Partner da: schaltet sich selbst ein
    const now = Date.now();
    sql(dir, `WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < 1000) INSERT INTO users (id, token_hash, created_at, last_seen_at) SELECT 'u_seed' || i, 'h' || i, ${now}, ${now - 86400_000} FROM s`);
    sql(dir, `INSERT INTO rollout_metrics (day, mau, for_sale, at) VALUES ${[1, 2, 3, 4, 5, 6].map((d) => `('${new Date(now - d * 86400_000).toISOString().slice(0, 10)}', 1000, 0, ${now})`).join(', ')}`);
    const run = await (await w.fetch('/v1/admin/rollout', { method: 'POST', headers: admin, body: '{"run":true}' })).json();
    assert.deepEqual(run.enabled, ['partners']);

    const women = await offers('gaps=trench,jeans,quatsch&country=DE&gender=women');
    assert.equal(women.enabled, true);
    assert.deepEqual(Object.keys(women.offers), ['trench']);
    assert.equal(women.offers.trench.length, 1);
    const offer = women.offers.trench[0];
    assert.equal(offer.partner, 'Testshop');
    assert.equal(offer.oldPriceCents, 12999);
    // Der Shop-Link steht nicht in der Liste
    assert.ok(!JSON.stringify(women).includes('example.com'));
    assert.equal((await offers('gaps=trench&country=DE')).offers.trench.length, 2);
    assert.deepEqual((await offers('gaps=trench&country=FR')).offers, {});

    // Klick: Link mit Kennung des Basics, nur Tagessumme
    const click = await (await w.fetch('/v1/partners/click', { method: 'POST', headers: auth, body: JSON.stringify({ id: offer.id }) })).json();
    assert.equal(click.url, 'https://track.example.com/go?p=1&clickref=tuckly-trench');
    const report = await (await w.fetch('/v1/admin/partners', { headers: admin })).json();
    assert.deepEqual(report.clicks30, [{ partnerId: 'testshop', gapId: 'trench', clicks: 1 }]);

    // Bild über den eigenen Server, nur echte Bilder
    sql(dir, `UPDATE partner_products SET image_url = 'http://127.0.0.1:${IMAGE_PORT}/img/d01.png' WHERE id = '${offer.id}'`);
    const img = await w.fetch(offer.image);
    assert.equal(img.status, 200);
    assert.match(img.headers.get('content-type'), /^image\//);
    await img.arrayBuffer();
    assert.equal((await w.fetch('/v1/partners/image/pp_000000000000000000000000')).status, 404);

    // Alte Preise verschwinden von selbst
    sql(dir, `UPDATE partner_products SET updated_at = ${now - 4 * 86400_000}`);
    assert.deepEqual((await offers('gaps=trench&country=DE')).offers, {});
    assert.equal((await w.fetch('/v1/admin/partners/testshop', { method: 'DELETE', headers: admin })).status, 200);
  });
});

test('Reise teilen: Buchungsmail → Reise-Entwurf, Screenshot lesen mit festem Modell', async () => {
  mockMode = 'ok';
  const { token, userId } = await paidAccount();
  const day = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  const ld = JSON.stringify({
    '@context': 'http://schema.org',
    '@type': 'LodgingReservation',
    reservationNumber: '4711',
    underName: { '@type': 'Person', name: 'Anna Beispiel' },
    reservationFor: { '@type': 'LodgingBusiness', name: 'Hotel Sacher', address: { '@type': 'PostalAddress', addressLocality: 'Wien', addressCountry: 'AT' } },
    checkinDate: `${day(30)}T15:00:00+01:00`,
    checkoutDate: `${day(34)}T11:00:00+01:00`,
  });
  const raw = [
    'From: Booking.com <noreply@booking.com>',
    'To: anna@example.com',
    'Subject: Ihre Buchung ist bestätigt',
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8',
    '',
    `<html><head><script type="application/ld+json">${ld}</script></head><body>Danke für Ihre Buchung!</body></html>`,
  ].join('\r\n');
  const created = await call('/v1/mail/address', { token, method: 'POST' });
  const address = created.json.address;
  const ingest = async () =>
    (
      await worker.fetch(`/v1/admin/mail/ingest?to=${encodeURIComponent(address)}`, {
        method: 'POST',
        body: raw,
        headers: { authorization: 'Bearer admin-test', 'x-mail-from': 'noreply@booking.com', 'content-type': 'message/rfc822' },
      })
    ).json();
  const before = mailCalls;
  assert.deepEqual(await ingest(), { status: 'trip', items: 0, skipped: 0, shop: 'Booking.com' });
  assert.equal(mailCalls, before); // ohne KI
  const list = (await call('/v1/trip-inbox', { token })).json.items;
  assert.equal(list.length, 1);
  // Nur Ort und Daten: kein Name, keine Buchungsnummer
  assert.deepEqual(list[0].draft, { places: [{ name: 'Wien', country: 'AT' }], start: day(30), end: day(34) });
  assert.equal(JSON.stringify(list[0]).includes('Anna'), false);
  assert.equal((await call(`/v1/trip-inbox/${list[0].id}`, { token, method: 'DELETE' })).status, 200);
  assert.equal((await call('/v1/trip-inbox', { token })).json.items.length, 0);
  // Höchstens 5 warten
  for (let i = 0; i < 7; i++) await ingest();
  assert.equal((await call('/v1/trip-inbox', { token })).json.items.length, 5);

  // Screenshot lesen: nur Haiku mit kurzer Antwort, Abo-Funktion
  const msg = [{ role: 'user', content: 'x' }];
  const ask = (t, body) => call('/v1/anthropic/v1/messages', { token: t, method: 'POST', headers: { 'x-ks-kind': 'trip-read', 'x-ks-ref': 'tr_1' }, body });
  assert.equal((await ask(token, { model: 'claude-opus-5-5', max_tokens: 500, messages: msg })).status, 400);
  assert.equal((await ask(token, { model: 'claude-haiku-5-5', max_tokens: 601, messages: msg })).status, 400);
  assert.equal((await ask(token, { model: 'claude-haiku-5-5', max_tokens: 600, messages: msg })).status, 200);
  const free = await newAccount({ device: 'android-trip-free-000001' });
  await admin({ userId: free.userId, plan: 'free' });
  assert.equal((await ask(free.token, { model: 'claude-haiku-5-5', max_tokens: 600, messages: msg })).status, 402);
  // Konto löschen räumt die Entwürfe mit weg
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  const again = await call('/v1/trip-inbox', { token });
  assert.ok(again.status === 401 || again.json.items?.length === 0, `nach dem Löschen: ${again.status}`);
  void userId;
});

test('Eigenen Anlass beschreiben: nur Haiku, kurze Anfrage, für alle Stufen mit Tagesgrenze', async () => {
  const { token, userId } = await newAccount({ device: 'android-occasion-000001' });
  await admin({ userId, plan: 'free' });
  const ask = (body) => call('/v1/anthropic/v1/messages', { token, method: 'POST', headers: { 'x-ks-kind': 'occasion-read', 'x-ks-ref': 'oc_1' }, body });
  const ok = { model: 'claude-haiku-5-5', max_tokens: 600, messages: [{ role: 'user', content: 'Gartenparty' }] };
  assert.equal((await ask({ ...ok, model: 'claude-opus-5-5' })).status, 400);
  assert.equal((await ask({ ...ok, max_tokens: 601 })).status, 400);
  assert.notEqual((await ask({ ...ok, messages: [{ role: 'user', content: 'x'.repeat(30_000) }] })).status, 200);
  assert.equal((await ask(ok)).status, 200);
});

// ── Freunde, Gruppen, Outfit-Fragen ─────────────────────────────────────────────

const askBody = (extra = {}) => ({
  question: 'Passen die <b>Schuhe</b>?',
  view: 'collage',
  aspect: 0.8,
  images: [{ mime: 'image/png', data: PNG }, { mime: 'image/png', data: PNG }],
  options: [{ title: 'Kleid', parts: [{ category: 'dresses', garmentId: 'g_dress' }, { category: 'shoes', garmentId: 'g_shoes' }], slots: [{ ...slotOf(0), part: 0 }, { ...slotOf(1), part: 1 }] }],
  ...extra,
});
const pushTo = (n) => `ExponentPushToken[${n.padEnd(12, 'x')}]`;

/** Konto mit Name, zugestimmten Regeln und Push-Adresse. */
async function person(name) {
  const acc = await newAccount();
  // Eigene Adresse je Person: Die Anfragebremse je Adresse zählt sonst alle Tests zusammen.
  const headers = { 'cf-connecting-ip': `10.9.0.${++ipCounter}` };
  const f = (path, method = 'GET', body) => call(`/v1/friends${path}`, { token: acc.token, method, body, headers });
  const res = await f('/profile', 'PUT', { name, rules: true });
  assert.equal(res.status, 200);
  assert.equal((await f('/push', 'POST', { token: pushTo(name), lang: 'de' })).status, 200);
  return { ...acc, name, f, see: async () => (await f('')).json };
}
async function connect(a, b) {
  const { code } = (await a.f('/invites', 'POST')).json;
  assert.equal((await b.f(`/invites/${code}/accept`, 'POST')).status, 200);
  return code;
}
/** Push läuft nach der Antwort weiter. */
async function pushed(filter) {
  for (let i = 0; i < 40; i++) {
    const hit = pushes.find(filter);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 50));
  }
  return assert.fail('Push fehlt');
}

test('Freunde: Name und Regeln, Einladung gilt einmal, Gruppen nur mit Zustimmung, Anfrage in der Gruppe', async () => {
  const bare = await newAccount();
  const anon = (path, method = 'GET', body) => call(`/v1/friends${path}`, { token: bare.token, method, body });
  assert.deepEqual((await anon('')).json.profile, null);
  assert.equal((await anon('/invites', 'POST')).json.error.reason, 'profile');
  assert.equal((await anon('/profile', 'PUT', { name: 'Nora' })).json.error.reason, 'rules');
  assert.equal((await anon('/profile', 'PUT', { name: 'Schlampe', rules: true })).json.error.reason, 'words');

  const marie = await person('Marie');
  const lena = await person('Lena');
  const sophie = await person('Sophie');

  // Einladung: Link über tuckly.de, Vorschau, eigene Einladung, einmal gültig
  const inv = (await marie.f('/invites', 'POST')).json;
  assert.equal(inv.url, `https://tuckly.test/i/${inv.code}`);
  assert.equal((await marie.f(`/invites/${inv.code}`)).json.error.reason, 'invite_own');
  assert.deepEqual((await lena.f(`/invites/${inv.code}`)).json, { userId: marie.userId, name: 'Marie', already: false });
  const page = await publicFetch(`/i/${inv.code}`);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('Marie möchte sich mit dir verbinden') && page.text.includes(`kleiderschrank://friends/join?code=${inv.code}`) && !page.text.includes('<script'));
  const joined = await lena.f(`/invites/${inv.code}/accept`, 'POST');
  assert.equal(joined.json.friends[0].name, 'Marie');
  assert.equal((await sophie.f(`/invites/${inv.code}/accept`, 'POST')).json.error.reason, 'invite_unknown');
  assert.equal((await publicFetch(`/i/${inv.code}`)).status, 410);
  assert.equal((await pushed((p) => p.to === pushTo('Marie'))).title, 'Lena ist jetzt mit dir verbunden');
  await connect(marie, sophie);

  // Gruppe: nur Freunde, Eingeladene stimmen zu; danach können sich Lena und Sophie verbinden
  assert.equal((await marie.f('/groups', 'POST', { name: 'Büro', members: [bare.userId] })).json.error.reason, 'person');
  const group = (await marie.f('/groups', 'POST', { name: 'Büro', members: [lena.userId, sophie.userId] })).json.groups[0];
  assert.deepEqual(group.members.map((m) => [m.name, m.pending]), [['Marie', false], ['Lena', true], ['Sophie', true]].sort((a, b) => group.members.findIndex((m) => m.name === a[0]) - group.members.findIndex((m) => m.name === b[0])));
  assert.equal((await lena.see()).groups[0].invited, true);
  assert.equal((await lena.see()).groups[0].invitedBy, 'Marie');
  assert.equal((await lena.f('/requests', 'POST', { userId: sophie.userId })).status, 404, 'vor dem Beitritt nicht erreichbar');
  await lena.f(`/groups/${group.id}/join`, 'POST');
  await sophie.f(`/groups/${group.id}/join`, 'POST');
  assert.equal((await lena.f('/requests', 'POST', { userId: sophie.userId })).status, 200);
  assert.equal((await sophie.see()).requests[0].name, 'Lena');
  assert.deepEqual((await sophie.f(`/requests/${lena.userId}`, 'POST')).json.friends.map((f) => f.name).sort(), ['Lena', 'Marie']);
  assert.equal((await lena.f(`/groups/${group.id}`, 'PATCH', { name: 'x' })).status, 403);
  assert.equal((await marie.f(`/groups/${group.id}`, 'PATCH', { name: 'Team', remove: [sophie.userId] })).json.groups[0].members.length, 2);
  assert.equal((await sophie.see()).groups.length, 0);

  // Gründerin löscht ihr Konto: Gruppe und Verbindungen sind weg
  assert.equal((await call('/v1/me', { token: marie.token, method: 'DELETE' })).status, 200);
  const left = await lena.see();
  assert.equal(left.groups.length, 0);
  assert.deepEqual(left.friends.map((f) => f.name), ['Sophie']);
});

test('Outfit-Fragen: an Freunde und Gruppe, Antworten, wer was sieht, tragen, blockieren, melden, Ablauf', async () => {
  const owner = await person('Maja');
  const a = await person('Anke');
  const b = await person('Britta');
  const c = await person('Carla');
  const stranger = await person('Fremd');
  for (const p of [a, b, c]) await connect(owner, p);
  const groupId = (await owner.f('/groups', 'POST', { name: 'Hochzeit', members: [b.userId, c.userId] })).json.groups[0].id;
  await b.f(`/groups/${groupId}/join`, 'POST');

  // Ungültig: niemand gewählt, fremde Person, kein Bild, Beschimpfung
  assert.equal((await owner.f('/asks', 'POST', askBody())).json.error.reason, 'to');
  assert.equal((await owner.f('/asks', 'POST', askBody({ to: [stranger.userId] }))).json.error.reason, 'person');
  assert.equal((await owner.f('/asks', 'POST', askBody({ to: [a.userId], images: [{ mime: 'image/png', data: btoa('<svg>') }, { mime: 'image/png', data: PNG }] }))).status, 400);
  assert.equal((await owner.f('/asks', 'POST', askBody({ to: [a.userId], question: 'fuck?' }))).json.error.reason, 'words');

  const sent = await owner.f('/asks', 'POST', askBody({ to: [a.userId], groups: [groupId] }));
  assert.equal(sent.status, 201);
  assert.equal(sent.json.url, null);
  const { id } = sent.json;
  const note = await pushed((p) => p.to === pushTo('Anke') && p.data.path === `/friends/ask/${id}`);
  assert.equal(note.title, 'Maja fragt dich');
  assert.equal(note.channelId, 'friends');
  await pushed((p) => p.to === pushTo('Britta') && p.data.path === `/friends/ask/${id}`);

  // Sichtbar für Anke (direkt) und Britta (Gruppe), nicht für Carla (Gruppe noch nicht angenommen) und Fremde
  const seenByA = (await a.see()).asks[0];
  assert.equal(seenByA.from.name, 'Maja');
  assert.ok(!JSON.stringify(seenByA).includes('g_dress'), 'Teil-Kennungen bleiben privat');
  assert.deepEqual([seenByA.to, seenByA.link, seenByA.seen], [[], null, false]);
  assert.equal((await b.see()).asks[0].groupIds[0], groupId);
  assert.equal((await c.see()).asks.length, 0);
  assert.equal((await stranger.see()).asks.length, 0);
  const img = await publicFetch(`${new URL(seenByA.images).pathname}/1`);
  assert.equal(img.status, 200);
  assert.equal((await publicFetch(`${new URL(seenByA.images).pathname}/2`)).status, 404);

  // Antworten: passende Art, ändern, rückgängig; Direkte sehen nur sich, Gruppe die Gruppe, Erstellerin alle
  assert.equal((await a.f(`/asks/${id}/answer`, 'PUT', { kind: 'pick', option: 0 })).json.error.reason, 'answer');
  assert.equal((await stranger.f(`/asks/${id}/answer`, 'PUT', { kind: 'heart' })).status, 404);
  assert.equal((await owner.f(`/asks/${id}/answer`, 'PUT', { kind: 'heart' })).status, 404, 'eigenes Outfit nicht');
  assert.equal((await a.f(`/asks/${id}/seen`, 'POST')).status, 200);
  await a.f(`/asks/${id}/answer`, 'PUT', { kind: 'change' });
  assert.equal((await a.f(`/asks/${id}/answer`, 'DELETE')).json.asks[0].myAnswer, null);
  const tip = await a.f(`/asks/${id}/answer`, 'PUT', { kind: 'change', part: 1, wish: 'lighter', message: ' Die weißen? ' });
  assert.deepEqual(tip.json.asks[0].myAnswer, { kind: 'change', part: 1, wish: 'lighter', message: 'Die weißen?' });
  await b.f(`/asks/${id}/answer`, 'PUT', { kind: 'heart' });
  assert.equal((await b.see()).asks[0].answers.length, 1, 'Britta sieht Ankes direkte Antwort nicht');
  const mine = (await owner.see()).asks[0];
  assert.equal(mine.answers.length, 2);
  assert.equal(mine.unread, 2);
  assert.equal(mine.options[0].parts[1].garmentId, 'g_shoes');
  await owner.f(`/asks/${id}/seen`, 'POST');
  assert.equal((await owner.see()).asks[0].unread, 0);

  // Heute tragen + Bescheid sagen
  await owner.f(`/asks/${id}/worn`, 'POST', { state: 'changed' });
  assert.equal((await pushed((p) => p.to === pushTo('Anke') && p.title.includes('Tipp'))).title, 'Maja hat einen Tipp übernommen');
  assert.equal((await a.see()).asks[0].worn, 'changed');

  // Blockieren: beide sehen nichts mehr voneinander, die Liste lässt sich aufheben
  const blocked = (await b.f('/blocks', 'POST', { userId: owner.userId })).json;
  assert.deepEqual([blocked.friends.length, blocked.asks.length, blocked.blocked[0].name], [0, 0, 'Maja']);
  assert.ok(!(await owner.see()).friends.some((f) => f.name === 'Britta'));
  assert.deepEqual((await owner.see()).blocked, []);

  // Melden: verschwindet bei der Meldenden, nach drei Meldungen für alle, Prüfung hebt auf oder löscht
  await a.f(`/asks/${id}/report`, 'POST', { reason: 'insult' });
  assert.equal((await a.see()).asks.length, 0);
  const { url } = (await owner.f(`/asks/${id}/link`, 'POST')).json;
  const linkPath = new URL(url).pathname;
  assert.ok((await publicFetch(`${linkPath}/report`)).text.includes('Was stimmt hier nicht?'));
  for (const ip of ['198.51.100.1', '198.51.100.1', '198.51.100.2']) assert.equal((await publicFetch(`${linkPath}/report`, { method: 'POST', form: 'reason=person', ip })).status, 200);
  assert.equal((await publicFetch(linkPath)).status, 410, 'nach drei verschiedenen Meldungen verborgen');
  const reports = async (body) => call('/v1/admin/friends/reports', { headers: { authorization: 'Bearer admin-test' }, method: body ? 'POST' : 'GET', body });
  assert.equal((await call('/v1/admin/friends/reports')).status, 401);
  const open = (await reports()).json.reports;
  assert.equal(open.length, 3);
  assert.ok(open[0].hidden && open[0].excerpt.includes('Schuhe') && open[0].images.length === 2);
  await reports({ id: open[0].id, action: 'keep' });
  assert.equal((await reports()).json.reports.length, 0);
  assert.equal((await publicFetch(linkPath)).status, 200);

  // Sperren: Inhalte weg, kein Senden mehr
  await publicFetch(`${linkPath}/report`, { method: 'POST', form: 'reason=insult', ip: '198.51.100.7' });
  await reports({ id: (await reports()).json.reports[0].id, action: 'ban' });
  assert.equal((await owner.see()).asks.length, 0);
  assert.equal((await publicFetch(`${new URL(seenByA.images).pathname}/0`)).status, 404);
  assert.equal((await owner.f('/asks', 'POST', askBody({ to: [a.userId] }))).json.error.reason, 'banned');

  // Ablauf nach 7 Tagen, zurückziehen sofort
  const later = (await a.f('/asks', 'POST', askBody({ link: true }))).json;
  const back = (await a.f('/asks', 'POST', askBody({ link: true }))).json;
  assert.equal((await a.f(`/asks/${back.id}`, 'DELETE')).status, 200);
  assert.equal((await publicFetch(new URL(back.url).pathname)).status, 410);
  assert.equal((await reports({ run: true, now: Date.now() + 8 * 86400_000 })).json.removed, 1);
  assert.equal((await publicFetch(new URL(later.url).pathname)).status, 410);
});

test('Outfit-Frage über den Link: Seite ohne Skript, Herz, „Lieber anders“ mit Tipp, Wahl A–B, Grenzen, Sprache', async () => {
  const owner = await person('Ida');
  const { id, url } = (await owner.f('/asks', 'POST', askBody({ link: true }))).json;
  assert.match(url, /^https:\/\/tuckly\.test\/f\//);
  const path = new URL(url).pathname;
  const page = await publicFetch(path);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  assert.ok(page.text.includes('Ida fragt dich') && page.text.includes('Passen die &lt;b&gt;Schuhe&lt;/b&gt;?') && !page.text.includes('<script') && !page.text.includes('g_dress'));

  // Lieber anders → Tipp-Seite → Tipp; Name und Stimme bleiben eine
  const first = await publicFetch(path, { method: 'POST', form: 'kind=change&name=Jule', ip: '203.0.113.50' });
  assert.equal(first.status, 303);
  assert.equal(first.headers.get('location'), `${path}?s=tip`);
  const cookie = first.headers.get('set-cookie').split(';')[0];
  assert.match(first.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.ok((await publicFetch(`${path}?s=tip`, { cookie })).text.includes('Magst du einen Tipp geben?'));
  await publicFetch(path, { method: 'POST', form: 'kind=change&tip=1&part=1&wish=lighter', cookie, ip: '203.0.113.50' });
  const answers = (await owner.see()).asks[0].answers;
  assert.equal(answers.length, 1);
  assert.deepEqual([answers[0].name, answers[0].userId, answers[0].answer], ['Jule', null, { kind: 'change', part: 1, wish: 'lighter' }]);
  assert.ok((await publicFetch(path, { cookie })).text.includes('Ida sieht deine Antwort'));
  assert.ok((await publicFetch(`${path}?s=edit`, { cookie })).text.includes('value="Jule"'));
  assert.equal((await pushed((p) => p.to === pushTo('Ida') && p.data.path === `/friends/ask/${id}`)).title, 'Jule hat geantwortet');

  // Höchstens 8 neue Antworten aus einem Netz
  for (let i = 0; i < 8; i++) assert.equal((await publicFetch(path, { method: 'POST', form: 'kind=heart', ip: '203.0.113.51' })).headers.get('location'), path);
  assert.equal((await publicFetch(path, { method: 'POST', form: 'kind=heart', ip: '203.0.113.51' })).headers.get('location'), `${path}?e=limit`);

  // Mehrere Outfits: Wahl
  const [option] = askBody().options;
  const two = (await owner.f('/asks', 'POST', askBody({ link: true, options: [{ ...option, slots: [option.slots[0]] }, { ...option, slots: [option.slots[1]] }] }))).json;
  const twoPath = new URL(two.url).pathname;
  assert.ok((await publicFetch(twoPath)).text.includes('type="radio" name="option" value="1"'));
  assert.equal((await publicFetch(twoPath, { method: 'POST', form: 'kind=heart', ip: '203.0.113.52' })).headers.get('set-cookie'), null, 'Herz passt nicht zur Wahl');
  await publicFetch(twoPath, { method: 'POST', form: 'kind=pick&option=1', ip: '203.0.113.52' });
  assert.deepEqual((await owner.see()).asks.find((a) => a.id === two.id).answers[0].answer, { kind: 'pick', option: 1 });

  // Sprache des Browsers
  const en = await worker.fetch(path, { headers: { 'accept-language': 'en-GB,en;q=0.9' } });
  assert.ok((await en.text()).includes('Ida is asking you'));
});

test('Store-Fassungen: nur mit Admin-Token gemeldet, /v1/me gibt sie an die App weiter', async () => {
  const { token } = await newAccount({ device: 'android-release-000001' });
  const post = (body, headers = ADMIN) => call('/v1/admin/store-releases', { method: 'POST', headers, body });
  const own = { platform: 'android', channel: 'test', build: 5, version: '0.3.0' };
  assert.equal((await post(own, {})).status, 401);
  assert.deepEqual((await call('/v1/me', { token })).json.releases, {});
  assert.equal((await post({ ...own, platform: 'web' })).status, 400);
  assert.equal((await post({ ...own, build: '5' })).status, 400);
  assert.equal((await post(own)).status, 200);
  await post({ ...own, build: 6 });
  assert.deepEqual((await call('/v1/me', { token })).json.releases, { android: { test: { build: 6, version: '0.3.0' } } });
  await post({ platform: 'android', channel: 'test', build: null });
  assert.deepEqual((await call('/v1/me', { token })).json.releases, {});
});

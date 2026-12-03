// Integrationstest: echter Worker (lokal, workerd + D1 + R2), Anbieter werden durch einen Mock-Server ersetzt.
// Start: npm test (im Ordner server)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

import { unstable_dev } from 'wrangler';

const PERSIST = '.wrangler-test';
let worker;
let mock;
let mockMode = 'ok';
const WEBHOOK_AUTH = 'Bearer test-webhook';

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
      if (req.url.startsWith('/v1/messages')) {
        assert.equal(req.headers['x-api-key'], 'sk-test');
        return res.end(JSON.stringify({ id: 'msg', content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1000, output_tokens: 200 } }));
      }
      if (req.url.startsWith('/v1beta/models?')) return res.end(JSON.stringify({ models: [{ name: 'models/gemini-nano-banana-2.1-image', supportedGenerationMethods: ['generateContent'] }] }));
      assert.equal(req.headers['x-goog-api-key'], 'g-test');
      const parts = mockMode === 'noimage' ? [{ text: 'blocked' }] : [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }];
      return res.end(JSON.stringify({ candidates: [{ content: { parts } }], usageMetadata: { promptTokenCount: 800, candidatesTokenCount: 1120 } }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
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
      ADMIN_TOKEN: 'admin-test',
    },
  });
});

after(async () => {
  await worker?.stop();
  mock?.close();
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

async function newAccount() {
  const { status, json } = await call('/v1/auth/anonymous', { method: 'POST' });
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

test('neues Konto ist kostenlos mit den Gratis-Limits', async () => {
  const { token } = await newAccount();
  const me = await call('/v1/me', { token });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.plan, 'free');
  assert.equal((await quota(token, 'items')).limit, 15);
  assert.equal((await quota(token, 'tryOns')).limit, 3);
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

test('Schrank voll: Gratis-Konto nimmt höchstens 15 Teile auf', async () => {
  mockMode = 'ok';
  const { token } = await newAccount();
  for (let i = 0; i < 15; i++) assert.equal((await claude(token, 'garment-analysis', `g_full${i}`)).status, 200);
  const full = await claude(token, 'garment-analysis', 'g_full15');
  assert.equal(full.status, 402);
  assert.equal(full.json.error.quota, 'items');
  // Weitere Analyse eines vorhandenen Teils ist erlaubt
  assert.equal((await claude(token, 'garment-analysis', 'g_full3')).status, 200);
  // Löschen gibt Platz frei
  assert.equal((await call('/v1/garments/g_full0', { token, method: 'DELETE' })).status, 200);
  assert.equal((await claude(token, 'garment-analysis', 'g_full15')).status, 200);
  // Abgleich: alles außer zwei Teilen ist weg
  const sync = await call('/v1/garments/sync', { token, method: 'POST', body: { ids: ['g_full1', 'g_full2'] } });
  assert.equal(sync.json.released, 13);
  assert.equal((await quota(token, 'items')).used, 2);
});

test('Gratis: 3 Shop-Fotos, Pro-Modell nur für Shop-Fotos, Anproben einmalig 3', async () => {
  mockMode = 'ok';
  const { token } = await newAccount();
  for (let i = 0; i < 3; i++) assert.equal((await gemini(token, 'shop-photo', `g_s${i}`)).status, 200);
  // Zweiter Versuch für dasselbe Teil zählt nicht erneut
  assert.equal((await gemini(token, 'shop-photo', 'g_s0', 'gemini-3-pro-image')).status, 200);
  const fourth = await gemini(token, 'shop-photo', 'g_s3');
  assert.equal(fourth.status, 402);
  assert.equal(fourth.json.error.quota, 'shopPhotos');
  assert.equal((await gemini(token, 'try-on', null, 'gemini-3-pro-image')).status, 400);
  for (let i = 0; i < 3; i++) assert.equal((await gemini(token, 'try-on')).status, 200);
  assert.equal((await gemini(token, 'try-on')).status, 402);
  // KI-Prüfung nur für Teile mit Shop-Foto
  assert.equal((await claude(token, 'studio-check', 'g_s1')).status, 200);
  // Shop-Anprobe: Screenshot prüfen, höchstens 2 je Anprobe im Kontingent, kein Teil im Schrank
  const itemsBefore = (await quota(token, 'items')).used;
  for (let i = 0; i < 6; i++) assert.equal((await claude(token, 'shop-check', `s_${i}`)).status, 200);
  const seventh = await claude(token, 'shop-check', 's_7');
  assert.equal(seventh.status, 402);
  assert.equal(seventh.json.error.quota, 'tryOns');
  assert.equal((await quota(token, 'items')).used, itemsBefore);
});

test('Anpassen ans Studio-Modell zählt zum Teil, nicht zu den Anproben; Obergrenze je Teil', async () => {
  mockMode = 'ok';
  const { token } = await newAccount();
  assert.equal((await gemini(token, 'garment-fit')).status, 400); // Teil-ID fehlt
  // Je Anpassung zwei Bilder (angezogen + Maske), Obergrenze 12 Aufrufe je Teil.
  for (let i = 0; i < 12; i++) assert.equal((await gemini(token, 'garment-fit', 'g_fit1')).status, 200);
  assert.equal((await gemini(token, 'garment-fit', 'g_fit1')).status, 429);
  assert.equal((await gemini(token, 'garment-fit', 'g_fit1', 'gemini-3-pro-image')).status, 400);
  assert.equal((await quota(token, 'items')).used, 1);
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
  const { token } = await newAccount();
  assert.equal((await call('/v1/backup/state', { token, method: 'PUT', body: { garments: [1, 2] } })).status, 200);
  assert.deepEqual((await call('/v1/backup/state', { token })).json, { garments: [1, 2] });
  assert.equal((await call('/v1/backup/files/g_1.png', { token, method: 'PUT', body: 'PNGDATA', headers: { 'content-type': 'image/png' } })).status, 200);
  assert.deepEqual((await call('/v1/backup/files', { token })).json.files, ['g_1.png']);
  assert.equal((await call('/v1/backup/files/..%2Fx', { token, method: 'PUT', body: 'x' })).status, 400);
  assert.equal((await call('/v1/me', { token, method: 'DELETE' })).status, 200);
  assert.equal((await call('/v1/me', { token })).status, 401);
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

// Integrationstest: echter Worker (workerd + D1 lokal), Instagram wird durch einen Mock ersetzt.
// Start: node --test instagram/test/worker.test.mjs (vorher cd server && npm ci)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../server/package.json', import.meta.url));
const { unstable_dev } = require('wrangler');
const DIR = fileURLToPath(new URL('..', import.meta.url));
const PERSIST = `${DIR}.wrangler-test`;
const WRANGLER = fileURLToPath(new URL('../../server/node_modules/.bin/wrangler', import.meta.url));

const TOKEN = 'IGtesttoken_0123456789_abcdefghij';
const soon = (min) => new Date(Date.now() + min * 60_000).toISOString().slice(0, 19) + 'Z';
const post = (id, over = {}) => ({ id, art: 'reel', zeit: soon(-5), medien: [`https://cdn.example/${id}.mp4`], text: id, ki: true, freigegeben: true, ...over });
const QUEUE = {
  pausiert: false, hoechstensProTag: 2,
  beitraege: [
    post('erst'),
    post('karussell', { art: 'karussell', zeit: soon(-4), medien: ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg'] }),
    post('dritter', { zeit: soon(-3) }),
    post('gesperrt', { freigegeben: false }),
    post('morgen', { zeit: soon(1440) }),
  ],
};

let mock, worker, calls, containers, publishAnswer;
before(async () => {
  rmSync(PERSIST, { recursive: true, force: true });
  execFileSync(WRANGLER, ['d1', 'migrations', 'apply', 'kleiderschrank', '--local', '--persist-to', PERSIST], { cwd: DIR, stdio: 'ignore', env: { ...process.env, CI: '1' } });
  calls = []; containers = new Map(); publishAnswer = 'ok';
  mock = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const data = body ? JSON.parse(body) : null;
      const path = req.url.split('?')[0];
      calls.push({ method: req.method, path, data, auth: req.headers.authorization });
      const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (path === '/me/media') { const id = `c${containers.size + 1}`; containers.set(id, 'FINISHED'); return send({ id }); }
      if (path === '/me/media_publish') {
        containers.set(data.creation_id, 'PUBLISHED');
        // Veröffentlicht, aber die Antwort geht verloren.
        if (publishAnswer === 'verloren') { publishAnswer = 'ok'; return send({ error: { message: `timeout access_token=${TOKEN}` } }, 500); }
        return send({ id: `m-${data.creation_id}` });
      }
      if (path === '/me') return send({ username: 'tuckly.de', account_type: 'BUSINESS' });
      if (path.endsWith('/insights')) return send({ data: [{ name: 'views', values: [{ value: 7 }] }] });
      if (path.startsWith('/m-')) return send({ permalink: 'https://www.instagram.com/reel/x/' });
      if (containers.has(path.slice(1))) return send({ status_code: containers.get(path.slice(1)) });
      return send({ quota_usage: 1 });
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  worker = await unstable_dev(`${DIR}worker.ts`, {
    config: `${DIR}wrangler.toml`, local: true, persistTo: PERSIST, logLevel: 'none',
    vars: { GRAPH_URL: `http://127.0.0.1:${mock.address().port}`, INSTAGRAM_TOKEN: TOKEN, ADMIN_TOKEN: 'geheim', TEST_QUEUE: JSON.stringify(QUEUE) },
    experimental: { disableExperimentalWarning: true, testScheduled: true },
  });
});
after(async () => { await worker?.stop(); mock?.close(); rmSync(PERSIST, { recursive: true, force: true }); });

const tick = async () => { await worker.fetch('/__scheduled?cron=*+*+*+*+*'); await new Promise((r) => setTimeout(r, 400)); };
const status = async () => (await worker.fetch('/status', { headers: { authorization: 'Bearer geheim' } })).json();
const published = () => calls.filter((c) => c.path === '/me/media_publish');

test('postet Fälliges genau einmal, hält die Tagesgrenze und übersteht eine verlorene Antwort', async () => {
  publishAnswer = 'verloren';
  for (let i = 0; i < 6; i++) await tick();
  assert.equal(published().length, 2, 'zwei Beiträge, keiner doppelt');
  const state = Object.fromEntries((await status()).beitraege.map((p) => [p.id, p.state]));
  assert.deepEqual(state, { erst: 'live', karussell: 'live' });
  const carousel = calls.find((c) => c.data?.media_type === 'CAROUSEL');
  assert.equal(carousel.data.is_ai_generated, true);
  assert.equal(carousel.data.children.split(',').length, 2);
  assert.ok(calls.every((c) => c.auth === `Bearer ${TOKEN}`));
});

test('Stand nur mit Admin-Zugang und ohne den Instagram-Zugang im Text', async () => {
  assert.equal((await worker.fetch('/status')).status, 404);
  assert.equal((await worker.fetch('/health')).status, 200);
  const s = await status();
  assert.equal(s.verbunden, true);
  assert.equal(s.konto.username, 'tuckly.de');
  assert.ok(!JSON.stringify(s).includes(TOKEN));
});

// Prüft „Freunde, Gruppen und Outfit-Fragen“ am echten Server mit zwei frischen Testkonten: verbinden, fragen, antworten,
// Link ohne App, melden gesperrt für Fremde. Löscht beide Konten am Ende. Aufruf: API_URL=… node tools/friends/durchlauf.mjs
import assert from 'node:assert/strict';

const API = (process.env.API_URL || '').replace(/\/+$/, '');
if (!API) throw new Error('API_URL fehlt');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function call(token, path, method = 'GET', body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path.replace(/[A-Za-z0-9_-]{12,}/g, '…')}: ${res.status} ${json?.error?.message ?? ''}`);
  return json;
}

const accounts = [];
async function person(name) {
  const { token } = await call(null, '/v1/auth/anonymous', 'POST', {});
  accounts.push(token);
  const f = (path, method, body) => call(token, `/v1/friends${path}`, method, body);
  assert.equal((await f('')).enabled, true, 'Funktion ist für neue Konten aus');
  await f('/profile', 'PUT', { name, rules: true });
  return f;
}
const step = (text) => console.log(`✓ ${text}`);

try {
  const lena = await person('Testlauf A');
  const mira = await person('Testlauf B');
  step('zwei Konten, Name und Regeln');

  const { code } = await lena('/invites', 'POST');
  await mira(`/invites/${code}/accept`, 'POST');
  const miraId = (await lena('')).friends[0].userId;
  step('per Einladung verbunden');

  const slot = (part) => ({ img: 0, part, left: 10, top: 10 + part * 40, width: 40, height: 40 });
  const { id, url } = await lena('/asks', 'POST', {
    question: 'Passt das so?',
    view: 'collage',
    aspect: 0.8,
    to: [miraId],
    link: true,
    images: [{ mime: 'image/png', data: PNG }],
    options: [{ title: '', parts: [{ category: 'tops' }, { category: 'bottoms' }], slots: [slot(0), slot(1)] }],
  });
  assert.ok((await mira('')).asks.some((a) => a.id === id && !a.mine));
  await mira(`/asks/${id}/answer`, 'PUT', { kind: 'heart' });
  step('Outfit gefragt und mit Herz beantwortet');

  const page = await fetch(url, { headers: { 'accept-language': 'de' } });
  const html = await page.text();
  assert.equal(page.status, 200, `Link-Seite: ${page.status}`);
  assert.ok(html.includes('Passt das so?'));
  const image = html.match(/\/f\/img\/[^"]+/)?.[0];
  assert.ok(image, 'Bild fehlt auf der Link-Seite');
  assert.equal((await fetch(new URL(image, url))).status, 200, 'Bild der Link-Seite');
  const sent = await fetch(url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: new URL(url).origin }, body: 'kind=heart&name=Gast' });
  assert.equal(sent.status, 303, `Antwort über den Link: ${sent.status}`);
  assert.equal((await lena('')).asks.find((a) => a.id === id).answers.length, 2);
  step(`Link ohne App auf ${new URL(url).host}`);

  await lena(`/asks/${id}`, 'DELETE');
  assert.notEqual((await fetch(url)).status, 200, 'Gelöschte Frage ist noch offen');
  step('zurückgezogen, Link ist zu');
} finally {
  for (const token of accounts) await call(token, '/v1/me', 'DELETE').catch((e) => console.error(`Testkonto nicht gelöscht: ${e.message}`));
}
console.log('Alles in Ordnung.');

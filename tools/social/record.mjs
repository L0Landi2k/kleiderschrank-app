// Nimmt App-Szenen als Video aus der echten Tuckly-Web-Version auf (Demo-Schrank, ohne KI-Kosten).
//
//   npx expo export -p web && node tools/screenshots/serve.js dist 8090 &
//   node tools/social/record.mjs              → alle Aufnahmen unten
//   node tools/social/record.mjs today recap  → nur diese
//
// Ergebnis: marketing/social/produktion/_app/<name>.mp4 (860×1864, 30 fps, ohne Ton).
// Szenen mit KI-Ergebnis (`ad`, `tryOn`) bekommen Kleidung und Anproben aus werbeschrank/ als Zustand übergeben.
// Noch fehlende Szenen: Liste in README.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const L = require('../screenshots/lib.js');
const seed = require('../screenshots/seed.js');
import { applyValues, applyWardrobe, applyWearLog, CHAT_ANSWER, CHAT_QUESTION, openMeteo, rainWeather, shopPage, shopState, tryOnState, weatherState } from './werbeschrank/schrank.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '../../marketing/social/produktion/_app');
const URL0 = process.env.SHOT_URL || 'http://localhost:8090';
const VW = 430, VH = 932, SCALE = 2;
// Hinweiskarten, die im Video nur ablenken (wie bei den Store-Screenshots)
const HIDE = ['notice-open-profile', 'notice-api-key', 'season-swap', 'setup-card', 'style-quiz-teaser', 'tryon-hint', 'today-connection', 'studio-connection', 'recap-value'];
const CSS = HIDE.map((t) => `[data-testid="${t}"]`).join(',') + '{display:none!important}';

// Kleine Bausteine für flüssige Bewegungen
const wait = (p, ms) => p.waitForTimeout(ms);
const tap = async (p, id, ms = 900) => { const el = p.locator(`[data-testid="${id}"]`).first(); await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click({ force: true, timeout: 8000 }); await wait(p, ms); };
async function scroll(p, dy, ms = 1600, x = VW / 2, y = VH / 2) {
  await p.mouse.move(x, y);
  const steps = Math.round(ms / 16);
  for (let i = 0; i < steps; i++) { await p.mouse.wheel(0, dy / steps); await wait(p, 16); }
}
const swipeNext = async (p, n, ms = 1100) => { for (let i = 0; i < n; i++) await tap(p, 'swipe-next', ms); };

// Seite einmal öffnen und zurück: Bilder sind dann geladen, der Wechsel in der Aufnahme bleibt ohne leeres Bild
const warmUp = async (p, id) => { await tap(p, id, 2000); await tap(p, 'shop-result-back', 1200); };

// Januar-Aufnahmen der Woche 2: eigener Zustand (`jan`), Netz nur über vorbereitete Antworten
const JAN = { ad: true, jan: true, at: '2027-01-08T17:00:00+01:00' };
// Karte „Abo-Stufen“ (Vorschau-Text der Web-Version) im Profil ausblenden
const hideAbo = (p) => p.evaluate(() => {
  let e = [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && d.textContent === 'Abo ansehen');
  while (e && !/Geschätzter Wiederverkaufswert/.test(e.parentElement?.textContent ?? '')) e = e.parentElement;
  if (e) e.style.display = 'none';
});
// Reise Wien, 15.–17. Januar, Handgepäck anlegen (echte Planung der App)
async function makeTrip(p) {
  await p.locator('[data-testid="trip-city-search"]').fill('Wien'); await wait(p, 1200);
  await tap(p, 'trip-city-result-0', 500); await tap(p, 'range-day-2027-01-15', 300); await tap(p, 'range-day-2027-01-17', 300);
  await p.locator('[data-testid$="-size-carry_on"]').first().click({ force: true, timeout: 1500 }).catch(() => {});
  await tap(p, 'trip-create', 3500);
}

// Aufnahmen: Name = `rec` in videos.mjs. `at` = Uhrzeit im Browser, `go` = Startseite, `act` = Ablauf
export const RECS = {
  'wardrobe-scroll': { go: '/', act: async (p) => { await tap(p, 'tab-index', 1800); await scroll(p, 900, 2600); await wait(p, 700); await scroll(p, 900, 2600); await wait(p, 600); } },
  today: { go: '/today', act: async (p) => { await wait(p, 1500); await scroll(p, 520, 1800); await wait(p, 1500); } },
  'today-why': { go: '/today', act: async (p) => { await wait(p, 800); await tap(p, 'why-0', 2600); await scroll(p, 300, 1200); await wait(p, 1200); } },
  'today-thumbs': { go: '/today', act: async (p) => { await wait(p, 900); await tap(p, 'like-0', 1400); await scroll(p, 700, 1400); await wait(p, 600); await tap(p, 'dislike-1', 1600); } },
  'worn-today': { go: '/today', act: async (p) => { await wait(p, 900); await tap(p, 'worn-0', 2200); } },
  tomorrow: { at: '2026-12-12T18:10:00+01:00', go: '/today', act: async (p) => { await wait(p, 700); await tap(p, 'day-switch-tomorrow', 2200); await scroll(p, 500, 1500); await wait(p, 800); } },
  habit: { go: '/today', act: async (p) => { await p.locator('[data-testid="habit-card"]').scrollIntoViewIfNeeded(); await wait(p, 2500); } },
  'occasion-date': { go: '/today', act: async (p) => { await wait(p, 700); await tap(p, 'occasion-chip-date', 2400); await scroll(p, 500, 1500); await wait(p, 900); } },
  'studio-swipe': { go: '/studio', act: async (p) => { await wait(p, 900); await swipeNext(p, 3); await tap(p, 'studio-tab-bottoms', 900); await swipeNext(p, 2); } },
  'studio-swipe-2': { go: '/studio', act: async (p) => { await tap(p, 'studio-tab-bottoms', 900); await swipeNext(p, 3); await tap(p, 'studio-tab-shoes', 900); await swipeNext(p, 2); } },
  diary: { go: '/diary', act: async (p) => { await wait(p, 1200); await scroll(p, 900, 2600); await wait(p, 800); } },
  stats: { go: '/diary', act: async (p) => { await p.locator('[data-testid="usage-card"]').scrollIntoViewIfNeeded(); await wait(p, 900); await scroll(p, 600, 2200); await wait(p, 900); } },
  gaps: { go: '/diary', act: async (p) => { await p.getByText('Was dir fehlt').first().scrollIntoViewIfNeeded(); await scroll(p, 120, 600); await wait(p, 2500); } },
  recap: { go: '/recap/2026-11', act: async (p) => { await wait(p, 1800); await scroll(p, 500, 1800); await wait(p, 900); } },
  'recap-top': { go: '/recap/2026-11', act: async (p) => { await scroll(p, 1100, 2000); await wait(p, 900); await scroll(p, 700, 1800); await wait(p, 900); } },
  week: { go: '/week', act: async (p) => { await wait(p, 1500); await scroll(p, 700, 2400); await wait(p, 900); } },
  'week-fill': { go: '/week', act: async (p) => { await scroll(p, 300, 900); await wait(p, 2200); } },
  'style-page': { go: '/style', act: async (p) => { await wait(p, 1400); await scroll(p, 900, 2800); await wait(p, 900); } },
  // Ladenhüter: Demo-Teile sind alle frisch getragen → Liste leer; braucht noch einen eigenen Zustand (README)
  shelf: { go: '/shelf', act: async (p) => { await wait(p, 1500); await scroll(p, 500, 1800); await wait(p, 900); } },
  plans: { go: '/plans', act: async (p) => { await wait(p, 1500); await scroll(p, 900, 2800); await wait(p, 900); } },
  value: { go: '/profile', act: async (p) => { await wait(p, 2200); await scroll(p, 300, 1000); await wait(p, 900); } },
  'garment-detail': { go: (s) => '/garment/' + s.garments.find((g) => g.name.startsWith('Cremefarbene Tweed')).id, act: async (p) => { await wait(p, 1500); await scroll(p, 800, 2400); await wait(p, 900); } },
  'garment-outfits': { go: (s) => '/garment/' + s.garments.find((g) => g.name.startsWith('Cremefarbene Tweed')).id, act: async (p) => { await p.getByText(/Outfits mit|Kombinieren/).first().scrollIntoViewIfNeeded().catch(() => {}); await wait(p, 600); await scroll(p, 400, 1400); await wait(p, 1500); } },
  'trip-new': { go: '/trip/new', act: async (p) => { await wait(p, 1500); await scroll(p, 500, 1800); await wait(p, 900); } },
  // Werbe-Schrank (`ad`): erzeugte Teile und fiktives Model statt Demo-Schrank
  'ad-wardrobe': { ad: true, go: '/', pre: (p) => tap(p, 'tab-index', 1500), act: async (p) => { await wait(p, 900); await scroll(p, 420, 1800); await wait(p, 500); } },
  'ad-today': { ad: true, go: '/today', act: async (p) => { await wait(p, 1200); await scroll(p, 200, 900); await wait(p, 1500); } },
  'ad-studio': { ad: true, tryOn: true, go: '/studio', pre: async (p) => { await tap(p, 'studio-tab-shoes'); await swipeNext(p, 1); await tap(p, 'studio-tab-bottoms'); await swipeNext(p, 1); await tap(p, 'studio-tab-tops'); await swipeNext(p, 1); await tap(p, 'studio-tryon-toggle', 1500); }, act: async (p) => { await wait(p, 1000); await swipeNext(p, 1, 1200); await tap(p, 'studio-tab-bottoms', 300); await swipeNext(p, 1, 1800); } },
  'ad-shop-page': { ad: true, html: shopPage, act: async (p) => {
    await wait(p, 700); await scroll(p, 90, 700); await wait(p, 300);
    // Screenshot: kurzer Blitz, dann die kleine Vorschau unten links wie auf dem Handy
    await p.evaluate(() => { document.getElementById('flash').animate([{ opacity: 0 }, { opacity: 0.95 }, { opacity: 0 }], { duration: 420 }); setTimeout(() => { document.getElementById('thumb').style.opacity = 1; }, 260); });
    await wait(p, 1600);
  } },
  'ad-shop-result': { ad: true, shop: ['kleid'], go: '/shop', pre: (p) => warmUp(p, 'shop-item-kleid'), act: async (p) => { await wait(p, 900); await tap(p, 'shop-item-kleid', 2600); } },
  'ad-shop-verdict': { ad: true, shop: ['kleid'], go: '/shop/kleid', act: async (p) => { await wait(p, 300); await scroll(p, 560, 1300); await wait(p, 1800); } },
  'ad-shop-a': { ad: true, shop: ['jacke-a', 'jacke-b', 'jacke-c'], go: '/shop', pre: (p) => warmUp(p, 'shop-item-jacke-a'), act: async (p) => { await wait(p, 1500); await tap(p, 'shop-item-jacke-a', 2800); } },
  'ad-shop-b': { ad: true, shop: ['jacke-a', 'jacke-b', 'jacke-c'], go: '/shop/jacke-b', act: async (p) => { await wait(p, 1000); await scroll(p, 110, 1200); await wait(p, 800); } },
  'ad-shop-c': { ad: true, shop: ['jacke-a', 'jacke-b', 'jacke-c'], go: '/shop/jacke-c', act: async (p) => { await wait(p, 1000); await scroll(p, 110, 1200); await wait(p, 800); } },
  'ad-stats': { ad: true, log: true, at: '2027-01-08T17:00:00+01:00', go: '/diary', pre: async (p) => { await p.locator('[data-testid="usage-card"]').evaluate((e) => e.scrollIntoView({ block: 'center' })); await wait(p, 500); }, act: async (p) => { await wait(p, 900); await scroll(p, 260, 1500); await wait(p, 500); } },
  'ad-shelf': { ad: true, log: true, at: '2027-01-08T17:00:00+01:00', go: '/shelf', act: async (p) => { await wait(p, 900); await scroll(p, 120, 900); await wait(p, 800); } },
  'ad-recap': { ad: true, log: true, at: '2027-01-08T17:00:00+01:00', go: '/recap/2026-12', act: async (p) => { await wait(p, 2200); await scroll(p, 260, 1600); await wait(p, 1500); } },
  'ad-recap-top': { ad: true, log: true, at: '2027-01-08T17:00:00+01:00', go: '/recap/2026-12', pre: async (p) => { await scroll(p, 260, 300); }, act: async (p) => { await wait(p, 900); await scroll(p, 420, 1800); await wait(p, 1500); } },
  // Woche 2: Freitag, 8. Januar 2027 (`JAN`); Wetter, Reiseort und Chat-Antwort kommen aus schrank.mjs statt aus dem Netz
  'ad-tomorrow': { ...JAN, at: '2027-01-08T18:10:00+01:00', go: '/today', act: async (p) => { await wait(p, 700); await tap(p, 'day-switch-tomorrow', 1800); await scroll(p, 220, 1300); await wait(p, 900); } },
  'ad-why': { ...JAN, at: '2027-01-08T18:10:00+01:00', go: '/today', pre: async (p) => { await tap(p, 'day-switch-tomorrow', 1500); await scroll(p, 220, 400); }, act: async (p) => { await wait(p, 300); await tap(p, 'why-0', 1500); await scroll(p, 240, 1200); await wait(p, 900); } },
  'ad-week': { ...JAN, go: '/week', act: async (p) => { await wait(p, 1500); await scroll(p, 760, 4200); await wait(p, 1500); } },
  'ad-week-swap': { ...JAN, go: '/week', act: async (p) => { await wait(p, 900); await tap(p, 'week-swap-2027-01-09', 1300); await tap(p, 'week-swap-2027-01-09', 1300); } },
  'ad-chat-ask': { ...JAN, chat: true, vh: 800, go: '/chat', act: async (p) => { await p.locator('[data-testid="chat-input"]').click(); await wait(p, 700); await p.keyboard.type(CHAT_QUESTION, { delay: 80 }); await wait(p, 1600); } },
  'ad-chat': { ...JAN, chat: true, vh: 800, go: '/chat', pre: async (p) => { await p.locator('[data-testid="chat-input"]').fill(CHAT_QUESTION); await wait(p, 300); }, act: async (p) => { await tap(p, 'chat-send', 2400); await scroll(p, 420, 2200); await wait(p, 1500); } },
  'ad-value': { ...JAN, go: '/profile', pre: async (p) => { await hideAbo(p); await p.locator('[data-testid="wardrobe-value"]').evaluate((e) => e.scrollIntoView({ block: 'center' })); await wait(p, 500); }, act: async (p) => { await wait(p, 1200); await scroll(p, 90, 900); await wait(p, 1800); } },
  'ad-value-item': { ...JAN, go: '/garment/w1', act: async (p) => { await wait(p, 500); const y = await p.locator('[data-testid="resale-card"]').evaluate((e) => e.getBoundingClientRect().top); await scroll(p, y - 420, 1500); await wait(p, 1800); } },
  'ad-trip-new': { ...JAN, go: '/trip/new', act: async (p) => { await p.locator('[data-testid="trip-city-search"]').click(); await p.keyboard.type('Wien', { delay: 110 }); await wait(p, 900); await tap(p, 'trip-city-result-0', 700); await tap(p, 'range-day-2027-01-15', 450); await tap(p, 'range-day-2027-01-17', 900); } },
  'ad-trip': { ...JAN, go: '/trip/new', pre: async (p) => { await makeTrip(p); await p.getByText('Outfits', { exact: true }).last().click({ force: true }); await wait(p, 900); await scroll(p, -2000, 200); await wait(p, 300); }, act: async (p) => { await wait(p, 1100); await scroll(p, 660, 1500); await wait(p, 700); await scroll(p, 300, 1300); await wait(p, 900); } },
  'ad-trip-pack': { ...JAN, go: '/trip/new', pre: async (p) => { await makeTrip(p); await p.getByText(/^Packliste/).first().click({ force: true }); await wait(p, 900); await scroll(p, 520, 300); }, act: async (p) => { await wait(p, 700); for (const id of ['w1', 'w3', 'w2']) if (await p.locator(`[data-testid="pack-item-${id}"]`).count()) await tap(p, `pack-item-${id}`, 600); await wait(p, 900); } },
  trip: { go: '/trip', act: async (p) => { await wait(p, 1500); await scroll(p, 600, 2000); await wait(p, 900); } },
};

// Uhr im Browser fest (wie die Store-Screenshots), damit Wetter, Saison und Tagebuch zum Demo-Schrank passen
const clock = (iso) => `(()=>{const D=Date;const off=D.parse('${iso}')-D.now();globalThis.Date=class extends D{constructor(...a){if(a.length)super(...a);else super(D.now()+off)}static now(){return D.now()+off}}})()`;

async function prepare(browser, at, ad = false, log = false, jan = false) {
  // Einmal anlegen: Einwilligung, Demo-Schrank mit Trage-Historie, Tour gesehen
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  await ctx.addInitScript(clock(at));
  const p = await ctx.newPage();
  await p.goto(URL0 + '/?demo=1&type=women');
  await wait(p, 6000);
  // Einwilligung (auch Körperfoto) direkt setzen, Absturzberichte/Nutzungsdaten aus
  const now = Date.parse(at);
  await L.setKV(p, 'consent-v1', JSON.stringify({ state: { version: 1, acceptedAt: now, bodyPhotoAt: now, crashReports: false, usageStats: false }, version: 1 }));
  const j = JSON.parse(await L.getKV(p, 'wardrobe-v1'));
  j.state = ad ? applyWardrobe(seed(j.state), now) : seed(j.state);
  if (log) applyWearLog(j.state);
  if (jan) applyValues(j.state);
  j.state.profile = { ...(j.state.profile ?? {}), tourSeen: true };
  // Nie getragene Teile seit Juni 2026 im Schrank → Ladenhüter-Liste ist gefüllt
  if (!ad) for (const g of j.state.garments) if (!g.lastWornAt) g.createdAt = Date.parse('2026-06-01T10:00:00Z');
  await L.setKV(p, 'wardrobe-v1', JSON.stringify(j));
  if (ad) {
    await L.setKV(p, 'tryon-v1', JSON.stringify(tryOnState(now)));
    await L.setKV(p, 'weather-v1', JSON.stringify(jan ? rainWeather(now) : weatherState(now)));
  }
  const kv = {};
  for (const k of await L.keys(p)) kv[k] = await L.getKV(p, k);
  await ctx.close();
  return { kv, state: j.state };
}

// Wetter-Ort-Hinweis wie eine Nutzerin wegtippen (bleibt gespeichert)
const tidy = async (p) => {
  const d = p.locator('[data-testid="weather-setup-dismiss"]').first();
  if (await d.isVisible().catch(() => false)) { await d.click({ force: true, timeout: 5000 }).catch(() => {}); await wait(p, 800); }
  // Entwickler-Hinweis „API-Schlüssel fehlt“ (nur in der Web-Version ohne Server)
  await p.evaluate(() => {
    for (const el of document.querySelectorAll('div')) if (el.children.length === 0 && /Google-Schlüssel/.test(el.textContent)) (el.parentElement ?? el).style.visibility = 'hidden';
    for (const el of document.querySelectorAll('div')) if (el.children.length === 0 && /API-Schlüssel/.test(el.textContent)) {
      let e = el; while (e && e.getBoundingClientRect().height < 50) e = e.parentElement; if (e) e.style.display = 'none';
    }
  });
};

// Aufnahme über das Chrome-Screencast-Protokoll: volle Pixeldichte (860×1864), echte Zeitstempel je Bild
async function record(browser, name, rec, base) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-'));
  const ctx = await browser.newContext({ viewport: { width: VW, height: rec.vh ?? VH }, deviceScaleFactor: SCALE, locale: 'de-DE', timezoneId: 'Europe/Berlin' });
  await ctx.addInitScript(clock(rec.at ?? '2026-12-12T08:40:00+01:00'));
  if (rec.shop) {
    // Shop-Anprobe braucht beide Zugänge; das Ergebnis liegt schon im Zustand, echte Aufrufe sind gesperrt
    await ctx.addInitScript(() => {
      localStorage.setItem('anthropic_api_key', 'nur-aufnahme');
      localStorage.setItem('gemini_api_key', 'nur-aufnahme');
      const f = globalThis.fetch;
      globalThis.fetch = (u, o) => (/generativelanguage|anthropic/.test(String(u?.url ?? u)) ? new Promise(() => {}) : f(u, o));
    });
  }
  if (rec.jan) {
    const now = Date.parse(rec.at), json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(body) });
    await ctx.route('**/leer', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }));
    await ctx.route(/open-meteo\.com/, (r) => json(r, openMeteo(r.request().url(), now)));
    await ctx.route(/generativelanguage|anthropic\.com/, async (r) => {
      if (!rec.chat || r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      await new Promise((f) => setTimeout(f, 1200));
      return json(r, { id: 'msg_aufnahme', type: 'message', role: 'assistant', model: 'aufnahme', stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 }, content: [{ type: 'text', text: JSON.stringify(CHAT_ANSWER) }] });
    });
    if (rec.chat) await ctx.addInitScript(() => localStorage.setItem('anthropic_api_key', 'nur-aufnahme'));
  }
  if (rec.tryOn) {
    // Anprobe-Schalter im Studio freigeben; Bilder kommen aus dem Zwischenspeicher, echte Aufrufe sind gesperrt
    await ctx.addInitScript(() => {
      localStorage.setItem('gemini_api_key', 'nur-aufnahme');
      const f = globalThis.fetch;
      globalThis.fetch = (u, o) => (String(u?.url ?? u).includes('generativelanguage') ? new Promise(() => {}) : f(u, o));
    });
  }
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(`  ${name}: ${e.message}`));
  if (rec.html) {
    await p.setContent(rec.html());
    await wait(p, 800);
  } else {
    // Zustand übernehmen, dann die Zielseite frisch laden
    // Zustand auf einer Seite ohne App-Code schreiben (sonst überschreibt die startende App ihn wieder)
    await p.goto(URL0 + (rec.jan ? '/leer' : '/favicon.ico'));
    await p.evaluate((kv) => new Promise((res) => { const r = indexedDB.open('kleiderschrank', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); for (const [k, v] of Object.entries(kv)) t.objectStore('kv').put(v, k); t.oncomplete = () => res(); }; }), rec.shop ? { ...base.kv, 'shop-tryon-v1': JSON.stringify(shopState(Date.parse(rec.at ?? '2026-12-12T08:40:00+01:00'), rec.shop)) } : base.kv);
    await p.goto(URL0 + (typeof rec.go === 'function' ? rec.go(base.state) : rec.go));
    await p.addStyleTag({ content: CSS });
    await wait(p, 4500);
    await p.addStyleTag({ content: CSS });
    if (rec.ad) await p.addStyleTag({ content: '[data-testid="habit-card"]{display:none!important}' });
    await tidy(p);
  }
  if (rec.pre) await rec.pre(p);
  const cdp = await ctx.newCDPSession(p);
  const frames = [];
  cdp.on('Page.screencastFrame', async (f) => {
    frames.push({ t: f.metadata.timestamp, data: f.data });
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VW * SCALE, maxHeight: VH * SCALE, everyNthFrame: 1 });
  const t0 = Date.now() / 1000;
  await wait(p, 300);
  await rec.act(p);
  await wait(p, 300);
  const t1 = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  await ctx.close();
  if (!frames.length) throw new Error('keine Bilder aufgenommen');
  // Bilder mit ihrer Dauer zu konstanten 30 fps zusammensetzen (Screencast liefert nur bei Änderungen ein Bild)
  let list = '';
  frames.forEach((f, i) => {
    const file = path.join(tmp, `f${String(i).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    const next = i + 1 < frames.length ? frames[i + 1].t : Math.max(f.t + 0.04, frames[0].t + (t1 - t0));
    list += `file '${file}'\nduration ${(next - f.t).toFixed(3)}\n`;
  });
  list += `file '${path.join(tmp, `f${String(frames.length - 1).padStart(5, '0')}.jpg`)}'\n`;
  fs.writeFileSync(path.join(tmp, 'list.txt'), list);
  fs.mkdirSync(OUT, { recursive: true });
  const out = path.join(OUT, `${name}.mp4`);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-vf', `scale=${VW * SCALE}:${VH * SCALE}:force_original_aspect_ratio=decrease,pad=${VW * SCALE}:${VH * SCALE}:(ow-iw)/2:${rec.vh ? 0 : '(oh-ih)/2'}:white,fps=30`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '17', '-an', out]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { out, seconds: t1 - t0, frames: frames.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = process.argv.slice(2);
  const names = want.length ? want : Object.keys(RECS);
  const browser = await chromium.launch();
  const at = '2026-12-12T08:40:00+01:00';
  const bases = {};
  for (const n of names) {
    if (!RECS[n]) { console.log(`– ${n}: noch keine Aufnahme (siehe README.md)`); continue; }
    try { const { ad = false, log = false, jan = false } = RECS[n], key = `${ad}|${log}|${jan && RECS[n].at}`; bases[key] ??= await prepare(browser, RECS[n].at && (log || jan) ? RECS[n].at : at, ad, log, jan); const r = await record(browser, n, RECS[n], bases[key]); console.log(`✓ ${n} (${r.seconds.toFixed(1)} s, ${r.frames} Bilder)`); } catch (e) { console.log(`✗ ${n}: ${e.message.split('\n')[0]}`); }
  }
  await browser.close();
}

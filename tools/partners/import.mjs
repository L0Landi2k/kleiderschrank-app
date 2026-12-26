// Holt die Produkt-Feeds der Shop-Partner, sucht darin die Basics aus „Was dir fehlt“ und schickt nur diese an den Server.
// Zuordnung und Prüfung: src/domain/partners.ts. Einrichtung: docs/shop-partner.md. Läuft täglich (Workflow „Partner-Feeds“).
//
//   PARTNER_FEEDS='[{"id":"shop","name":"Shop","countries":["DE"],"feedUrl":"https://…"}]' API_URL=… ADMIN_TOKEN=… node tools/partners/import.mjs
//   node tools/partners/import.mjs --dry feed.csv     # nur lesen und zeigen, was erkannt wird (Datei statt Adresse)
//
// Formate: CSV/TSV (Trennzeichen wird erkannt), Google-Merchant-XML/RSS, JSON-Zeilen; jeweils auch mit gzip.
import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';

import { build } from 'esbuild';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Domänenlogik (TypeScript) laden, damit Import, Server und App dieselben Regeln nutzen. */
export async function loadDomain() {
  const dir = await mkdtemp(join(tmpdir(), 'partners-'));
  try {
    const outfile = join(dir, 'partners.mjs');
    await build({ entryPoints: [join(ROOT, 'src/domain/partners.ts')], outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
    return await import(pathToFileURL(outfile).href);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Datenstrom als Text, gzip wird am Inhalt erkannt (Endung und Kopfzeilen stimmen oft nicht). */
async function* textChunks(stream) {
  const it = stream[Symbol.asyncIterator]();
  const first = await it.next();
  if (first.done) return;
  const rest = Readable.from(
    (async function* () {
      yield first.value;
      while (true) {
        const n = await it.next();
        if (n.done) return;
        yield n.value;
      }
    })(),
  );
  const head = Buffer.from(first.value);
  const src = head[0] === 0x1f && head[1] === 0x8b ? rest.pipe(createGunzip()) : rest;
  const dec = new TextDecoder();
  for await (const c of src) yield dec.decode(c, { stream: true });
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;'))
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (entities[e.toLowerCase()] ?? m)));

/** Zeilen eines Feeds als Objekte {spalte: wert}; liest fortlaufend, damit auch sehr große Feeds passen. */
export async function* feedRows(stream, normalizeColumn) {
  let buf = '';
  let mode = null;
  // CSV-Zustand
  let delim = ',';
  let header = null;
  let row = [];
  let cell = '';
  let quoted = false;
  let wasQuote = false;

  const toObject = (values) => Object.fromEntries(header.map((h, i) => [h, values[i] ?? '']));

  function* csv(text) {
    for (const ch of text) {
      if (quoted) {
        if (wasQuote) {
          wasQuote = false;
          if (ch === '"') {
            cell += '"';
            continue;
          }
          quoted = false; // Anführungszeichen war das Ende, Zeichen unten normal behandeln
        } else {
          if (ch === '"') wasQuote = true;
          else cell += ch;
          continue;
        }
      }
      if (ch === '"' && cell === '') quoted = true;
      else if (ch === delim) {
        row.push(cell);
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.replace(/\r$/, ''));
        cell = '';
        if (!header) header = row.map(normalizeColumn);
        else if (row.length > 1) yield toObject(row);
        row = [];
      } else cell += ch;
    }
  }

  function* xml() {
    const re = /<(item|entry|product)\b[^>]*>([\s\S]*?)<\/\1>/g;
    let m;
    let end = 0;
    while ((m = re.exec(buf))) {
      const out = {};
      for (const f of m[2].matchAll(/<([\w:-]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)) out[normalizeColumn(f[1])] ??= decodeXml(f[2]).trim();
      end = re.lastIndex;
      yield out;
    }
    buf = buf.slice(end);
  }

  function* jsonl(last) {
    const lines = buf.split('\n');
    buf = last ? '' : lines.pop();
    for (const l of lines) {
      const s = l.trim().replace(/,$/, '');
      if (!s.startsWith('{')) continue;
      const o = JSON.parse(s);
      yield Object.fromEntries(Object.entries(o).map(([k, v]) => [normalizeColumn(k), v == null ? '' : String(v)]));
    }
  }

  for await (const chunk of textChunks(stream)) {
    buf += chunk;
    if (!mode) {
      const start = buf.replace(/^\ufeff/, '').trimStart();
      const firstLine = start.split('\n')[0];
      // Erst entscheiden, wenn die Kopfzeile ganz da ist.
      if (!start.startsWith('<') && !start.includes('\n')) continue;
      buf = start;
      if (start.startsWith('<')) mode = 'xml';
      else if (/^[{[]/.test(start)) mode = 'json';
      else {
        mode = 'csv';
        const count = (d) => firstLine.split(d).length;
        delim = [',', ';', '\t', '|'].sort((a, b) => count(b) - count(a))[0];
      }
    }
    if (mode === 'csv') {
      yield* csv(buf);
      buf = '';
    } else if (mode === 'xml') yield* xml();
    else yield* jsonl(false);
  }
  if (mode === 'csv') yield* csv('\n');
  else if (mode === 'json') yield* jsonl(true);
}

export async function readFeed(domain, stream, cfg) {
  const found = [];
  let rows = 0;
  for await (const row of feedRows(stream, domain.normalizeColumn)) {
    rows++;
    const p = domain.parseFeedRow(row, cfg);
    if (p) found.push(p);
  }
  return { rows, matched: found.length, products: domain.selectProducts(found) };
}

const perGap = (products) =>
  Object.entries(Object.groupBy(products, (p) => p.gapId))
    .map(([g, l]) => `${g} ${l.length}`)
    .join(', ') || 'nichts erkannt';

async function main() {
  const domain = await loadDomain();
  const dry = process.argv.indexOf('--dry');
  if (dry > 0) {
    const r = await readFeed(domain, createReadStream(process.argv[dry + 1]), {});
    console.log(`${r.rows} Zeilen, ${r.matched} passend, ${r.products.length} ausgewählt: ${perGap(r.products)}`);
    for (const p of r.products) console.log(`- ${p.gapId}: ${p.title} · ${p.brand ?? '–'} · ${(p.priceCents / 100).toFixed(2)} ${p.currency}`);
    return;
  }
  const { PARTNER_FEEDS, API_URL, ADMIN_TOKEN } = process.env;
  const feeds = JSON.parse(PARTNER_FEEDS || '[]');
  if (!feeds.length) return console.log('Keine Partner eingetragen (Secret PARTNER_FEEDS), nichts zu tun.');
  if (!API_URL || !ADMIN_TOKEN) throw new Error('API_URL und ADMIN_TOKEN nötig.');
  let failed = 0;
  for (const cfg of feeds) {
    // Ein kaputter Feed darf die anderen nicht aufhalten. Die Feed-Adresse enthält Schlüssel und kommt nie ins Protokoll.
    try {
      const res = await fetch(cfg.feedUrl).catch(() => null);
      if (!res?.ok || !res.body) throw new Error(`Feed nicht erreichbar (${res?.status ?? 'keine Verbindung'})`);
      const r = await readFeed(domain, Readable.fromWeb(res.body), cfg);
      const { feedUrl: _url, columns: _columns, currency: _currency, ...partner } = cfg;
      const put = await fetch(`${API_URL.replace(/\/+$/, '')}/v1/admin/partners/${encodeURIComponent(cfg.id)}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ partner, products: r.products }),
      });
      if (!put.ok) throw new Error(`Server ${put.status}: ${(await put.text()).slice(0, 200)}`);
      console.log(`${cfg.name}: ${r.rows} Zeilen, ${r.products.length} Produkte übernommen (${perGap(r.products)})`);
    } catch (e) {
      failed++;
      console.error(`${cfg.name ?? cfg.id}: ${e.message}`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

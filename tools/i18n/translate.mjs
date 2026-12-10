// Übersetzt fehlende Schlüssel per Claude in alle Sprachen und schreibt src/i18n/locales/<lang>.json.
// Nutzung: ANTHROPIC_API_KEY=… node tools/i18n/translate.mjs [lang …]
// Bestehende Übersetzungen bleiben, nicht mehr benutzte Schlüssel fliegen raus.
import fs from 'node:fs';
import path from 'node:path';
import { extract } from './extract.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const LOCALES = path.join(ROOT, 'src/i18n/locales');
const GLOSSARY = path.join(ROOT, 'tools/i18n/glossary.json');
const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.I18N_MODEL || 'claude-opus-5-5';
const BATCH = 80;

const LANGS = {
  en: { name: 'English', forms: ['one', 'other'], style: 'British/International English, friendly "you".' },
  fr: { name: 'French', forms: ['one', 'other'], style: 'Informal "tu". French typography (space before : ; ? !, guillemets « »).' },
  es: { name: 'Spanish', forms: ['one', 'other'], style: 'Neutral international Spanish, informal "tú".' },
  it: { name: 'Italian', forms: ['one', 'other'], style: 'Informal "tu".' },
  nl: { name: 'Dutch', forms: ['one', 'other'], style: 'Informal "je/jij".' },
  pl: { name: 'Polish', forms: ['one', 'few', 'many', 'other'], style: 'Informal "ty". Use gender-neutral phrasing where possible (otherwise feminine, the main audience is women).' },
  pt: { name: 'Portuguese', forms: ['one', 'other'], style: 'Neutral Portuguese understandable in Brazil and Portugal, address the user with "você".' },
  tr: { name: 'Turkish', forms: ['one', 'other'], style: 'Informal "sen".' },
};

const CORE_TERMS = [
  'Kleiderschrank', 'Teil', 'Teile', 'Outfit', 'Outfit-Studio', 'Studio', 'Anprobe', 'anprobieren', 'Anziehen', 'Heute', 'Tagebuch',
  'Profil', 'Anlass', 'Ladenhüter', 'Aussortiert', 'aussortieren', 'Stil-Chat', 'Shop-Anprobe', 'Shop-Eingang', 'Freundinnen-Abstimmung',
  'Monatsrückblick', 'Koffer packen', 'Packliste', 'Cloud-Sicherung', 'Wiederherstellungscode', 'Testphase', 'Abo', 'Plus', 'Premium',
  'Kontingent', 'Wiederverkaufswert', 'Marktplatz', 'Käuferschutz', 'Inserat', 'Reklamation', 'Trage-Serie', 'Mannequin', 'Modell',
  'freistellen', 'Shop-Foto', 'Schrank-Aufbau', 'Rückansicht', 'Neupreis', 'Zustand', 'Bestellmails', 'Browser-Erweiterung',
];

const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const sameSet = (a, b) => [...new Set(a)].join() === [...new Set(b)].join();

async function claude(system, user, maxTokens = 32000) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, stream: true, system, messages: [{ role: 'user', content: user }] }),
      });
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
      let text = '';
      let buf = '';
      let stop = null;
      const dec = new TextDecoder();
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (!line.startsWith('data: ')) continue;
          const ev = JSON.parse(line.slice(6));
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') text += ev.delta.text;
          if (ev.type === 'message_delta') stop = ev.delta.stop_reason;
          if (ev.type === 'error') throw new Error(JSON.stringify(ev.error));
        }
      }
      if (stop !== 'end_turn') throw new Error(`stop ${stop}`);
      const m = text.match(/\{[\s\S]*\}/);
      return JSON.parse(m[0]);
    } catch (e) {
      console.error('  retry:', e.message);
      await new Promise((res) => setTimeout(res, 8000 * (attempt + 1)));
    }
  }
  throw new Error('Claude-Aufruf fehlgeschlagen');
}

const BASE = `You translate the UI of "Kleiderschrank", a premium virtual wardrobe app (mainly for women): photograph clothes, get outfit suggestions, try outfits on a model, plan trips, track what you wear. The source language is German.`;

async function glossaryFor(lang) {
  const all = fs.existsSync(GLOSSARY) ? JSON.parse(fs.readFileSync(GLOSSARY, 'utf8')) : {};
  if (all[lang]) return all[lang];
  const L = LANGS[lang];
  const res = await claude(
    `${BASE} Create a consistent glossary for ${L.name}. ${L.style} Short, natural terms as used by fashion apps in that market. Answer only with a JSON object {german: translation}.`,
    JSON.stringify(CORE_TERMS),
    4000,
  );
  all[lang] = res;
  fs.writeFileSync(GLOSSARY, JSON.stringify(all, null, 2) + '\n');
  return res;
}

function contextOf(ref) {
  const [file, line] = ref.split(':');
  try {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n')[Number(line) - 1] ?? '';
    return `${file}: ${src.trim().slice(0, 220)}`;
  } catch {
    return file;
  }
}

function validate(lang, item, value) {
  const L = LANGS[lang];
  if (!item.plural) {
    if (typeof value !== 'string' || !value.trim()) return 'leer';
    if (!sameSet(placeholders(value), placeholders(item.key))) return `Platzhalter ${placeholders(item.key)} ≠ ${placeholders(value)}`;
    return null;
  }
  if (!value || typeof value !== 'object') return 'kein Objekt';
  const allowed = new Set([...placeholders(item.one), ...placeholders(item.other), 'count']);
  for (const f of L.forms) {
    if (typeof value[f] !== 'string' || !value[f].trim()) return `Form ${f} fehlt`;
    if (placeholders(value[f]).some((p) => !allowed.has(p))) return `fremder Platzhalter in ${f}`;
  }
  return null;
}

async function translateLang(lang, keys) {
  const L = LANGS[lang];
  const file = path.join(LOCALES, `${lang}.json`);
  const existing = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const glossary = await glossaryFor(lang);
  const en = lang === 'en' ? {} : JSON.parse(fs.readFileSync(path.join(LOCALES, 'en.json'), 'utf8'));
  const todo = [...keys.entries()].filter(([k]) => !existing[k] || validate(lang, { key: k, ...keys.get(k) }, existing[k]));
  console.log(`${lang}: ${todo.length} neue Schlüssel`);
  const result = { ...existing };
  const system = `${BASE}
Translate into ${L.name}. ${L.style}
Rules:
- Natural, concise, idiomatic UI language as in a polished fashion app. Keep length close to the German (buttons and chips are narrow).
- Keep every {placeholder} exactly (same names), and keep leading/trailing spaces and punctuation that glue fragments together.
- Fragments that end or start with a space are pieces of a sentence; translate so they still fit.
- Keep brand/product names (Google Play, App Store, Gemini, Claude, Chrome, H&M …) and units/symbols (€, cm, %).
- German dates like "{day}. {month}" become the natural local date pattern with the same placeholders.
- Use the glossary consistently: ${JSON.stringify(glossary)}
- Plural items: give the forms ${L.forms.join(', ')} as an object. {count} is the number; the "one" form may omit {count} if natural.
Answer ONLY with JSON: {"<id>": "translation" or {plural forms}}.`;
  // Nach jedem Stapel speichern, damit ein Abbruch nichts verliert.
  const save = () => {
    const sorted = {};
    for (const k of [...keys.keys()].sort()) if (result[k] !== undefined) sorted[k] = result[k];
    fs.writeFileSync(file, JSON.stringify(sorted, null, 1) + '\n');
  };
  const starts = [];
  for (let i = 0; i < todo.length; i += BATCH) starts.push(i);
  const runBatch = async (i) => {
    let batch = todo.slice(i, i + BATCH).map(([key, info], n) => ({ id: String(n + 1), key, ...info }));
    for (let round = 0; round < 3 && batch.length; round++) {
      const payload = batch.map((b) => ({
        id: b.id,
        ...(b.plural ? { plural: true, one: b.one, other: b.other } : { de: b.key }),
        ...(en[b.key] && lang !== 'en' ? { en: en[b.key] } : {}),
        where: b.refs.slice(0, 2).map(contextOf),
      }));
      let out;
      try {
        out = await claude(system, JSON.stringify(payload, null, 1));
      } catch (e) {
        console.error(`  ${lang}: Stapel ab ${i} übersprungen (${e.message}), beim nächsten Lauf erneut`);
        return;
      }
      const failed = [];
      for (const b of batch) {
        const err = validate(lang, b, out[b.id]);
        if (err) {
          console.error(`  ${lang} ${JSON.stringify(b.key).slice(0, 60)}: ${err}`);
          failed.push(b);
        } else result[b.key] = out[b.id];
      }
      batch = failed;
    }
    save();
    process.stdout.write(`  ${lang} ab ${i} fertig\n`);
  };
  let next = 0;
  const worker = async () => {
    while (next < starts.length) await runBatch(starts[next++]);
  };
  await Promise.all(Array.from({ length: Number(process.env.I18N_PARALLEL || 2) }, worker));
  save();
}

const { keys, errors } = extract();
if (errors.length) {
  errors.forEach((e) => console.error(e));
  process.exit(1);
}
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LANGS);
if (wanted.includes('en')) await translateLang('en', keys);
await Promise.all(wanted.filter((l) => l !== 'en').map((l) => translateLang(l, keys)));

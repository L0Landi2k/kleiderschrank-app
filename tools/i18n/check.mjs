// Prüft, ob jede Sprache alle Schlüssel hat und Platzhalter stimmen. Exit 1 bei Fehlern.
import fs from 'node:fs';
import path from 'node:path';
import { extract } from './extract.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const LANGS = ['en', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'tr'];
const FORMS = { pl: ['one', 'few', 'many'] };
const ph = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join();

const { keys, errors } = extract();
const problems = [...errors];
for (const lang of LANGS) {
  const cat = JSON.parse(fs.readFileSync(path.join(ROOT, `src/i18n/locales/${lang}.json`), 'utf8'));
  for (const [key, info] of keys) {
    const v = cat[key];
    if (v === undefined) problems.push(`${lang}: fehlt ${JSON.stringify(key)}`);
    else if (info.plural) {
      if (typeof v !== 'object') problems.push(`${lang}: keine Mehrzahlformen für ${JSON.stringify(key)}`);
      else for (const f of FORMS[lang] ?? ['one', 'other']) if (!v[f]) problems.push(`${lang}: Form ${f} fehlt für ${JSON.stringify(key)}`);
    } else if (typeof v !== 'string' || ph(v) !== ph(key)) problems.push(`${lang}: Platzhalter passen nicht bei ${JSON.stringify(key)}`);
  }
  for (const k of Object.keys(cat)) if (!keys.has(k)) problems.push(`${lang}: unbenutzt ${JSON.stringify(k)}`);
}
for (const p of problems.slice(0, 50)) console.error(p);
if (problems.length) {
  console.error(`${problems.length} Probleme. Fehlende Übersetzungen: ANTHROPIC_API_KEY=… node tools/i18n/translate.mjs`);
  process.exit(1);
}
console.log(`i18n ok: ${keys.size} Schlüssel in ${LANGS.length + 1} Sprachen`);

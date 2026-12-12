// Übersetzt store/listing.de.json in alle App-Sprachen und erzeugt die Store-Dateien:
// store.config.json (App Store, `eas metadata:push`) und fastlane/metadata/android/<locale>/ (Google Play).
// Nutzung: ANTHROPIC_API_KEY=… node tools/i18n/store.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const DIR = path.join(ROOT, 'store');
const base = JSON.parse(fs.readFileSync(path.join(DIR, 'listing.de.json'), 'utf8'));
const LANGS = { en: 'English', fr: 'French', es: 'Spanish', it: 'Italian', nl: 'Dutch', pl: 'Polish', pt: 'Portuguese', tr: 'Turkish' };
// Store-Gebietsschemas je Sprache (Apple / Google Play).
const APPLE = { de: ['de-DE'], en: ['en-US', 'en-GB'], fr: ['fr-FR'], es: ['es-ES', 'es-MX'], it: ['it'], nl: ['nl-NL'], pl: ['pl'], pt: ['pt-PT', 'pt-BR'], tr: ['tr'] };
const PLAY = { de: ['de-DE'], en: ['en-US', 'en-GB'], fr: ['fr-FR'], es: ['es-ES', 'es-419'], it: ['it-IT'], nl: ['nl-NL'], pl: ['pl-PL'], pt: ['pt-PT', 'pt-BR'], tr: ['tr-TR'] };
const LIMITS = { name: 30, subtitle: 30, shortDescription: 80, promotionalText: 170, keywords: 100, description: 4000 };

async function translate(lang) {
  const file = path.join(DIR, `listing.${lang}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-opus-5-5',
      max_tokens: 8000,
      system: `You localize app store listings (Google Play and App Store) for a premium wardrobe/outfit app, mainly for women. Translate from German into ${LANGS[lang]} as a native ASO copywriter: natural, persuasive, informal address, no word-for-word translation. The brand name is "Tuckly": never translate or change it. In "name" keep "Tuckly: " and localize only the descriptor after the colon (e.g. "Tuckly: Smart Wardrobe"). Hard character limits: ${JSON.stringify(LIMITS)}. "keywords" is a comma-separated list without spaces of search terms people in that market really use (not a translation of the German list). Answer only with the JSON object with the same keys.`,
      messages: [{ role: 'user', content: JSON.stringify(base, null, 1) }],
    }),
  });
  const j = await r.json();
  const text = j.content.map((c) => c.text ?? '').join('');
  const out = JSON.parse(text.match(/\{[\s\S]*\}/)[0]);
  for (const [k, max] of Object.entries(LIMITS)) if ((out[k] ?? '').length > max) throw new Error(`${lang}.${k} zu lang (${out[k].length}/${max})`);
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  return out;
}

const all = { de: base };
await Promise.all(Object.keys(LANGS).map(async (l) => (all[l] = await translate(l))));

const info = {};
for (const [lang, listing] of Object.entries(all))
  for (const loc of APPLE[lang])
    info[loc] = { title: listing.name, subtitle: listing.subtitle, description: listing.description, keywords: listing.keywords.split(','), promoText: listing.promotionalText };
fs.writeFileSync(path.join(ROOT, 'store.config.json'), JSON.stringify({ configVersion: 0, apple: { info } }, null, 2) + '\n');

for (const [lang, listing] of Object.entries(all))
  for (const loc of PLAY[lang]) {
    const d = path.join(ROOT, 'fastlane/metadata/android', loc);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'title.txt'), listing.name + '\n');
    fs.writeFileSync(path.join(d, 'short_description.txt'), listing.shortDescription + '\n');
    fs.writeFileSync(path.join(d, 'full_description.txt'), listing.description + '\n');
  }
console.log('Store-Texte erzeugt:', Object.keys(all).join(', '));

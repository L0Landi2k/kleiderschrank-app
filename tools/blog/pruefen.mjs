// Qualitätsprüfung für Blogartikel (läuft vor jedem Veröffentlichen, auch in der Wochenaufgabe).
// Aufruf: node tools/blog/pruefen.mjs [slug …]   (ohne Angabe: alle Artikel ab ALT_BIS)
// Bricht mit Fehlercode ab, wenn ein Artikel die Mindeststandards aus marketing/redaktion/LEITFADEN.md nicht erfüllt.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dir = join(root, 'site', 'src', 'blog');
// Die drei ersten Ratgeber-Artikel (vor dem Blog) sind kürzer und werden nach und nach überarbeitet.
const ALT = new Set(['capsule-wardrobe', 'koffer-packen', 'outfits-planen']);
const slugs = readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : slugs.filter((s) => !ALT.has(s));
let fehler = 0;
for (const slug of wanted) {
  const file = join(dir, `${slug}.md`);
  const probleme = [];
  const warn = [];
  if (!existsSync(file)) { console.error(`✗ ${slug}: Datei fehlt`); fehler++; continue; }
  const raw = readFileSync(file, 'utf8').replace(/\r/g, '');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) { console.error(`✗ ${slug}: Kopf fehlt`); fehler++; continue; }
  const meta = Object.fromEntries(m[1].split('\n').filter((l) => l.includes(':')).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const body = m[2];
  for (const k of ['title', 'description', 'date', 'category', 'image', 'imageAlt']) if (!meta[k]) probleme.push(`Kopf: ${k} fehlt`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) probleme.push('Dateiname: nur a-z, 0-9 und Bindestriche, höchstens 60 Zeichen');
  if (meta.date && !/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) probleme.push('date: Format JJJJ-MM-TT');
  if (meta.title && meta.title.length > 80) probleme.push(`title zu lang (${meta.title.length} > 80 Zeichen)`);
  if (meta.description && (meta.description.length < 110 || meta.description.length > 165)) probleme.push(`description: ${meta.description.length} Zeichen (110–165)`);
  const words = body.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').split(/\s+/).filter(Boolean).length;
  if (words < 1500) probleme.push(`zu kurz: ${words} Wörter (mindestens 1500, Ziel 1800–3000)`);
  if (words > 3500) warn.push(`sehr lang: ${words} Wörter`);
  const images = [...body.matchAll(/^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)\s*$/gm)];
  if (images.length < 2) probleme.push(`nur ${images.length} Bilder im Text (mindestens 2 plus Titelbild)`);
  for (const [, alt, url, cap] of [[null, meta.imageAlt, meta.image, 'x'], ...images]) {
    if (!url) continue;
    if (!existsSync(join(root, 'site', 'src', url))) probleme.push(`Bild fehlt: ${url}`);
    else if (!url.endsWith('.webp')) probleme.push(`Bild kein WebP: ${url}`);
    if (!alt || alt.length < 15) probleme.push(`Alt-Text fehlt/zu knapp: ${url}`);
    if (cap !== 'x' && !/KI-generiert|Foto:/.test(cap ?? '')) probleme.push(`Bildunterschrift ohne Herkunft („Bild: KI-generiert“ oder „Foto: …“): ${url}`);
  }
  const links = [...body.matchAll(/\]\(([^)\s]+)\)/g)].map((x) => x[1]).filter((u) => !u.startsWith('/img/'));
  const extern = links.filter((u) => /^https:\/\//.test(u));
  const intern = links.filter((u) => u.startsWith('/blog/'));
  if (extern.length < 3) probleme.push(`nur ${extern.length} externe Quellen-Links (mindestens 3)`);
  if (links.some((u) => /^http:\/\//.test(u))) probleme.push('unsichere http-Links');
  if (intern.length < 2) probleme.push(`nur ${intern.length} interne Links auf andere Blogartikel (mindestens 2)`);
  for (const u of intern) { const s = u.split('/')[2]; if (!slugs.includes(s)) probleme.push(`interner Link ins Leere: ${u}`); }
  if (!/^## Quellen\s*$/m.test(body)) probleme.push('Abschnitt „## Quellen“ fehlt');
  if (/^# /m.test(body)) probleme.push('keine H1 im Text (der Titel kommt aus dem Kopf)');
  if ((body.match(/^## /gm) ?? []).length < 5) probleme.push('weniger als 5 Zwischenüberschriften (##)');
  if (/[—–]/.test(body + meta.title + meta.description)) probleme.push('Gedankenstriche (— oder –) vermeiden: Hausstil');
  if (/\[\[|TODO|Lorem/i.test(body)) probleme.push('Platzhalter im Text');
  if (!/Tuckly/.test(body)) warn.push('kein Tuckly-Bezug im Text');
  const tag = probleme.length ? '✗' : '✓';
  console.log(`${tag} ${slug}: ${words} Wörter, ${images.length} Bilder, ${extern.length} Quellen, ${intern.length} interne Links`);
  for (const p of probleme) console.log(`   – ${p}`);
  for (const w of warn) console.log(`   (Hinweis: ${w})`);
  fehler += probleme.length ? 1 : 0;
}
process.exit(fehler ? 1 : 0);

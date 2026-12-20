// Baut die Landingpage (site/src → site/dist): Startseite, Rechtsseiten aus legal/*.md, Konto löschen.
// SITE_INDEX=1 erlaubt Suchmaschinen (erst setzen, wenn Impressum/Datenschutz geprüft und ohne Platzhalter sind).
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, 'src');
const out = join(here, 'dist');
const legal = join(here, '..', 'legal');
const index = process.env.SITE_INDEX === '1';

const LOGO = readFileSync(join(src, 'logo.svg'), 'utf8').replace(/<\?xml[^>]*>\s*/, '');
const robots = index ? '' : '<meta name="robots" content="noindex, nofollow">';
const year = new Date().getFullYear();
const footer = `<footer class="foot"><div class="wrap foot-in">
  <span>© ${year} Tuckly</span>
  <nav aria-label="Rechtliches"><a href="/blog/">Blog</a><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a><a href="/nutzungsbedingungen">Nutzungsbedingungen</a><a href="/konto-loeschen">Konto löschen</a><button type="button" class="linkbtn" data-consent-open>Cookie-Einstellungen</button></nav>
</div></footer>
<script src="/consent.js" defer></script>`;
const form = (id) => `<form class="wl" data-waitlist novalidate>
  <div class="wl-row">
    <label class="hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
    <input type="email" name="email" required autocomplete="email" placeholder="Deine E-Mail-Adresse" aria-label="E-Mail-Adresse" id="email-${id}">
    <button class="pill" type="submit">Eintragen</button>
  </div>
  <label class="wl-consent"><input type="checkbox" name="consent" required>
    <span>Ja, schickt mir eine E-Mail, wenn Tuckly verfügbar ist. Abmelden geht jederzeit. Mehr in der <a href="/datenschutz#warteliste">Datenschutzerklärung</a>.</span></label>
  <p class="wl-msg" role="status" aria-live="polite"></p>
</form>`;

// Häufige Fragen: einmal hier, daraus HTML (Startseite) und strukturierte Daten (FAQPage) für Suchmaschinen.
const FAQ = [
  ['Wann kommt Tuckly?', 'Wir planen den Start im App Store und bei Google Play Anfang 2027. Trag dich in die Warteliste ein, dann bekommst du eine Nachricht, sobald es losgeht.'],
  ['Was kostet Tuckly?', 'Tuckly ist dauerhaft kostenlos: mit Platz für 40 Teile, jeden Tag einem Outfit aus deinem Schrank, Tagebuch und Monatsrückblick, dazu zum Ausprobieren 3 Shop-Fotos, 2 Anproben, ein gepackter Koffer, ein Wochenplan und ein Tag mit drei Vorschlägen. Plus kostet 6,99 € im Monat oder 59,99 € im Jahr und lässt sich 14 Tage gratis testen, Premium 10,99 € bzw. 99,99 €, das Familien-Abo für zwei Erwachsene und ein Kind 12,99 € bzw. 109,99 €. Es gilt der Preis, den dir der Store vor dem Abschluss zeigt. Kündigen geht jederzeit über App Store oder Google Play.'],
  ['Kann ich Tuckly mit meinem Partner nutzen?', 'Ja. Mit einem Einladungscode verknüpft ihr eure Schränke, stellt euch gegenseitig Outfits zusammen und seht unter „Passend zu mir“ zwei Looks nebeneinander. Zum Einladen braucht eine Person ein Abo, wer eingeladen wird, zahlt nichts. Geteilt werden nur die freigestellten Bilder deiner Teile und ihre Angaben, keine Preise und kein Tagebuch.'],
  ['Gibt es Tuckly für die ganze Familie?', 'Ja. Im Familien-Abo nutzen zwei Erwachsene alle Abo-Funktionen, dazu kommen Kinderprofile: eine Stückliste mit Größen, „Mitwachsen“ zeigt, was in der nächsten Größe noch fehlt, und der Koffer packt für alle mit. Ein Kind ist inklusive, jedes weitere kostet 4 € im Monat, bis zu vier. Premium enthält ebenfalls ein Kinderprofil. Für Kinder gibt es kein Foto, kein Konto und keine KI.'],
  ['Ist Tuckly nur für Frauen?', 'Nein. Beim Start wählst du Damen, Herren oder einen individuellen Schrank. Vorschläge und Anprobe richten sich danach.'],
  ['Muss ich meinen ganzen Schrank fotografieren?', 'Nein. Tuckly kombiniert ab dem ersten Teil. Am besten fängst du mit deinen Lieblingsteilen an und ergänzt nach und nach, auch mehrere Teile auf einem Foto.'],
  ['Wie funktioniert die virtuelle Anprobe?', 'Jedes Teil wird einmal an das Studio-Modell angepasst. Danach wischst du dich frei durch Kombinationen und tippst auf „Anziehen“, um den Look fotorealistisch zu sehen. Wenn du möchtest, erstellt Tuckly aus einem Foto von dir ein eigenes Modell; dafür fragt die App extra um Zustimmung. Wie viele Anproben im Monat dabei sind, hängt vom Abo ab.'],
  ['Kann ich Kleidung aus Onlineshops anprobieren?', 'Ja. Teile einen Screenshot oder den Link aus der Shop-App mit Tuckly. Du siehst, wie viele Kombinationen mit deinen Sachen möglich sind, ob du schon etwas Ähnliches hast, und kannst das Teil mit deinen eigenen Sachen anprobieren.'],
  ['Was passiert mit meinen Fotos?', 'Dein Schrank liegt auf deinem Handy. Zur Erkennung und für die Shop-Bilder gehen Fotos mit deiner Zustimmung an unsere KI-Dienstleister, die sie nach ihren Bedingungen nicht zum Training nutzen. Eine Cloud-Sicherung gibt es nur, wenn du sie einschaltest. Alle Details stehen in der Datenschutzerklärung.'],
  ['Schickt Tuckly ständig Benachrichtigungen?', 'Nein. Tuckly meldet sich nur, wenn es dir etwas bringt: abends mit dem Outfit für morgen, bei einem Wetterumschwung, vor einem Termin oder einer Reise und wenn dein Monatsrückblick fertig ist. Höchstens einmal am Tag und viermal in der Woche, nie zwischen 21 und 7 Uhr. Jede Art lässt sich im Profil einzeln abschalten, und um Erlaubnis fragt Tuckly erst, nachdem du dein erstes Outfit getragen oder gespeichert hast.'],
  ['Wie packt Tuckly meinen Koffer?', 'Du gibst Ziel, Reisedaten und Gepäckgröße ein, auch mehrere Orte nacheinander. Tuckly holt das Wetter für jeden Ort, plant für jeden Tag ein Outfit aus deinem Schrank und macht daraus eine Packliste zum Abhaken. Sind Regen oder ein Kälteeinbruch möglich, packt Tuckly höchstens zwei Teile für alle Fälle ein und sagt dir, warum.'],
  ['Auf welchen Geräten läuft Tuckly?', 'Auf iPhone und Android-Handys. Die App gibt es auf Deutsch, Englisch, Französisch, Spanisch, Italienisch, Niederländisch, Polnisch, Portugiesisch und Türkisch.'],
];
const faqHtml = FAQ.map(([q, a], i) => `<details class="qa"${i === 0 ? ' open' : ''} data-reveal><summary><h3>${q}</h3><span class="plus" aria-hidden="true"></span></summary><p>${a.replace('Datenschutzerklärung', '<a href="/datenschutz">Datenschutzerklärung</a>')}</p></details>`).join('\n');
const SITE_URL = 'https://tuckly.de';
const jsonLd = JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': `${SITE_URL}/#org`, name: 'Tuckly', url: `${SITE_URL}/`, logo: `${SITE_URL}/img/apple-touch-icon.png`, email: 'support@tuckly.de',
      parentOrganization: { '@type': 'Organization', name: 'ModernMasterpieces' } },
    { '@type': 'WebSite', '@id': `${SITE_URL}/#web`, name: 'Tuckly', url: `${SITE_URL}/`, inLanguage: 'de-DE', publisher: { '@id': `${SITE_URL}/#org` } },
    { '@type': 'MobileApplication', name: 'Tuckly: Smarter Kleiderschrank', operatingSystem: 'iOS, Android', applicationCategory: 'LifestyleApplication',
      description: 'Kostenloser digitaler Kleiderschrank mit täglichem Outfit-Vorschlag; im Abo virtuelle Anprobe am eigenen Modell, Shop-Check, Partner verknüpfen und Kinderprofile.',
      inLanguage: ['de', 'en', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'tr'], image: `${SITE_URL}/img/og.jpg`, offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' }, publisher: { '@id': `${SITE_URL}/#org` } },
    { '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ],
}).replace(/</g, '\\u003c');

/** Kleiner Markdown-Umsetzer für die Rechtstexte: Überschriften, Absätze, Listen, Tabellen, Zitate, Fett, Code, Links. */
function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = esc(s)
    .replace(/\[\[(.+?)\]\]/g, '<mark class="ph">[[$1]]</mark>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`)
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:])/g, '$1<a href="$2">$2</a>')
    .replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.]+[\w])/g, '$1<a href="mailto:$2">$2</a>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${inline(esc(codes[+i])).replace(/<\/?mark[^>]*>/g, '')}</code>`.replace(/&amp;/g, '&amp;'));
}
function slug(s) { return s.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]).replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
/** Breite/Höhe einer WebP-Datei aus dem Dateikopf (VP8, VP8L, VP8X), damit der Browser Platz reserviert. */
function webpSize(file) {
  try {
    const b = readFileSync(file);
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
    if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  } catch { /* fehlt → ohne Maße */ }
  return null;
}
function figure(url, alt, caption, { eager = false } = {}) {
  const size = url.startsWith('/') ? webpSize(join(src, url)) : null;
  if (url.startsWith('/') && !size) throw new Error(`Bild fehlt oder ist kein WebP: ${url}`);
  const attrs = `src="${url}" alt="${esc(alt).replace(/"/g, '&quot;')}"${size ? ` width="${size[0]}" height="${size[1]}"` : ''}${eager ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}`;
  return `<figure class="fig"><img ${attrs}>${caption ? `<figcaption>${inline(caption)}</figcaption>` : ''}</figure>`;
}
export function markdown(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const html = [];
  let i = 0;
  const para = [];
  const flush = () => {
    if (!para.length) return;
    // Erst zusammenfügen, dann Inline-Format (Fett über Zeilenumbrüche); kurze Zeilen (Anschrift) behalten den Umbruch.
    let s = '';
    // Erzwungener Umbruch wie in Markdown: Zeile endet auf „\\“ oder zwei Leerzeichen.
    const hard = (l) => /\\$| {2}$/.test(l);
    para.forEach((l, k) => { s += (k ? (para[k - 1].length < 70 || hard(para[k - 1]) ? '\u0001' : ' ') : '') + l.trim().replace(/\\$/, ''); });
    html.push(`<p>${inline(s).replace(/\u0001/g, '<br>')}</p>`);
    para.length = 0;
  };
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { flush(); i++; continue; }
    if ((m = l.match(/^(#{1,4})\s+(.*)$/))) {
      flush();
      const n = m[1].length;
      const text = inline(m[2]);
      html.push(`<h${n} id="${slug(m[2])}">${text}</h${n}>`);
      i++; continue;
    }
    if (/^---+\s*$/.test(l)) { flush(); html.push('<hr>'); i++; continue; }
    // Bild als eigene Zeile: ![Alt](/img/… "Bildunterschrift") → <figure> mit Maßen (gegen Layout-Sprünge) und Lazy Loading.
    if ((m = l.match(/^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)\s*$/))) {
      flush();
      html.push(figure(m[2], m[1], m[3]));
      i++; continue;
    }
    if (l.startsWith('>')) {
      flush();
      const q = [];
      while (i < lines.length && lines[i].startsWith('>')) q.push(lines[i++].replace(/^>\s?/, ''));
      html.push(`<blockquote>${markdown(q.join('\n'))}</blockquote>`);
      continue;
    }
    if (l.startsWith('|')) {
      flush();
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(/^\|[\s:|-]+\|?\s*$/.test(rows[1] ?? '') ? 2 : 1);
      html.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body
        .map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      flush();
      // Listen mit einer Verschachtelungsebene; Folgezeilen gehören zum letzten Punkt.
      const ordered = /^\s*\d+\./.test(l);
      const items = [];
      while (i < lines.length && lines[i].trim() && (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) || /^\s{2,}\S/.test(lines[i]))) {
        const cur = lines[i];
        const im = cur.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
        if (im && im[1].length < 2) items.push({ text: im[3], sub: [] });
        else if (im) items[items.length - 1].sub.push(im[3]);
        else if (items.length) {
          const last = items[items.length - 1];
          if (last.sub.length) last.sub[last.sub.length - 1] += ' ' + cur.trim(); else last.text += ' ' + cur.trim();
        }
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      html.push(`<${tag}>${items.map((it) => `<li>${inline(it.text)}${it.sub.length ? `<ul>${it.sub.map((s) => `<li>${inline(s)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</${tag}>`);
      continue;
    }
    para.push(l);
    i++;
  }
  flush();
  return html.join('\n');
}

const page = (title, body, description = '', path = '', { head = '', main = 'legal', og = false, image = `${SITE_URL}/img/og.jpg` } = {}) => `<!doctype html>
<html lang="${path.startsWith('/en/') ? 'en' : 'de'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} – Tuckly</title>${description ? `<meta name="description" content="${description}">` : ''}
${robots}${path ? `<link rel="canonical" href="${SITE_URL}${path}">` : ''}<meta name="theme-color" content="#F7F4EE"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/img/icon-192.png" type="image/png" sizes="192x192">
${og ? `<meta property="og:site_name" content="Tuckly"><meta property="og:locale" content="de_DE"><meta property="og:type" content="article"><meta property="og:url" content="${SITE_URL}${path}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="stylesheet" href="/styles.css">${head}</head><body>
<header class="top"><div class="wrap top-in"><a class="brand" href="/" aria-label="Tuckly Startseite">${LOGO}<span>Tuckly</span></a>
<nav><a href="/blog/" class="navlink">Blog</a><a class="pill small" href="/#warteliste">Auf die Warteliste</a></nav></div></header>
<main class="${main}"><div class="wrap"><article class="doc">${body}</article></div></main>
${footer}</body></html>`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(src, 'img'), join(out, 'img'), { recursive: true });
cpSync(join(src, 'fonts'), join(out, 'fonts'), { recursive: true });
for (const f of ['styles.css', 'waitlist.js', 'motion.js', 'consent.js', 'favicon.svg', 'favicon.ico', '_headers']) cpSync(join(src, f), join(out, f));

const home = readFileSync(join(src, 'index.html'), 'utf8')
  .replace('<!--ROBOTS-->', robots)
  .replace('<!--LOGO-->', LOGO)
  .replace('<!--FORM:hero-->', form('hero'))
  .replace('<!--FORM:cta-->', form('cta'))
  .replace('<!--FAQ-->', faqHtml)
  .replace('<!--JSONLD-->', `<script type="application/ld+json">${jsonLd}</script>`)
  .replace('<!--FOOTER-->', footer);
writeFileSync(join(out, 'index.html'), home);

const docs = [
  ['datenschutz', 'Datenschutzerklärung', join(legal, 'datenschutz.de.md')],
  ['nutzungsbedingungen', 'Nutzungsbedingungen', join(legal, 'nutzungsbedingungen.de.md')],
  ['impressum', 'Impressum', join(legal, 'impressum.de.md')],
  ['konto-loeschen', 'Konto löschen', join(src, 'konto-loeschen.md')],
  ['en/privacy', 'Privacy Policy', join(legal, 'privacy.en.md')],
  ['en/terms', 'Terms of Use', join(legal, 'terms.en.md')],
];
let placeholders = 0;
// Beschreibungen für Suchergebnisse der Rechtsseiten
const DESCRIPTIONS = {
  'Konto löschen': 'So löschst du dein Tuckly-Konto und alle Daten auf unseren Servern.',
  Datenschutzerklärung: 'Welche Daten die Tuckly-App und tuckly.de verarbeiten, wofür, wie lange und welche Rechte du hast.',
  Nutzungsbedingungen: 'Nutzungsbedingungen der Tuckly-App: kostenlose Nutzung, Abo, Kündigung, Widerruf und Regeln für Inhalte.',
  Impressum: 'Impressum von Tuckly, einem Angebot von ModernMasterpieces, Inhaber Andreas Eßer.',
};
for (const [path, title, file] of docs) {
  const md = readFileSync(file, 'utf8');
  placeholders += (md.match(/\[\[/g) ?? []).length;
  mkdirSync(join(out, path), { recursive: true });
  writeFileSync(join(out, path, 'index.html'), page(title, markdown(md), DESCRIPTIONS[title] ?? '', `/${path}/`));
}
// Ziel nach Klick auf den Bestätigungslink in der Double-Opt-in-Mail (Brevo).
mkdirSync(join(out, 'warteliste-bestaetigt'), { recursive: true });
writeFileSync(join(out, 'warteliste-bestaetigt', 'index.html'), page('Anmeldung bestätigt', '<h1>Danke, du bist dabei</h1><p>Deine E-Mail-Adresse ist bestätigt. Wir schreiben dir einmal, sobald Tuckly im App Store und bei Google Play verfügbar ist. Abmelden kannst du dich jederzeit über den Link in unserer Mail oder per Nachricht an support@tuckly.de.</p><p><a href="/">Zur Startseite</a></p>'));
// Blog: Artikel aus src/blog/*.md (Kopf: title, description, date, optional updated, category, image, imageAlt).
// Artikel mit Datum in der Zukunft werden erst ab diesem Tag gebaut (geplante Veröffentlichung; site.yml baut täglich neu).
// BLOG_DRAFTS=1 zeigt sie trotzdem (Vorschau beim Schreiben). Die alten /ratgeber/-Adressen leitet worker.ts dauerhaft um.
const esc2 = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const drafts = process.env.BLOG_DRAFTS === '1';
const allArticles = readdirSync(join(src, 'blog')).filter((f) => f.endsWith('.md')).map((f) => {
  const raw = readFileSync(join(src, 'blog', f), 'utf8').replace(/\r/g, '');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`blog/${f}: Kopf (---) fehlt`);
  const meta = Object.fromEntries(m[1].split('\n').filter((l) => l.includes(':')).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  for (const k of ['title', 'description', 'date']) if (!meta[k]) throw new Error(`blog/${f}: ${k} fehlt im Kopf`);
  if (meta.image && !webpSize(join(src, meta.image))) throw new Error(`blog/${f}: Titelbild ${meta.image} fehlt`);
  // Eine führende H1 im Text ersetzt der Artikelkopf.
  const body = m[2].replace(/^\s*# .*\n/, '');
  const words = body.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').split(/\s+/).filter(Boolean).length;
  return { slug: f.replace(/\.md$/, ''), category: 'Ratgeber', ...meta, body, words };
}).sort((a, b) => b.date.localeCompare(a.date) || b.words - a.words);
const articles = allArticles.filter((a) => drafts || a.date <= today);
const scheduled = allArticles.filter((a) => !articles.includes(a));
const lastmod = Object.fromEntries(articles.map((a) => [`/blog/${a.slug}/`, a.updated ?? a.date]));
lastmod['/blog/'] = articles[0]?.date ?? today;
const dateDe = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const minutes = (a) => Math.max(1, Math.round(a.words / 200));
const ctaBox = `<aside class="art-cta"><p><strong>Tuckly kommt Anfang 2027.</strong> Der smarte Kleiderschrank für dein Handy: Outfits nach Wetter und Anlass, Anprobe am eigenen Modell, Shop-Check vor dem Kauf. Trag dich ein, dann sagen wir dir Bescheid, sobald die App da ist.</p><a class="pill" href="/#warteliste">Auf die Warteliste</a></aside>`;
const card = (a, big = false) => `<a class="art-card${big ? ' big' : ''}" href="/blog/${a.slug}/">${a.image ? `<img src="${a.image}" alt="" loading="${big ? 'eager' : 'lazy'}"${(() => { const s = webpSize(join(src, a.image)); return s ? ` width="${s[0]}" height="${s[1]}"` : ''; })()}>` : ''}<div class="art-card-in"><p class="kicker">${a.category} · ${minutes(a)} Min.</p><h2>${a.title}</h2><p>${a.description}</p><span>Weiterlesen</span></div></a>`;
const feedLink = '<link rel="alternate" type="application/rss+xml" title="Tuckly Blog" href="/blog/feed.xml">';
for (const a of articles) {
  const path = `/blog/${a.slug}/`;
  const image = a.image ? `${SITE_URL}${a.image}` : `${SITE_URL}/img/og.jpg`;
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BlogPosting', headline: a.title, description: a.description, datePublished: a.date, dateModified: a.updated ?? a.date, inLanguage: 'de-DE',
        mainEntityOfPage: `${SITE_URL}${path}`, image, wordCount: a.words, articleSection: a.category,
        author: { '@type': 'Organization', name: 'Tuckly-Redaktion', url: `${SITE_URL}/blog/` }, publisher: { '@type': 'Organization', name: 'Tuckly', logo: { '@type': 'ImageObject', url: `${SITE_URL}/img/apple-touch-icon.png` } } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Tuckly', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}/blog/` },
        { '@type': 'ListItem', position: 3, name: a.title, item: `${SITE_URL}${path}` }] },
    ],
  }).replace(/</g, '\\u003c');
  // Weiterlesen: erst gleiche Kategorie, dann die neuesten.
  const more = [...articles.filter((b) => b !== a && b.category === a.category), ...articles.filter((b) => b !== a && b.category !== a.category)].slice(0, 3);
  const hero = a.image ? figure(a.image, a.imageAlt ?? '', a.imageCaption ?? 'Bild: KI-generiert', { eager: true }).replace('class="fig"', 'class="fig hero"') : '';
  const body = `<p class="crumbs"><a href="/blog/">Blog</a> · ${a.category} · ${dateDe(a.date)}${a.updated ? ` · aktualisiert ${dateDe(a.updated)}` : ''} · ${minutes(a)} Min. Lesezeit</p>`
    + `<h1>${inline(a.title)}</h1><p class="lead">${inline(a.description)}</p>${hero}${markdown(a.body)}`
    + `<p class="byline">Von der Tuckly-Redaktion. Bilder in diesem Artikel sind, wo vermerkt, mit KI erstellt.</p>${ctaBox}`
    + (more.length ? `<section class="more"><h2>Weiterlesen</h2><div class="art-list">${more.map((b) => card(b)).join('')}</div></section>` : '');
  mkdirSync(join(out, 'blog', a.slug), { recursive: true });
  writeFileSync(join(out, 'blog', a.slug, 'index.html'), page(a.title, body, esc2(a.description), path, { head: `${feedLink}<script type="application/ld+json">${ld}</script>`, main: 'legal article', og: true, image }));
}
const [first, ...rest] = articles;
const list = first ? `${card(first, true)}<div class="art-grid">${rest.map((a) => card(a)).join('\n')}</div>` : '<p>Bald geht es hier los.</p>';
mkdirSync(join(out, 'blog'), { recursive: true });
writeFileSync(join(out, 'blog', 'index.html'), page('Blog: Outfits, Kleiderschrank und Stil', `<h1>Der Tuckly-Blog</h1><p class="lead-sm">Jede Woche ein ausführlicher Artikel rund um deinen Kleiderschrank: Outfits für jeden Anlass und jede Jahreszeit, Ordnung im Schrank, besser einkaufen und mehr aus dem machen, was du schon hast.</p><div class="blog-list">${list}</div>`, 'Der Tuckly-Blog: ausführliche Ratgeber zu Outfits, Capsule Wardrobe, Kleiderschrank-Ordnung, Koffer packen und Stil, mit dem, was schon in deinem Schrank hängt.', '/blog/', { main: 'legal article blog', og: true, head: feedLink }));
// RSS-Feed (für Feed-Reader und Pinterest/Planungs-Tools)
const xml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
writeFileSync(join(out, 'blog', 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Tuckly Blog</title><link>${SITE_URL}/blog/</link><description>Outfits, Kleiderschrank und Stil</description><language>de-de</language><atom:link href="${SITE_URL}/blog/feed.xml" rel="self" type="application/rss+xml"/>\n${articles.slice(0, 20).map((a) => `<item><title>${xml(a.title)}</title><link>${SITE_URL}/blog/${a.slug}/</link><guid>${SITE_URL}/blog/${a.slug}/</guid><pubDate>${new Date(a.date + 'T06:00:00Z').toUTCString()}</pubDate><description>${xml(a.description)}</description>${a.image ? `<enclosure url="${SITE_URL}${a.image}" type="image/webp" length="0"/>` : ''}</item>`).join('\n')}\n</channel></rss>\n`);
// Startseite: die drei neuesten Artikel als Karten
writeFileSync(join(out, 'index.html'), readFileSync(join(out, 'index.html'), 'utf8').replace('<!--BLOG-->', articles.slice(0, 3).map((a) => card(a)).join('\n')));
console.log(`Blog: ${articles.length} veröffentlicht${scheduled.length ? `, geplant: ${scheduled.map((a) => `${a.date} ${a.slug}`).join(', ')}` : ''}`);
for (const a of allArticles) console.log(`  ${a.date} ${a.slug}: ${a.words} Wörter`);
writeFileSync(join(out, '404.html'), page('Seite nicht gefunden', '<h1>Seite nicht gefunden</h1><p>Diese Seite gibt es nicht (mehr). <a href="/">Zur Startseite</a></p>'));
// Sitemap nur für die öffentliche Domain (Bestätigungsseite und 404 bewusst nicht).
const pages = ['/', '/blog/', ...articles.map((a) => `/blog/${a.slug}/`), '/datenschutz/', '/nutzungsbedingungen/', '/impressum/', '/konto-loeschen/', '/en/privacy/', '/en/terms/'];
writeFileSync(join(out, 'robots.txt'), index ? `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
if (index) writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${SITE_URL}${p}</loc><lastmod>${lastmod[p] ?? today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
// Cache-Busting: Bilder, CSS und JS bekommen ?v=<Inhalts-Hash>, damit Browser nach einem Bildtausch nicht
// eine Woche lang die alte Fassung aus dem Cache zeigen (Cache-Control für /img/* = 7 Tage).
const hashes = new Map();
const version = (rel) => {
  if (!hashes.has(rel)) {
    try { hashes.set(rel, createHash('sha256').update(readFileSync(join(out, rel))).digest('hex').slice(0, 8)); } catch { hashes.set(rel, ''); }
  }
  return hashes.get(rel);
};
const bust = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = join(dir, e.name);
    if (e.isDirectory()) { bust(f); continue; }
    if (!e.name.endsWith('.html')) continue;
    const html = readFileSync(f, 'utf8').replace(/(src|href)="\/((?:img\/[^"?#]+)|styles\.css|motion\.js|waitlist\.js)"/g,
      (m, attr, rel) => { const v = version(rel); return v ? `${attr}="/${rel}?v=${v}"` : m; });
    writeFileSync(f, html);
  }
};
bust(out);
console.log(`Seite gebaut (${index ? 'indexierbar' : 'noindex'}), offene Platzhalter in Rechtstexten: ${placeholders}`);

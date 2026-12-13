// Baut die Landingpage (site/src → site/dist): Startseite, Rechtsseiten aus legal/*.md, Konto löschen.
// SITE_INDEX=1 erlaubt Suchmaschinen (erst setzen, wenn Impressum/Datenschutz geprüft und ohne Platzhalter sind).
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
  <nav aria-label="Rechtliches"><a href="/ratgeber/">Ratgeber</a><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a><a href="/nutzungsbedingungen">Nutzungsbedingungen</a><a href="/konto-loeschen">Konto löschen</a></nav>
</div></footer>`;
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
  ['Was kostet Tuckly?', 'Du kannst Tuckly 14 Tage kostenlos mit allen Funktionen testen. Danach geht es mit einem Abo weiter; die Preise siehst du vor dem Abschluss im Store. Kündigen geht jederzeit über App Store oder Google Play.'],
  ['Ist Tuckly nur für Frauen?', 'Nein. Beim Start wählst du Damen, Herren oder einen individuellen Schrank. Vorschläge und Anprobe richten sich danach.'],
  ['Muss ich meinen ganzen Schrank fotografieren?', 'Nein. Tuckly kombiniert ab dem ersten Teil. Am besten fängst du mit deinen Lieblingsteilen an und ergänzt nach und nach, auch mehrere Teile auf einem Foto.'],
  ['Wie funktioniert die virtuelle Anprobe?', 'Jedes Teil wird einmal an das Studio-Modell angepasst. Danach wischst du dich frei durch Kombinationen und tippst auf „Anziehen“, um den Look fotorealistisch zu sehen. Wenn du möchtest, erstellt Tuckly aus einem Foto von dir ein eigenes Modell; dafür fragt die App extra um Zustimmung. Wie viele Anproben im Monat dabei sind, hängt vom Abo ab.'],
  ['Kann ich Kleidung aus Onlineshops anprobieren?', 'Ja. Teile einen Screenshot oder den Link aus der Shop-App mit Tuckly. Du siehst, wie viele Kombinationen mit deinen Sachen möglich sind, ob du schon etwas Ähnliches hast, und kannst das Teil mit deinen eigenen Sachen anprobieren.'],
  ['Was passiert mit meinen Fotos?', 'Dein Schrank liegt auf deinem Handy. Zur Erkennung und für die Shop-Bilder gehen Fotos mit deiner Zustimmung an unsere KI-Dienstleister, die sie nach ihren Bedingungen nicht zum Training nutzen. Eine Cloud-Sicherung gibt es nur, wenn du sie einschaltest. Alle Details stehen in der Datenschutzerklärung.'],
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
      description: 'Digitaler Kleiderschrank mit Outfit-Vorschlägen nach Wetter und Anlass, virtueller Anprobe am eigenen Modell und Shop-Check vor dem Kauf.',
      inLanguage: ['de', 'en', 'fr', 'es', 'it', 'nl', 'pl', 'pt', 'tr'], image: `${SITE_URL}/img/og.jpg`, publisher: { '@id': `${SITE_URL}/#org` } },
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

const page = (title, body, description = '', path = '', { head = '', main = 'legal', og = false } = {}) => `<!doctype html>
<html lang="${path.startsWith('/en/') ? 'en' : 'de'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} – Tuckly</title>${description ? `<meta name="description" content="${description}">` : ''}
${robots}${path ? `<link rel="canonical" href="${SITE_URL}${path}">` : ''}<meta name="theme-color" content="#F7F4EE"><link rel="icon" href="/favicon.svg" type="image/svg+xml">
${og ? `<meta property="og:site_name" content="Tuckly"><meta property="og:locale" content="de_DE"><meta property="og:type" content="article"><meta property="og:url" content="${SITE_URL}${path}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${SITE_URL}/img/og.jpg"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="stylesheet" href="/styles.css">${head}</head><body>
<header class="top"><div class="wrap top-in"><a class="brand" href="/" aria-label="Tuckly Startseite">${LOGO}<span>Tuckly</span></a>
<nav><a href="/ratgeber/" class="navlink">Ratgeber</a><a class="pill small" href="/#warteliste">Auf die Warteliste</a></nav></div></header>
<main class="${main}"><div class="wrap"><article class="doc">${body}</article></div></main>
${footer}</body></html>`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(src, 'img'), join(out, 'img'), { recursive: true });
cpSync(join(src, 'fonts'), join(out, 'fonts'), { recursive: true });
for (const f of ['styles.css', 'waitlist.js', 'motion.js', 'favicon.svg', '_headers']) cpSync(join(src, f), join(out, f));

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
  Nutzungsbedingungen: 'Nutzungsbedingungen der Tuckly-App: Testphase, Abo, Kündigung, Widerruf und Regeln für Inhalte.',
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
// Ratgeber: Artikel aus src/ratgeber/*.md (Kopf mit title, description, date), Übersicht unter /ratgeber/
const esc2 = (t) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const articles = readdirSync(join(src, 'ratgeber')).filter((f) => f.endsWith('.md')).map((f) => {
  const raw = readFileSync(join(src, 'ratgeber', f), 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const meta = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  return { slug: f.replace(/\.md$/, ''), ...meta, body: m[2] };
}).sort((a, b) => a.title.localeCompare(b.title, 'de'));
const dateDe = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const ctaBox = `<aside class="art-cta"><p><strong>Tuckly kommt Anfang 2027.</strong> Trag dich in die Warteliste ein, dann sagen wir dir Bescheid, sobald die App im App Store und bei Google Play ist.</p><a class="pill" href="/#warteliste">Auf die Warteliste</a></aside>`;
for (const a of articles) {
  const path = `/ratgeber/${a.slug}/`;
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Article', headline: a.title, description: a.description, datePublished: a.date, dateModified: a.date, inLanguage: 'de-DE',
        mainEntityOfPage: `${SITE_URL}${path}`, image: `${SITE_URL}/img/og.jpg`,
        author: { '@type': 'Organization', name: 'Tuckly', url: `${SITE_URL}/` }, publisher: { '@type': 'Organization', name: 'Tuckly', logo: { '@type': 'ImageObject', url: `${SITE_URL}/img/apple-touch-icon.png` } } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Tuckly', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Ratgeber', item: `${SITE_URL}/ratgeber/` },
        { '@type': 'ListItem', position: 3, name: a.title, item: `${SITE_URL}${path}` }] },
    ],
  }).replace(/</g, '\\u003c');
  const body = `<p class="crumbs"><a href="/ratgeber/">Ratgeber</a> · ${dateDe(a.date)}</p>${markdown(a.body)}${ctaBox}`;
  mkdirSync(join(out, 'ratgeber', a.slug), { recursive: true });
  writeFileSync(join(out, 'ratgeber', a.slug, 'index.html'), page(a.title, body, esc2(a.description), path, { head: `<script type="application/ld+json">${ld}</script>`, main: 'legal article', og: true }));
}
const list = articles.map((a) => `<a class="art-card" href="/ratgeber/${a.slug}/"><h2>${a.title}</h2><p>${a.description}</p><span>Weiterlesen</span></a>`).join('\n');
mkdirSync(join(out, 'ratgeber'), { recursive: true });
writeFileSync(join(out, 'ratgeber', 'index.html'), page('Ratgeber: Kleiderschrank, Outfits und Stil', `<h1>Ratgeber</h1><p class="lead-sm">Ideen und Anleitungen rund um deinen Kleiderschrank: Outfits planen, Koffer packen, Capsule Wardrobe.</p><div class="art-list">${list}</div>`, 'Ratgeber von Tuckly: Anleitungen für Capsule Wardrobe, Koffer packen und Outfits planen, mit dem, was schon in deinem Schrank hängt.', '/ratgeber/', { main: 'legal article', og: true }));
writeFileSync(join(out, '404.html'), page('Seite nicht gefunden', '<h1>Seite nicht gefunden</h1><p>Diese Seite gibt es nicht (mehr). <a href="/">Zur Startseite</a></p>'));
// Sitemap nur für die öffentliche Domain (Bestätigungsseite und 404 bewusst nicht).
const pages = ['/', '/ratgeber/', ...articles.map((a) => `/ratgeber/${a.slug}/`), '/datenschutz/', '/nutzungsbedingungen/', '/impressum/', '/konto-loeschen/', '/en/privacy/', '/en/terms/'];
writeFileSync(join(out, 'robots.txt'), index ? `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
if (index) writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${SITE_URL}${p}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod></url>`).join('\n')}\n</urlset>\n`);
console.log(`Seite gebaut (${index ? 'indexierbar' : 'noindex'}), offene Platzhalter in Rechtstexten: ${placeholders}`);

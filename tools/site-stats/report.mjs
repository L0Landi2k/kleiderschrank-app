// Besucherbericht tuckly.de aus D1 (Tabellen site_visits + waitlist). Läuft im Workflow „Website: Besucherzahlen“.
// Aufruf: node tools/site-stats/report.mjs <tage>   (im Ordner site/, wrangler.toml mit echter D1-ID)
import { execFileSync } from 'node:child_process';

const days = Math.max(1, Math.min(400, Number(process.argv[2]) || 28));
const wrangler = process.env.WRANGLER ?? '../server/node_modules/.bin/wrangler';
const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);

function q(sql) {
  const out = execFileSync(wrangler, ['d1', 'execute', 'kleiderschrank', process.env.D1_LOCAL ? '--local' : '--remote', '--json', '--command', sql], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const json = JSON.parse(out.slice(out.indexOf('[')));
  return json[0]?.results ?? [];
}
const W = `day >= '${since}'`;
const pct = (n, all) => (all ? `${Math.round((n / all) * 100)} %` : '–');
function table(title, rows, cols, total) {
  if (!rows.length) return `### ${title}\n\nNoch keine Daten.\n`;
  const head = `| ${cols.map((c) => c[1]).join(' | ')} |${total ? ' Anteil |' : ''}\n|${cols.map(() => '---').join('|')}|${total ? '---|' : ''}`;
  const body = rows.map((r) => `| ${cols.map((c) => r[c[0]] ?? '(unbekannt)').join(' | ')} |${total ? ` ${pct(r.besucher, total)} |` : ''}`).join('\n');
  return `### ${title}\n\n${head}\n${body}\n`;
}

const [tot] = q(`SELECT COUNT(*) AS aufrufe, COUNT(DISTINCT visitor || day) AS besucher FROM site_visits WHERE ${W}`);
const total = tot?.besucher ?? 0;
const group = (col, label, limit = 12) =>
  table(label, q(`SELECT COALESCE(${col}, '(unbekannt)') AS k, COUNT(DISTINCT visitor || day) AS besucher, COUNT(*) AS aufrufe FROM site_visits WHERE ${W} GROUP BY k ORDER BY besucher DESC LIMIT ${limit}`),
    [['k', label.split(' ')[0]], ['besucher', 'Besucher'], ['aufrufe', 'Aufrufe']], total);

// Herkunft zählt beim ersten Aufruf des Tages (Einstieg), sonst wäre jeder Klick auf der Seite „intern“.
const entry = (col, label, limit = 12) =>
  table(label, q(`SELECT COALESCE(${col}, '(keine)') AS k, COUNT(*) AS besucher FROM (
      SELECT ${col}, ROW_NUMBER() OVER (PARTITION BY visitor, day ORDER BY ts) AS n FROM site_visits WHERE ${W}) WHERE n = 1
    GROUP BY k ORDER BY besucher DESC LIMIT ${limit}`), [['k', label.split(' ')[0]], ['besucher', 'Besucher']], total);

const perDay = q(`SELECT day, COUNT(DISTINCT visitor) AS besucher, COUNT(*) AS aufrufe FROM site_visits WHERE ${W} GROUP BY day ORDER BY day`);
const signups = q(`SELECT COUNT(*) AS n, SUM(confirmed_at IS NOT NULL) AS bestaetigt FROM waitlist WHERE created_at >= ${Date.parse(since)}`)[0] ?? {};
const signupSources = q(`SELECT COALESCE((SELECT v.source FROM site_visits v WHERE v.visitor = w.visitor ORDER BY v.ts LIMIT 1), '(vor der Zählung)') AS quelle, COUNT(*) AS anmeldungen
  FROM waitlist w WHERE w.created_at >= ${Date.parse(since)} GROUP BY quelle ORDER BY anmeldungen DESC`);
const cities = q(`SELECT COALESCE(city, '?') || ' (' || COALESCE(country, '?') || ')' AS k, COUNT(DISTINCT visitor || day) AS besucher, COUNT(*) AS aufrufe FROM site_visits WHERE ${W} GROUP BY k ORDER BY besucher DESC LIMIT 15`);
const hours = q(`SELECT hour AS k, COUNT(DISTINCT visitor || day) AS besucher, COUNT(*) AS aufrufe FROM site_visits WHERE ${W} GROUP BY hour ORDER BY hour`);

const out = [
  `## Besucher tuckly.de: letzte ${days} Tage (seit ${since})`,
  '',
  `**${total} Besucher**, ${tot?.aufrufe ?? 0} Seitenaufrufe, **${signups.n ?? 0} Wartelisten-Eintragungen** (${signups.bestaetigt ?? 0} bestätigt).`,
  'Besucher = verschiedene Personen je Tag (ohne Cookies gezählt, Bots herausgefiltert).',
  '',
  table('Je Tag', perDay, [['day', 'Tag'], ['besucher', 'Besucher'], ['aufrufe', 'Aufrufe']]),
  entry('source', 'Quelle (Google, Instagram, TikTok, direkt …)'),
  table('Anmeldungen nach Quelle', signupSources, [['quelle', 'Quelle'], ['anmeldungen', 'Anmeldungen']]),
  entry('utm_campaign', 'Kampagne (utm_campaign)'),
  entry('ref_host', 'Verweisende Seite'),
  group('country', 'Land'),
  table('Stadt', cities, [['k', 'Stadt'], ['besucher', 'Besucher'], ['aufrufe', 'Aufrufe']], total),
  group('device', 'Gerät'),
  group('os', 'System'),
  group('browser', 'Browser'),
  group('lang', 'Sprache'),
  group('path', 'Seite', 20),
  table('Uhrzeit (Berlin)', hours, [['k', 'Stunde'], ['besucher', 'Besucher'], ['aufrufe', 'Aufrufe']]),
  '',
  'Alter, Geschlecht und Interessen: Google Analytics → Property „Tuckly Website (tuckly.de)“ → Berichte → Nutzer → Demografische Merkmale (nur Besucher mit Einwilligung).',
].join('\n');
console.log(out);

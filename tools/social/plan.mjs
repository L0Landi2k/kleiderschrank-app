// Erzeugt aus marketing/social/plan/videos.mjs die lesbaren Dateien PLAN.md (Kalender) und SKRIPTE.md (alle Skripte)
// sowie produktion.json (Higgsfield-Aufträge mit Prompts). Aufruf: node tools/social/plan.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { START, videos, carousels } from '../../marketing/social/plan/videos.mjs';
import { TILLY } from '../../marketing/social/plan/tilly.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'marketing/social/plan');

// Credit-Schätzung (Higgsfield Plus, Stand 21.12.2026; nach den ersten 3 Videos mit echten Werten ersetzen)
// HappyWan: angenommen 5 Credits je angefangene 5 s Sprechzeit (≈ 14 Zeichen/s); Seedance 5-s-Clip 35; Nano Banana 0,5 je Bild.
export const CREDITS = { tilly5s: 5, broll: 35, still: 0.5, carouselImage: 0.5, retry: 1.5 };
export const speechSeconds = (text) => Math.ceil(text.length / 14);
const DAYS = { Mo: 0, Di: 1, Mi: 2, Do: 3, Fr: 4, Sa: 5, So: 6 };
// Uhrzeit: werktags 17:00 (TikTok-Spitze nachmittags/abends, Instagram Di–Do 14–18 Uhr), Wochenende 11:00
const TIME = { Mo: '17:00', Di: '17:00', Mi: '17:00', Do: '17:00', Fr: '16:00', Sa: '11:00', So: '11:00' };
const PILLAR = { anprobe: 'Anprobe', schrank: 'Clueless/Heute', koffer: 'Koffer', zahlen: 'Zahlen/Ausmisten', funktion: 'Funktion' };
const SRC = { app: 'App-Aufnahme', tilly: 'Tilly (HappyWan)', broll: 'KI-Clip (Seedance)', still: 'Standbild', card: 'Textkarte' };

export function dateOf(v, start = START) {
  const d = new Date(start + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + (v.week - 1) * 7 + DAYS[v.day]);
  return d.toISOString().slice(0, 10);
}
export const timeOf = (v) => (videos.filter((x) => x.week === v.week && x.day === v.day).indexOf(v) === 1 ? '20:00' : TIME[v.day]);

export function creditsOf(v) {
  let c = v.format === 'tilly' ? Math.ceil(speechSeconds(tillyScript(v)) / 5) * CREDITS.tilly5s : 0;
  for (const s of v.scenes) if (s.src === 'broll') c += CREDITS.broll; else if (s.src === 'still' && s.prompt) c += CREDITS.still;
  return c;
}
// Tilly spricht den ganzen Text in einem Stück; der Schnitt legt App-Bilder darüber (B-Roll über Ton).
export const tillyScript = (v) => v.scenes.map((s) => s.say).filter(Boolean).join(' ');

const de = (iso) => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; };
const wd = (iso) => ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(iso + 'T12:00:00Z').getUTCDay()];

function planMd() {
  const tot = videos.reduce((s, v) => s + creditsOf(v), 0) + carousels.reduce((s, k) => s + (k.prompt.startsWith('App-Bilder') ? 0 : 2 * CREDITS.carouselImage), 0);
  const by = (k) => videos.filter((v) => v.pillar === k).length;
  let s = `# Contentplan Tuckly (TikTok + Instagram)\n\nErzeugt aus \`videos.mjs\` mit \`node tools/social/plan.mjs\`. Nicht von Hand ändern.\n\n`;
  s += `Start: ${de(START)} (verschiebt sich, bis Tuckly öffentlich im Store ist: \`START\` in videos.mjs ändern und neu erzeugen).\n\n`;
  s += `**${videos.length} Videos, ${carousels.length} Karussells, ${videos.filter((v) => v.format === 'tilly').length} davon mit Tilly.** `;
  s += `Säulen: ${Object.entries(PILLAR).map(([k, l]) => `${l} ${by(k)}`).join(', ')}.\n\n`;
  s += `Geschätzte Higgsfield-Credits: **${Math.round(tot)}**, mit Neuversuchen (×${CREDITS.retry}) **${Math.round(tot * CREDITS.retry)} von 1.200** (Plus). `;
  s += `Annahmen in \`tools/social/plan.mjs\` (CREDITS), nach den ersten drei Videos mit echten Werten ersetzen. Rest: Vorrat für Monat 2 (Tilly-Clips verfallen nicht, Credits evtl. schon).\n\n`;
  s += `Jedes Video geht auf TikTok und Instagram (Reel). Auf Instagram laufen Variante B und C des Hooks als Probe-Reels (nur Nicht-Follower).\n\n`;
  for (let w = 1; w <= Math.max(...videos.map((v) => v.week)); w++) {
    s += `## Woche ${w}\n\n| Datum | Zeit | Nr. | Säule | Art | Länge | Titel | Credits |\n|---|---|---|---|---|---|---|---|\n`;
    for (const v of videos.filter((x) => x.week === w)) {
      const d = dateOf(v);
      s += `| ${wd(d)} ${de(d)} | ${timeOf(v)} | ${v.id} | ${PILLAR[v.pillar]} | ${v.format === 'tilly' ? 'Tilly + App' : 'App'} | ${v.length} s | ${v.title} | ${creditsOf(v)} |\n`;
    }
    const ks = carousels.filter((k) => k.week === w);
    if (ks.length) s += `\nKarussell (Sa 11:00, Instagram + TikTok-Fotomodus): ${ks.map((k) => `${k.id} ${k.title}`).join('; ')}\n`;
    s += '\n';
  }
  return s;
}

function skripteMd() {
  let s = `# Skripte Tuckly Social Media\n\nErzeugt aus \`videos.mjs\`. Regeln: \`../MANAGER.md\`, Moderatorin: \`TILLY.md\`.\n\n`;
  s += `Legende Quelle: ${Object.values(SRC).join(', ')}. Text = Schrift im Bild, Sprechtext = Tilly (auch Untertitel).\n\n`;
  for (const v of videos) {
    const d = dateOf(v);
    s += `---\n\n## ${v.id} · ${v.title}\n\n${wd(d)} ${de(d)}, ${timeOf(v)} · ${PILLAR[v.pillar]} · ${v.format === 'tilly' ? 'Tilly + App' : 'nur App'} · ca. ${v.length} s · ${creditsOf(v)} Credits\n\n`;
    s += `**Hooks** (erste 2 Sekunden, groß im Bild)\n\n${v.hooks.map((h, i) => `- ${'ABC'[i]}: ${h}`).join('\n')}\n\n`;
    s += `| # | Quelle | Bild | Text im Bild | Sprechtext |\n|---|---|---|---|---|\n`;
    v.scenes.forEach((sc, i) => {
      const bild = sc.rec ? `\`${sc.rec}\`` : sc.prompt ? sc.prompt : '';
      s += `| ${i + 1} | ${SRC[sc.src]} | ${bild} | ${sc.text ?? ''} | ${sc.say ?? ''} |\n`;
    });
    if (v.format === 'tilly') s += `\n**Higgsfield HappyWan, ein Stück (Tilly, ${TILLY.voice.short}):** „${tillyScript(v)}“\n`;
    s += `\n**Bildunterschrift:** ${v.caption}\n\n**Hashtags:** ${v.tags.join(' ')}  \n**Suchbegriffe (in Text + Bildunterschrift):** ${v.search.join(', ')}\n\n`;
  }
  s += `---\n\n# Karussells\n\n`;
  for (const k of carousels) {
    s += `## ${k.id} · ${k.title} (Woche ${k.week})\n\nBildidee: ${k.prompt}\n\n${k.slides.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n`;
  }
  return s;
}

// Aufträge für Higgsfield (über den MCP-Connector in Claude abarbeiten), mit Zielpfad im Produktionsordner
function produktion() {
  const jobs = [];
  for (const v of videos) {
    if (v.format === 'tilly') jobs.push({ video: v.id, kind: 'tilly', model: 'HappyWan', image: TILLY.referenceImage, voice: TILLY.voice.prompt, script: tillyScript(v), prompt: TILLY.scenePrompt, out: `marketing/social/produktion/${v.id}/tilly.mp4` });
    v.scenes.forEach((sc, i) => {
      if (sc.src === 'broll') jobs.push({ video: v.id, kind: 'broll', model: 'Seedance', seconds: 5, aspect: '9:16', prompt: sc.prompt, out: `marketing/social/produktion/${v.id}/s${i + 1}.mp4` });
      if (sc.src === 'still' && sc.prompt) jobs.push({ video: v.id, kind: 'still', model: 'Nano Banana', aspect: '9:16', prompt: sc.prompt, out: `marketing/social/produktion/${v.id}/s${i + 1}.png` });
    });
  }
  for (const k of carousels) if (!k.prompt.startsWith('App-Bilder')) {
    for (const aspect of ['4:5', '9:16']) jobs.push({ video: k.id, kind: 'still', model: 'Nano Banana', aspect, prompt: k.prompt + ', viel ruhige Fläche oben für Text, fotorealistisch, ohne Text, ohne Logos', out: `marketing/social/produktion/${k.id}/bg-${aspect.replace(':', 'x')}.png` });
  }
  return jobs;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(path.join(out, 'PLAN.md'), planMd());
  fs.writeFileSync(path.join(out, 'SKRIPTE.md'), skripteMd());
  const jobs = produktion();
  fs.writeFileSync(path.join(out, 'produktion.json'), JSON.stringify(jobs, null, 2) + '\n');
  console.log(`PLAN.md, SKRIPTE.md, produktion.json (${jobs.length} Higgsfield-Aufträge) geschrieben.`);
}

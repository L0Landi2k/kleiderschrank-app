// Schneidet ein Video aus dem Contentplan zusammen: 1080×1920, 30 fps, H.264/AAC, ohne Wasserzeichen.
//
//   node tools/social/render.mjs V01            → Hook A
//   node tools/social/render.mjs V01 --hook all → Hook A, B, C (B/C für Instagram-Probe-Reels)
//   node tools/social/render.mjs all            → alle Videos, deren Material vollständig ist
//   node tools/social/render.mjs V01 --draft    → fehlendes Material als Platzhalter (zum Prüfen von Takt und Text)
//
// Material (siehe README.md):
//   marketing/social/produktion/_app/<rec>.(mp4|webm|mov|png|jpg)   App-Aufnahmen (record.mjs oder Handy)
//   marketing/social/produktion/<id>/tilly.mp4                       Tilly spricht den ganzen Text (HappyWan)
//   marketing/social/produktion/<id>/s<n>.(mp4|png|jpg)              KI-Clip/Standbild für Szene n
// Ergebnis: marketing/social/fertig/<id>-<hook>.mp4 + .jpg (Titelbild) + .txt (Bildunterschrift mit Hashtags)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { videos } from '../../marketing/social/plan/videos.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const PROD = path.join(root, 'marketing/social/produktion');
const OUT = path.join(root, 'marketing/social/fertig');
const FONTS = path.join(here, 'fonts');
const W = 1080, H = 1920, FPS = 30;
const BG = '0xF6F5F2'; // theme canvas
// Sichere Zone: oben 140 px (Statuszeile/Tabs), unten 400 px (Bildunterschrift, Knöpfe), rechts 140 px (Like-Leiste)
const SAFE = { top: 140, bottom: 400, right: 140 };

const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
const probe = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());
const find = (dir, base, exts) => exts.map((e) => path.join(dir, `${base}.${e}`)).find((f) => fs.existsSync(f));
const VID = ['mp4', 'webm', 'mov'], IMG = ['png', 'jpg', 'jpeg', 'webp'];

function sourceOf(v, sc, i) {
  if (sc.src === 'app') return find(path.join(PROD, '_app'), sc.rec, [...VID, ...IMG]);
  if (sc.src === 'broll' || sc.src === 'still') return find(path.join(PROD, v.id), `s${i + 1}`, [...VID, ...IMG]);
  if (sc.src === 'tilly') return find(path.join(PROD, v.id), 'tilly', VID);
  return null; // card
}
export function missing(v) {
  return v.scenes.map((sc, i) => (sc.src === 'card' || sourceOf(v, sc, i) ? null : sc.src === 'app' ? `_app/${sc.rec}` : sc.src === 'tilly' ? `${v.id}/tilly.mp4` : `${v.id}/s${i + 1}`)).filter(Boolean);
}

// Szenenlängen: Mit Tilly bestimmt ihr Ton den Takt (Anteil am Sprechtext), Einstiegsclips ohne Text 2 s.
// Ohne Tilly: Clips/Karten 2,5 s, der Rest teilt sich die Ziellänge.
function timing(v, tillyDur) {
  if (tillyDur) {
    const fixed = v.scenes.map((s) => (s.say ? 0 : 2));
    const chars = v.scenes.reduce((n, s) => n + (s.say?.length ?? 0), 0);
    let t = 0;
    return v.scenes.map((s, i) => { const d = s.say ? (tillyDur * s.say.length) / chars : fixed[i]; const r = { start: t, dur: d, audioAt: null }; t += d; return r; })
      .map((r, i, all) => ({ ...r, audioAt: v.scenes[i].say ? all.slice(0, i).filter((_, k) => v.scenes[k].say).reduce((n, x) => n + x.dur, 0) : null }));
  }
  const fixed = v.scenes.map((s) => (s.src === 'broll' || s.src === 'card' ? 2.5 : 0));
  const rest = Math.max(v.length - fixed.reduce((a, b) => a + b, 0), 2 * v.scenes.length);
  const flex = v.scenes.filter((_, i) => !fixed[i]).length || 1;
  let t = 0;
  return v.scenes.map((_, i) => { const d = fixed[i] || rest / flex; const r = { start: t, dur: d, audioAt: null }; t += d; return r; });
}

// Abgerundete Maske für den App-Bildschirm (Telefon-Optik ohne fremden Rahmen)
function roundedMask(tmp, w, h, r) {
  const f = path.join(tmp, `mask-${w}x${h}.png`);
  if (!fs.existsSync(f)) {
    const e = `if(gt(abs(X-${w}/2),${w}/2-${r})*gt(abs(Y-${h}/2),${h}/2-${r}),if(lte(hypot(abs(X-${w}/2)-(${w}/2-${r}),abs(Y-${h}/2)-(${h}/2-${r})),${r}),255,0),255)`;
    ff(['-f', 'lavfi', '-i', `color=black:s=${w}x${h}`, '-vf', `format=gray,geq=lum='${e}'`, '-frames:v', '1', f]);
  }
  return f;
}

function renderScene(v, sc, i, tm, tilly, tmp, draft) {
  const out = path.join(tmp, `scene${i}.mp4`);
  const d = tm.dur.toFixed(3);
  const src = sourceOf(v, sc, i);
  const enc = ['-t', d, '-r', String(FPS), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-an', out];
  const fill = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`;
  const isImg = (f) => IMG.includes(path.extname(f).slice(1).toLowerCase());
  if (sc.src === 'card' || (!src && draft)) {
    ff(['-f', 'lavfi', '-i', `color=${BG}:s=${W}x${H}:r=${FPS}`, ...enc]);
  } else if (!src) {
    throw new Error(`${v.id}: Material fehlt für Szene ${i + 1} (${sc.src}${sc.rec ? ' ' + sc.rec : ''})`);
  } else if (sc.src === 'app') {
    // App-Bildschirm auf Creme, abgerundet, unter dem Textbereich (oben bleibt Platz für Hook/Szenentext)
    const ph = 1340, pw = Math.round((ph * 9) / 19.5) & ~1, r = 56;
    const mask = roundedMask(tmp, pw, ph, r);
    const input = isImg(src) ? ['-loop', '1', '-i', src] : ['-stream_loop', '-1', '-i', src];
    ff(['-f', 'lavfi', '-i', `color=${BG}:s=${W}x${H}:r=${FPS}`, ...input, '-i', mask, '-filter_complex',
      `[1:v]scale=${pw}:${ph}:force_original_aspect_ratio=increase,crop=${pw}:${ph},format=rgba[s];[2:v]format=gray[m];[s][m]alphamerge[a];[0:v][a]overlay=(W-w)/2:430:shortest=1`, ...enc]);
  } else if (sc.src === 'tilly') {
    ff(['-ss', String(tm.audioAt), '-i', src, '-vf', fill, ...enc]);
  } else if (isImg(src)) {
    // Standbild: langsamer Zoom (Ken Burns)
    const frames = Math.ceil(tm.dur * FPS);
    ff(['-loop', '1', '-i', src, '-vf', `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='1+0.0008*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${frames}:s=${W}x${H}:fps=${FPS}`, ...enc]);
  } else {
    ff(['-stream_loop', '-1', '-i', src, '-vf', fill, ...enc]);
  }
  return out;
}

// Untertitel/Texte als ASS (libass): Hook groß oben, Szenentext als Kasten, Sprechtext unten, KI-Kennzeichnung oben links
const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = (s % 60).toFixed(2).padStart(5, '0'); return `${h}:${String(m).padStart(2, '0')}:${x}`; };
const esc = (t) => t.replace(/\\/g, '').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\n/g, '\\N');
function wrapSay(text, max = 34) {
  // Untertitel in kurze Stücke (max. 2 Zeilen), damit sie mit dem Ton laufen
  const words = text.split(/\s+/), chunks = [];
  let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max * 2) { chunks.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}
function ass(v, tm, hook, aiLabel) {
  const total = tm.at(-1).start + tm.at(-1).dur;
  const mr = SAFE.right + 40, ml = 80;
  let s = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 0\n\n[V4+ Styles]\n`;
  s += 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n';
  // Farben im ASS-Format &HAABBGGRR
  s += `Style: Hook,DM Serif Display,88,&H00141414,&H00141414,&H10FFFFFF,&H10FFFFFF,0,0,0,0,100,100,0,0,3,22,0,8,${ml},${mr},${SAFE.top + 60},1\n`;
  s += `Style: Text,Inter SemiBold,54,&H00141414,&H00141414,&H18FFFFFF,&H18FFFFFF,0,0,0,0,100,100,0,0,3,16,0,8,${ml},${mr},${SAFE.top + 110},1\n`;
  s += `Style: Card,DM Serif Display,96,&H00141414,&H00141414,&H00F2F5F6,&H00F2F5F6,0,0,0,0,100,100,0,0,1,0,0,5,${ml},${ml},0,1\n`;
  s += `Style: Say,Inter,60,&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,1,0,0,0,100,100,0,0,1,5,2,2,${ml},${mr},${SAFE.bottom + 40},1\n`;
  s += `Style: Label,Inter SemiBold,34,&H00FFFFFF,&H00FFFFFF,&H90141414,&H90141414,0,0,0,0,100,100,0,0,3,10,0,7,48,0,${SAFE.top - 70},1\n`;
  s += '\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  const ev = (a, b, st, t) => { s += `Dialogue: 0,${ts(a)},${ts(b)},${st},,0,0,0,,${esc(t)}\n`; };
  const hookEnd = Math.min(2.4, tm[0].dur + (tm[1]?.dur ?? 0));
  ev(0, hookEnd, 'Hook', hook);
  v.scenes.forEach((sc, i) => {
    const { start, dur } = tm[i];
    if (sc.src === 'card') ev(start, start + dur, 'Card', sc.text ?? '');
    else if (sc.text) ev(Math.max(start, i === 0 ? hookEnd : start), start + dur, 'Text', sc.text);
    if (sc.say) {
      const parts = wrapSay(sc.say), per = dur / parts.reduce((n, p) => n + p.length, 0);
      let t = start;
      for (const p of parts) { ev(t, t + p.length * per, 'Say', p); t += p.length * per; }
    }
  });
  if (aiLabel) ev(0, total, 'Label', 'KI-generiert');
  return s;
}

export function render(v, { hook = 'A', draft = false } = {}) {
  const tillyFile = v.format === 'tilly' ? find(path.join(PROD, v.id), 'tilly', VID) : null;
  const miss = missing(v);
  if (miss.length && !draft) throw new Error(`${v.id}: Material fehlt: ${miss.join(', ')}`);
  const tm = timing(v, tillyFile ? probe(tillyFile) : 0);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `social-${v.id}-`));
  try {
    const parts = v.scenes.map((sc, i) => renderScene(v, sc, i, tm[i], tillyFile, tmp, draft));
    fs.writeFileSync(path.join(tmp, 'list.txt'), parts.map((p) => `file '${p}'`).join('\n'));
    const aiLabel = v.scenes.some((s) => s.src === 'tilly' || s.src === 'broll' || (s.src === 'still' && s.prompt));
    const hookText = v.hooks['ABC'.indexOf(hook)];
    fs.writeFileSync(path.join(tmp, 'text.ass'), ass(v, tm, hookText, aiLabel));
    fs.mkdirSync(OUT, { recursive: true });
    const name = `${v.id}-${hook}${draft && miss.length ? '-entwurf' : ''}`;
    const total = tm.at(-1).start + tm.at(-1).dur;
    // Ton: Tilly ab dem ersten Sprech-Szenenbeginn; sonst stumm (Sound wird in TikTok/Instagram gewählt, keine Musik einbrennen)
    const firstSay = v.scenes.findIndex((s) => s.say);
    const audio = tillyFile
      ? ['-i', tillyFile, '-filter_complex', `[1:a]adelay=${Math.round(tm[firstSay].start * 1000)}|${Math.round(tm[firstSay].start * 1000)},apad[a]`, '-map', '0:v', '-map', '[a]']
      : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a'];
    ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), ...audio,
      '-vf', `ass=${path.join(tmp, 'text.ass')}:fontsdir=${FONTS}`, '-t', total.toFixed(3),
      '-r', String(FPS), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-profile:v', 'high', '-movflags', '+faststart',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', path.join(OUT, `${name}.mp4`)]);
    ff(['-ss', '0.6', '-i', path.join(OUT, `${name}.mp4`), '-frames:v', '1', '-q:v', '3', path.join(OUT, `${name}.jpg`)]);
    fs.writeFileSync(path.join(OUT, `${name}.txt`), `${v.caption}\n\n${v.tags.join(' ')}\n`);
    return { file: path.join(OUT, `${name}.mp4`), seconds: total, missing: miss };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const draft = args.includes('--draft');
  const hi = args.indexOf('--hook');
  const hooks = hi >= 0 ? (args[hi + 1] === 'all' ? ['A', 'B', 'C'] : [args[hi + 1]]) : ['A'];
  const ids = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--hook');
  const list = ids.includes('all') ? videos : videos.filter((v) => ids.includes(v.id));
  if (!list.length) { console.log('Aufruf: node tools/social/render.mjs <V01|all> [--hook A|B|C|all] [--draft]'); process.exit(1); }
  for (const v of list) {
    if (!draft && missing(v).length) { console.log(`– ${v.id} übersprungen, fehlt: ${missing(v).join(', ')}`); continue; }
    for (const h of hooks) { const r = render(v, { hook: h, draft }); console.log(`✓ ${path.relative(root, r.file)} (${r.seconds.toFixed(1)} s)${r.missing.length ? ' Platzhalter: ' + r.missing.join(', ') : ''}`); }
  }
}

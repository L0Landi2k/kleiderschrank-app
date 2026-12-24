// Schneidet ein Video aus dem Contentplan zusammen: 1080×1920, 30 fps, H.264/AAC, ohne Wasserzeichen.
//
//   node tools/social/render.mjs V01            → Hook A
//   node tools/social/render.mjs V01 --hook all → Hook A, B, C (B/C für Instagram-Probe-Reels)
//   node tools/social/render.mjs all            → alle Videos, deren Material vollständig ist
//   node tools/social/render.mjs V01 --draft    → fehlendes Material als Platzhalter (zum Prüfen von Takt und Text)
//
// Material (siehe README.md):
//   marketing/social/produktion/_app/<rec>.(mp4|webm|mov|png|jpg)   App-Aufnahmen (record.mjs)
//   marketing/social/produktion/<id>/stimme.wav + takt.json          Sprachaufnahme des ganzen Textes und Beginn jeder Szene darin (s)
//   marketing/social/produktion/<id>/s<n>.mp4                        Tilly im Bild (nur erste und letzte Szene, ihr Ton wird nicht benutzt)
//   marketing/social/produktion/<id>/s<n>.(mp4|png|jpg)              KI-Clip/Standbild für Szene n
// Ergebnis: marketing/social/fertig/<id>-<hook>.mp4 + .jpg (Titelbild) + .txt (Bildunterschrift mit Hashtags) + .titel.txt (YouTube Shorts)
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
// App-Szenen: Überschrift und Untertitel stehen über dem Handy, damit nichts die App verdeckt
const PHONE_TOP = 440;
const CARD_IMG_TOP = 480;

const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
const find = (dir, base, exts) => exts.map((e) => path.join(dir, `${base}.${e}`)).find((f) => fs.existsSync(f));
const VID = ['mp4', 'webm', 'mov'], IMG = ['png', 'jpg', 'jpeg', 'webp'];

function sourceOf(v, sc, i) {
  if (sc.src === 'app') return find(path.join(PROD, '_app'), sc.rec, [...VID, ...IMG]);
  if (sc.src === 'broll' || sc.src === 'still') return find(path.join(PROD, v.id), `s${i + 1}`, [...VID, ...IMG]);
  if (sc.src === 'tilly') return find(path.join(PROD, v.id), `s${i + 1}`, VID);
  return null; // card
}
export function missing(v) {
  return v.scenes.map((sc, i) => (sc.src === 'card' || sourceOf(v, sc, i) ? null : sc.src === 'app' ? `_app/${sc.rec}` : `${v.id}/s${i + 1}`)).filter(Boolean);
}

// Stimme und Takt: takt.json = { "scenes": [Beginn je Szene in s], "end": Ende, "words": [Beginn je Wort] }. Die Stimme läuft über das ganze Video,
// Tilly ist nur in ihren Szenen im Bild (Sprech-Clips kosten je Sekunde, App-Szenen nichts).
function voiceOf(v) {
  const dir = path.join(PROD, v.id);
  const wav = find(dir, 'stimme', ['wav', 'mp3']), takt = path.join(dir, 'takt.json');
  return wav && fs.existsSync(takt) ? { wav, ...JSON.parse(fs.readFileSync(takt, 'utf8')) } : null;
}

// Szenenlängen: Mit Stimme bestimmt sie den Takt.
// Ohne Stimme: Clips/Karten 2,5 s, der Rest teilt sich die Ziellänge.
function timing(v, voice) {
  if (voice) return voice.scenes.map((start, i) => ({ start, dur: (voice.scenes[i + 1] ?? voice.end) - start }));
  const fixed = v.scenes.map((s) => (s.src === 'broll' || s.src === 'card' ? 2.5 : 0));
  const rest = Math.max(v.length - fixed.reduce((a, b) => a + b, 0), 2 * v.scenes.length);
  const flex = v.scenes.filter((_, i) => !fixed[i]).length || 1;
  let t = 0;
  return v.scenes.map((_, i) => { const d = fixed[i] || rest / flex; const r = { start: t, dur: d }; t += d; return r; });
}

// Weicher Verlauf oben und unten: hält weiße Schrift auf Foto/Video lesbar, ganz ohne Kästen
function shade(tmp) {
  const f = path.join(tmp, 'shade.png');
  if (!fs.existsSync(f)) {
    const a = 'if(lt(Y,720),120*pow(1-Y/720,1.2),if(gt(Y,1050),95*pow(min((Y-1050)/430,1),1.2),0))';
    ff(['-f', 'lavfi', '-i', `color=0x141414:s=${W}x${H}`, '-vf', `format=rgba,geq=r=20:g=18:b=16:a='${a}'`, '-frames:v', '1', f]);
  }
  return f;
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

function renderScene(v, sc, i, tm, tmp, draft) {
  const out = path.join(tmp, `scene${i}.mp4`);
  const d = tm.dur.toFixed(3);
  const src = sourceOf(v, sc, i);
  const enc = ['-t', d, '-r', String(FPS), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-an', out];
  const fill = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`;
  const isImg = (f) => IMG.includes(path.extname(f).slice(1).toLowerCase());
  if (sc.src === 'card' && sc.images) {
    // Schlusskarte mit Bildern aus dem Werbe-Schrank (1 groß oder 2–3 nebeneinander) unter dem Text
    const n = sc.images.length, w = n === 1 ? 760 : Math.floor((940 - (n - 1) * 24) / n) & ~1, h = Math.round(w * (n === 1 ? 4 / 3 : sc.cutout ? 1.8 : 2.6)) & ~1;
    const mask = roundedMask(tmp, w, h, 40), x0 = Math.round((W - n * w - (n - 1) * 24) / 2);
    let g = '';
    sc.images.forEach((_, k) => {
      const plate = sc.cutout ? `color=0xEFEDE8:s=${w}x${h}:r=${FPS}[p${k}];[${k + 2}:v]format=rgba,scale=${w - 60}:${h - 80}:force_original_aspect_ratio=decrease[f${k}];[p${k}][f${k}]overlay=(W-w)/2:(H-h)/2:shortest=1` : `[${k + 2}:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
      g += `[1:v]format=gray[m${k}];${plate},format=rgba[i${k}];[i${k}][m${k}]alphamerge[c${k}];[${k ? `o${k - 1}` : '0:v'}][c${k}]overlay=${x0 + k * (w + 24)}:${CARD_IMG_TOP}[o${k}];`;
    });
    ff(['-f', 'lavfi', '-i', `color=${BG}:s=${W}x${H}:r=${FPS}`, '-loop', '1', '-i', mask, ...sc.images.flatMap((f) => ['-loop', '1', '-i', path.join(here, 'werbeschrank', `${f}.webp`)]), '-filter_complex', g.slice(0, -1), '-map', `[o${n - 1}]`, ...enc]);
  } else if (sc.src === 'card' || (!src && draft)) {
    ff(['-f', 'lavfi', '-i', `color=${BG}:s=${W}x${H}:r=${FPS}`, ...enc]);
  } else if (!src) {
    throw new Error(`${v.id}: Material fehlt für Szene ${i + 1} (${sc.src}${sc.rec ? ' ' + sc.rec : ''})`);
  } else if (sc.src === 'app') {
    // App-Bildschirm auf Creme, abgerundet, unter dem Textbereich; läuft unten aus dem Bild, damit Kleidung groß genug ist
    const pw = 760, ph = Math.round((pw * 19.5) / 9) & ~1, r = 56;
    const mask = roundedMask(tmp, pw, ph, r);
    const input = isImg(src) ? ['-loop', '1', '-i', src] : ['-stream_loop', '-1', '-i', src];
    // `speed`: Aufnahme schneller abspielen, damit der Ablauf in die Sprechzeit passt
    ff(['-f', 'lavfi', '-i', `color=${BG}:s=${W}x${H}:r=${FPS}`, ...input, '-i', mask, '-filter_complex',
      `[1:v]setpts=PTS/${sc.speed ?? 1},scale=${pw}:${ph}:force_original_aspect_ratio=increase,crop=${pw}:${ph},format=rgba[s];[2:v]format=gray[m];[s][m]alphamerge[a];[0:v][a]overlay=(W-w)/2:${PHONE_TOP}:shortest=1`, ...enc]);
  } else if (sc.src === 'tilly') {
    // Clip ist evtl. einen Hauch kürzer als die Szene: letztes Bild halten
    ff(['-i', src, '-i', shade(tmp), '-filter_complex', `[0:v]${fill},fps=${FPS},tpad=stop_mode=clone:stop_duration=2[a];[a][1:v]overlay`, ...enc]);
  } else if (isImg(src)) {
    // Standbild: langsamer Zoom (Ken Burns)
    const frames = Math.ceil(tm.dur * FPS);
    ff(['-loop', '1', '-i', src, '-i', shade(tmp), '-filter_complex', `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='1+0.0008*on':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${frames}:s=${W}x${H}:fps=${FPS}[a];[a][1:v]overlay`, ...enc]);
  } else {
    ff(['-stream_loop', '-1', '-i', src, '-i', shade(tmp), '-filter_complex', `[0:v]${fill}[a];[a][1:v]overlay`, ...enc]);
  }
  return out;
}

// Untertitel/Texte als ASS (libass): Hook groß oben, Szenentext als Kasten, Sprechtext unten, KI-Kennzeichnung oben links
const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = (s % 60).toFixed(2).padStart(5, '0'); return `${h}:${String(m).padStart(2, '0')}:${x}`; };
const esc = (t) => t.replace(/\\/g, '').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\n/g, '\\N');
// Mit Wortzeiten aus takt.json (`words`: Beginn je Wort): kurze Häppchen genau zum gesprochenen Wort
function timedSay(v, tm, words) {
  const out = [];
  let k = 0;
  v.scenes.forEach((sc, i) => {
    if (!sc.say) return;
    let cur = null;
    for (const w of sc.say.split(/\s+/)) {
      const at = words[k++];
      if (cur && (cur.text.length + w.length > 22 || /[,.]$/.test(cur.text))) { out.push({ ...cur, end: at }); cur = null; }
      cur = cur ? { ...cur, text: `${cur.text} ${w}` } : { text: w, start: at, scene: i };
    }
    if (cur) out.push({ ...cur, end: tm[i].start + tm[i].dur });
  });
  if (k !== words.length) throw new Error(`${v.id}: ${words.length} Wortzeiten für ${k} Wörter`);
  return out;
}
function wrapSay(text, max = 34) {
  // Untertitel in kurze Stücke (max. 2 Zeilen), damit sie mit dem Ton laufen
  const words = text.split(/\s+/), chunks = [];
  let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max * 2) { chunks.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}
function ass(v, tm, hook, aiLabel, words) {
  let s = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 0\n\n[V4+ Styles]\n`;
  s += 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n';
  // Farben im ASS-Format &HAABBGGRR
  // Keine Kästen: Überschrift DM Serif, Untertitel und Kennzeichnung Inter.
  // „Light“ = helle Schrift mit weichem Schatten auf Foto/Video, „Dark“ = dunkle Schrift auf Creme.
  const st = (name, font, size, color, bold, align, side, v) =>
    `Style: ${name},${font},${size},${color},${color},&HFF000000,&HFF000000,${bold},0,0,0,100,100,0,0,1,0,0,${align},${side},${side},${v},1\n`;
  s += st('HeadLight', 'DM Serif Display', 100, '&H00FFFFFF', 0, 8, 90, 200);
  s += st('HeadDark', 'DM Serif Display', 92, '&H00141414', 0, 8, 60, 190);
  s += st('SayLight', 'Inter', 66, '&H00FFFFFF', 1, 2, 90, SAFE.bottom + 40);
  s += st('SayDark', 'Inter SemiBold', 50, '&H00606468', 0, 8, 60, 330);
  s += st('Card', 'DM Serif Display', 104, '&H00141414', 0, 5, 90, 0);
  // KI-Hinweis: klein und halb durchsichtig oben links, aber durchgehend und lesbar (Regel: marketing/social/TILLY.md)
  s += st('LabelLight', 'Inter SemiBold', 26, '&H59FFFFFF', 0, 7, 60, 148);
  s += st('LabelDark', 'Inter SemiBold', 26, '&H40747A80', 0, 7, 60, 148);
  s += '\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';
  const ev = (a, b, name, t, mv = 0) => {
    // Über dem Handy ist Platz für eine Zeile (Szenentext) bzw. zwei kleinere (Hook)
    const px = name === 'HeadDark' ? (t.length > 34 ? 70 : Math.min(92, Math.floor((92 * 26) / t.length))) : 0;
    const fs_ = px ? `{\\fs${px}}` : ''; 
    // Weicher Schatten als eigene Lage darunter, die Schrift selbst bleibt gestochen scharf
    if (name.endsWith('Light')) s += `Dialogue: 0,${ts(a)},${ts(b)},${name},,0,0,0,,{\\1c&H101010&\\1a&H50&\\blur9}${esc(t)}\n`;
    s += `Dialogue: 1,${ts(a)},${ts(b)},${name},,0,0,${mv},,${fs_}${esc(t)}\n`;
  };
  // Creme-Hintergrund: App-Szenen, Karten und Platzhalter im Entwurf
  const tone = (i) => (v.scenes[i].src === 'app' || v.scenes[i].src === 'card' || !sourceOf(v, v.scenes[i], i) ? 'Dark' : 'Light');
  const hookEnd = Math.min(2.4, tm[0].dur + (tm[1]?.dur ?? 0));
  ev(0, hookEnd, `Head${tone(0)}`, hook);
  v.scenes.forEach((sc, i) => {
    const { start, dur } = tm[i];
    if (sc.src === 'card') ev(start, start + dur, sc.images ? 'HeadDark' : 'Card', sc.text ?? '');
    else if (sc.text) ev(Math.max(start, i === 0 ? hookEnd : start), start + dur, `Head${tone(i)}`, sc.text);
    if (sc.say && !words) {
      const parts = wrapSay(sc.say), per = dur / parts.reduce((n, p) => n + p.length, 0);
      let t = start;
      for (const p of parts) { ev(t, t + p.length * per, `Say${tone(i)}`, p, tone(i) === 'Dark' && t < hookEnd ? 374 : 0); t += p.length * per; }
    }
  });
  if (words) for (const c of timedSay(v, tm, words)) ev(c.start, c.end, `Say${tone(c.scene)}`, c.text, tone(c.scene) === 'Dark' && c.start < hookEnd ? 374 : 0);
  if (aiLabel) v.scenes.forEach((_, i) => ev(tm[i].start, tm[i].start + tm[i].dur, `Label${tone(i)}`, 'KI-generiert'));
  return s;
}

export function render(v, { hook = 'A', draft = false } = {}) {
  const voice = voiceOf(v);
  const miss = missing(v);
  if (miss.length && !draft) throw new Error(`${v.id}: Material fehlt: ${miss.join(', ')}`);
  const tm = timing(v, voice);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `social-${v.id}-`));
  try {
    const parts = v.scenes.map((sc, i) => renderScene(v, sc, i, tm[i], tmp, draft));
    fs.writeFileSync(path.join(tmp, 'list.txt'), parts.map((p) => `file '${p}'`).join('\n'));
    // Auch reine App-Videos: Stimme, Kleidung und Model im Werbe-Schrank sind erzeugt
    const aiLabel = !!voice || v.scenes.some((s) => s.src === 'tilly' || s.src === 'broll' || (s.src === 'still' && s.prompt));
    const hookText = v.hooks['ABC'.indexOf(hook)];
    fs.writeFileSync(path.join(tmp, 'text.ass'), ass(v, tm, hookText, aiLabel, voice?.words));
    fs.mkdirSync(OUT, { recursive: true });
    const name = `${v.id}-${hook}${draft && miss.length ? '-entwurf' : ''}`;
    const total = tm.at(-1).start + tm.at(-1).dur;
    // Ton: Stimme über alles, auf -14 LUFS (üblich für TikTok/Reels); sonst stumm (Sound wird in der App gewählt, keine Musik einbrennen)
    const audio = voice
      ? ['-i', voice.wav, '-filter_complex', '[1:a]loudnorm=I=-14:TP=-1.5:LRA=11,apad[a]', '-map', '0:v', '-map', '[a]']
      : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-map', '0:v', '-map', '1:a'];
    ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), ...audio,
      '-vf', `ass=${path.join(tmp, 'text.ass')}:fontsdir=${FONTS}`, '-t', total.toFixed(3),
      '-r', String(FPS), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-profile:v', 'high', '-movflags', '+faststart', '-use_editlist', '0',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', path.join(OUT, `${name}.mp4`)]);
    ff(['-ss', '0.6', '-i', path.join(OUT, `${name}.mp4`), '-frames:v', '1', '-q:v', '3', path.join(OUT, `${name}.jpg`)]);
    fs.writeFileSync(path.join(OUT, `${name}.txt`), `${v.caption}\n\n${v.tags.join(' ')}\n`);
    if (v.title.length > 100) throw new Error(`${v.id}: Titel ist für YouTube Shorts zu lang (höchstens 100 Zeichen)`);
    fs.writeFileSync(path.join(OUT, `${name}.titel.txt`), `${v.title}\n`);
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

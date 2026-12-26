// Freisteller-Worker: läuft in einer WebView (native) bzw. einem iframe (web).
// Lädt onnxruntime-web (WASM) + U²-Net-p, segmentiert das Kleidungsstück und
// liefert ein eng beschnittenes, transparentes PNG plus dominante Farben.
import * as ort from 'onnxruntime-web/wasm';
import { fitMask, outerwearHalo, refineLayer } from '../../src/domain/fitMask.ts';
import { personMatte, placeOnModel } from '../../src/domain/personMatte.ts';
import { composeCut } from '../../src/domain/studioCut.ts';

const SIZE = 320;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

const chunks = { wasm: [], model: [] };
const binaries = {};
let session = null;
let sessionPromise = null;
const seenJobs = new Set();

function post(msg) {
  const s = JSON.stringify(msg);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (window.parent && window.parent !== window) window.parent.postMessage(s, '*');
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function onAsset(msg) {
  if (binaries[msg.name]) return;
  const list = chunks[msg.name];
  if (list[msg.index]) return;
  list[msg.index] = b64ToBytes(msg.chunk);
  if (list.filter(Boolean).length === msg.total) {
    let len = 0;
    for (const c of list) len += c.length;
    const all = new Uint8Array(len);
    let o = 0;
    for (const c of list) { all.set(c, o); o += c.length; }
    binaries[msg.name] = all;
    chunks[msg.name] = [];
    if (binaries.wasm && binaries.model) post({ type: 'assets-ok' });
  }
}

async function getSession() {
  if (session) return session;
  if (!sessionPromise) {
    sessionPromise = (async () => {
      if (!binaries.wasm || !binaries.model) throw new Error('ML-Assets fehlen');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmBinary = binaries.wasm.buffer;
      // eslint-disable-next-line no-undef
      const glueUrl = URL.createObjectURL(new Blob([__ORT_GLUE__], { type: 'text/javascript' }));
      ort.env.wasm.wasmPaths = { mjs: glueUrl };
      session = await ort.InferenceSession.create(binaries.model, { executionProviders: ['wasm'] });
      return session;
    })();
    sessionPromise.catch(() => { sessionPromise = null; });
  }
  return sessionPromise;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild konnte nicht geladen werden'));
    img.src = src;
  });
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Behält die größte zusammenhängende Fläche und alle, die mind. 12 % davon groß
// sind (z. B. ein Paar Schuhe). Entfernt Kleinkram wie Haken oder Etiketten.
function keepMainComponents(mask, w, h) {
  const labels = new Int32Array(w * h);
  const areas = [0];
  const stack = [];
  let next = 1;
  for (let i = 0; i < w * h; i++) {
    if (mask[i] < 0.5 || labels[i]) continue;
    let area = 0;
    stack.push(i); labels[i] = next;
    while (stack.length) {
      const p = stack.pop(); area++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && !labels[p - 1] && mask[p - 1] >= 0.5) { labels[p - 1] = next; stack.push(p - 1); }
      if (x < w - 1 && !labels[p + 1] && mask[p + 1] >= 0.5) { labels[p + 1] = next; stack.push(p + 1); }
      if (y > 0 && !labels[p - w] && mask[p - w] >= 0.5) { labels[p - w] = next; stack.push(p - w); }
      if (y < h - 1 && !labels[p + w] && mask[p + w] >= 0.5) { labels[p + w] = next; stack.push(p + w); }
    }
    areas.push(area); next++;
  }
  let max = 0;
  for (let i = 1; i < areas.length; i++) if (areas[i] > max) max = areas[i];
  if (!max) return 0;
  // Dilatierte Keep-Maske, damit weiche Kanten erhalten bleiben.
  const keep = new Uint8Array(w * h);
  const R = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = labels[y * w + x];
    if (l && areas[l] >= max * 0.12) {
      const y0 = Math.max(0, y - R), y1 = Math.min(h - 1, y + R);
      const x0 = Math.max(0, x - R), x1 = Math.min(w - 1, x + R);
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) keep[yy * w + xx] = 1;
    }
  }
  let kept = 0;
  for (let i = 0; i < w * h; i++) { if (!keep[i]) mask[i] = 0; else if (mask[i] >= 0.5) kept++; }
  return kept / (w * h);
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Dominante Farben über 4-Bit-Quantisierung der deckenden Pixel.
function dominantColors(data, w, h) {
  const bins = new Map();
  let total = 0;
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 40000)));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const i = (y * w + x) * 4;
    if (data[i + 3] < 220) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    let b = bins.get(key);
    if (!b) { b = [0, 0, 0, 0]; bins.set(key, b); }
    b[0] += data[i]; b[1] += data[i + 1]; b[2] += data[i + 2]; b[3]++;
    total++;
  }
  if (!total) return [];
  const sorted = [...bins.values()].map((b) => ({ r: b[0] / b[3], g: b[1] / b[3], b: b[2] / b[3], n: b[3] })).sort((a, b) => b.n - a.n);
  const merged = [];
  for (const c of sorted) {
    const m = merged.find((q) => Math.abs(q.r - c.r) + Math.abs(q.g - c.g) + Math.abs(q.b - c.b) < 72);
    if (m) {
      const n = m.n + c.n;
      m.r = (m.r * m.n + c.r * c.n) / n; m.g = (m.g * m.n + c.g * c.n) / n; m.b = (m.b * m.n + c.b * c.n) / n; m.n = n;
    } else merged.push({ ...c });
  }
  merged.sort((a, b) => b.n - a.n);
  return merged.slice(0, 4).filter((c) => c.n / total >= 0.06)
    .map((c) => ({ hex: rgbToHex(c.r, c.g, c.b), share: Math.round((c.n / total) * 100) / 100 }));
}

function withTimeout(p, ms, what) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ' (Zeitüberschreitung)')), ms))]);
}

// U²-Net-p auf ein Bild (Canvas): Vordergrund-Maske 0–1 in SIZE×SIZE.
async function segment(sess, src) {
  // Modell-Eingabe 320x320, normalisiert, NCHW.
  const small = canvas(SIZE, SIZE);
  const smctx = small.getContext('2d', { willReadFrequently: true });
  smctx.drawImage(src, 0, 0, SIZE, SIZE);
  const px = smctx.getImageData(0, 0, SIZE, SIZE).data;
  const input = new Float32Array(3 * SIZE * SIZE);
  const plane = SIZE * SIZE;
  for (let i = 0; i < plane; i++) {
    input[i] = (px[i * 4] / 255 - MEAN[0]) / STD[0];
    input[plane + i] = (px[i * 4 + 1] / 255 - MEAN[1]) / STD[1];
    input[2 * plane + i] = (px[i * 4 + 2] / 255 - MEAN[2]) / STD[2];
  }
  const feeds = {};
  feeds[sess.inputNames[0]] = new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]);
  const out = await sess.run(feeds);
  const raw = out[sess.outputNames[0]].data;
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < plane; i++) { if (raw[i] < mn) mn = raw[i]; if (raw[i] > mx) mx = raw[i]; }
  const mask = new Float32Array(plane);
  const range = mx - mn || 1;
  for (let i = 0; i < plane; i++) mask[i] = (raw[i] - mn) / range;
  return mask;
}

async function processImage(msg) {
  const sess = await withTimeout(getSession(), 60000, 'Modell konnte nicht geladen werden');
  const img = await loadImage(msg.image);
  const maxSide = msg.maxSide || 1100;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const fullW = Math.max(1, Math.round(img.naturalWidth * scale));
  const fullH = Math.max(1, Math.round(img.naturalHeight * scale));

  // Optionaler Zuschnitt auf die von der KI erkannte Region (mit Rand).
  let cx = 0, cy = 0, cw = fullW, ch = fullH;
  if (msg.bbox && msg.bbox.length === 4) {
    const [x0, y0, x1, y1] = msg.bbox;
    const mx = (x1 - x0) * 0.1, my = (y1 - y0) * 0.1;
    const ax = Math.max(0, x0 - mx), ay = Math.max(0, y0 - my);
    const bx = Math.min(1, x1 + mx), by = Math.min(1, y1 + my);
    if (bx - ax > 0.2 && by - ay > 0.2) {
      cx = Math.round(ax * fullW); cy = Math.round(ay * fullH);
      cw = Math.round((bx - ax) * fullW); ch = Math.round((by - ay) * fullH);
    }
  }
  const src = canvas(cw, ch);
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(img, cx / scale, cy / scale, cw / scale, ch / scale, 0, 0, cw, ch);

  const plane = SIZE * SIZE;
  const mask = await segment(sess, src);
  const coverage = keepMainComponents(mask, SIZE, SIZE);
  if (coverage < 0.01) throw new Error('Kein Kleidungsstück erkannt');

  // Maske hochskalieren (bilinear über Canvas) und Kontrast der Kante anheben.
  const mcan = canvas(SIZE, SIZE);
  const mctx = mcan.getContext('2d');
  const mimg = mctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < plane; i++) {
    const v = Math.round(mask[i] * 255);
    mimg.data[i * 4] = v; mimg.data[i * 4 + 1] = v; mimg.data[i * 4 + 2] = v; mimg.data[i * 4 + 3] = 255;
  }
  mctx.putImageData(mimg, 0, 0);
  const big = canvas(cw, ch);
  const bctx = big.getContext('2d', { willReadFrequently: true });
  bctx.imageSmoothingEnabled = true; bctx.imageSmoothingQuality = 'high';
  bctx.drawImage(mcan, 0, 0, cw, ch);
  const mdata = bctx.getImageData(0, 0, cw, ch).data;
  const sdata = sctx.getImageData(0, 0, cw, ch);
  const d = sdata.data;
  let minX = cw, minY = ch, maxX = -1, maxY = -1;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = (y * cw + x) * 4;
    let a = (mdata[i] / 255 - 0.3) / 0.45; // Levels: 0.30..0.75 → 0..1
    a = a < 0 ? 0 : a > 1 ? 1 : a;
    d[i + 3] = Math.round(a * 255);
    if (a > 0.5) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < 0) throw new Error('Kein Kleidungsstück erkannt');
  sctx.putImageData(sdata, 0, 0);
  const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.02) + 2;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(cw - 1, maxX + pad); maxY = Math.min(ch - 1, maxY + pad);
  const tw = maxX - minX + 1, th = maxY - minY + 1;
  const outc = canvas(tw, th);
  const octx = outc.getContext('2d', { willReadFrequently: true });
  octx.drawImage(src, minX, minY, tw, th, 0, 0, tw, th);
  const colors = dominantColors(octx.getImageData(0, 0, tw, th).data, tw, th);
  post({ type: 'result', id: msg.id, png: outc.toDataURL('image/png'), width: tw, height: th, colors, coverage });
}

// Angepasstes Teil freistellen: Form aus dem Maskenbild (alles außer dem Teil grün), Farben aus dem
// „angezogenen“ Bild. Braucht kein ML-Modell, nur Canvas. Liefert ein eng beschnittenes PNG und die Lage im Basisbild.
async function fitImage(msg) {
  const [baseImg, dressedImg, matteImg] = await withTimeout(
    Promise.all([loadImage(msg.base), loadImage(msg.dressed), msg.matte ? loadImage(msg.matte) : Promise.resolve(null)]),
    20000,
    'Bilder laden',
  );
  const w = baseImg.naturalWidth;
  const h = baseImg.naturalHeight;
  const bc = canvas(w, h);
  const bctx = bc.getContext('2d', { willReadFrequently: true });
  bctx.drawImage(baseImg, 0, 0, w, h);
  const dc = canvas(w, h);
  const dctx = dc.getContext('2d', { willReadFrequently: true });
  // Das angezogene Bild hat dieselbe Bildaufteilung; bei abweichender Auflösung wird es eingepasst.
  dctx.drawImage(dressedImg, 0, 0, w, h);
  const base = bctx.getImageData(0, 0, w, h).data;
  const dressed = dctx.getImageData(0, 0, w, h);
  let matte;
  if (matteImg) {
    const mc = canvas(w, h);
    const mctx = mc.getContext('2d', { willReadFrequently: true });
    mctx.drawImage(matteImg, 0, 0, w, h);
    matte = mctx.getImageData(0, 0, w, h).data;
  }
  const result = fitMask(base, dressed.data, w, h, msg.category, matte);
  if (!result.box) throw new Error('Das Teil wurde im Bild nicht gefunden');
  // Weiche Kante ohne Farbsaum und Schatten aus dem KI-Bild (siehe refineLayer).
  const refined = refineLayer(base, dressed.data, result.alpha, w, h, msg.category, result.added);
  // Jacken/Sakkos: Saum aus dem KI-Bild neben dem Umriss (verdeckt breitere Oberteile und Schultern).
  let halo;
  if (msg.category === 'outerwear') {
    const hl = outerwearHalo(dressed.data, refined.rgba, w, h);
    if (hl) {
      const [hx0, hy0, hx1, hy1] = hl.box;
      const hc = canvas(w, h);
      hc.getContext('2d').putImageData(new ImageData(hl.rgba, w, h), 0, 0);
      const ho = canvas(hx1 - hx0, hy1 - hy0);
      ho.getContext('2d').drawImage(hc, hx0, hy0, hx1 - hx0, hy1 - hy0, 0, 0, hx1 - hx0, hy1 - hy0);
      halo = { png: ho.toDataURL('image/png'), box: [hx0 / w, hy0 / h, hx1 / w, hy1 / h] };
    }
  }
  const [x0, y0, x1, y1] = refined.box || result.box;
  const layer = new ImageData(refined.rgba, w, h);
  dctx.putImageData(layer, 0, 0);
  const out = canvas(x1 - x0, y1 - y0);
  out.getContext('2d').drawImage(dc, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  post({
    type: 'fit-result',
    id: msg.id,
    png: out.toDataURL('image/png'),
    box: [x0 / w, y0 / h, x1 / w, y1 / h],
    waist: refined.waist != null ? refined.waist / h : undefined,
    waistSpan: refined.waistSpan ? [refined.waistSpan[0] / w, refined.waistSpan[1] / w] : undefined,
    halo,
    coverage: result.coverage,
    reliable: result.reliable,
  });
}

function pixels(img, w, h, rect) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (rect) ctx.drawImage(img, rect[0], rect[1], rect[2], rect[3]);
  else ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

function toPng(rgba, w, h) {
  const c = canvas(w, h);
  c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  return c.toDataURL('image/png');
}

// Person vom Studiohintergrund lösen (persönliches Modell, Anprobe-Foto).
// Mit `frame` (Seitenverhältnis und Körperrahmen des Modells) ist es ein Anprobe-Foto: Das Freistell-Modell liefert die grobe
// Form, `personMatte` die Kante, und die Person landet unverzerrt an derselben Stelle wie das Modell.
async function cutPerson(msg) {
  const img = await withTimeout(loadImage(msg.image), 20000, 'Bilder laden');
  const s = Math.min(1, (msg.maxHeight || 1376) / img.naturalHeight);
  const w = Math.round(img.naturalWidth * s);
  const h = Math.round(img.naturalHeight * s);
  const { frame } = msg;
  const r = personMatte(pixels(img, w, h), w, h, { guide: frame ? await personGuide(img, w, h) : undefined });
  const [x0, y0, x1, y1] = r.box;
  if (!frame || !r.reliable) {
    post({ type: 'image-result', id: msg.id, png: toPng(r.rgba, w, h), box: [x0 / w, y0 / h, x1 / w, y1 / h], reliable: r.reliable });
    return;
  }
  const { width, scale, dx, dy } = placeOnModel(r.box, frame.box, w, h, frame.aspect);
  const c = canvas(width, h);
  const cut = canvas(w, h);
  cut.getContext('2d').putImageData(new ImageData(r.rgba, w, h), 0, 0);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cut, dx, dy, w * scale, h * scale);
  post({ type: 'image-result', id: msg.id, png: c.toDataURL('image/png'), box: [(x0 * scale + dx) / width, (y0 * scale + dy) / h, (x1 * scale + dx) / width, (y1 * scale + dy) / h], reliable: true });
}

// Grobe Personenmaske in Bildgröße. Nur der mittlere Streifen geht ins Modell: Dort steht die Person, und die Kante wird genauer.
async function personGuide(img, w, h) {
  const sess = await withTimeout(getSession(), 30000, 'Modell konnte nicht geladen werden');
  const cw = Math.min(w, Math.round(h * 0.56));
  const x = Math.round((w - cw) / 2);
  const strip = canvas(cw, h);
  strip.getContext('2d').drawImage(img, -x, 0, w, h);
  const mask = await segment(sess, strip);
  const small = canvas(SIZE, SIZE);
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let i = 0; i < mask.length; i++) {
    rgba[i * 4] = Math.round(mask[i] * 255);
    rgba[i * 4 + 3] = 255;
  }
  small.getContext('2d').putImageData(new ImageData(rgba, SIZE, SIZE), 0, 0);
  const big = canvas(w, h);
  const ctx = big.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, x, 0, cw, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4];
  return out;
}

// Basisbild und freigestelltes Modell bleiben bis zum nächsten Modell im Speicher.
let stageBase = null;

// Angepasste Ebenen ohne Studiohintergrund auf das freigestellte Modell legen (siehe studioCut.ts).
async function composeOutfit(msg) {
  if (msg.base && msg.model) {
    const [base, model] = await withTimeout(Promise.all([loadImage(msg.base), loadImage(msg.model)]), 20000, 'Bilder laden');
    const w = base.naturalWidth;
    const h = base.naturalHeight;
    stageBase = { key: msg.key, w, h, base: pixels(base, w, h), model: pixels(model, w, h) };
  }
  if (!stageBase || stageBase.key !== msg.key) throw new Error('Basisbild fehlt');
  const { w, h, base, model } = stageBase;
  // Ganze Pixel: Die Markierung der Abdeckungen steckt in der Deckkraft und darf nicht verwischen.
  const rect = (b) => [Math.round(b[0] * w), Math.round(b[1] * h), Math.round((b[2] - b[0]) * w), Math.round((b[3] - b[1]) * h)];
  const layers = await withTimeout(
    Promise.all(
      msg.layers.map(async (l) => {
        const [img, halo] = await Promise.all([loadImage(l.png), l.halo ? loadImage(l.halo.png) : null]);
        return {
          rgba: pixels(img, w, h, rect(l.box)),
          halo: halo ? pixels(halo, w, h, rect(l.halo.box)) : undefined,
          clip: l.clip ? { line: l.clip.line * h, span: [l.clip.span[0] * w, l.clip.span[1] * w] } : undefined,
        };
      }),
    ),
    20000,
    'Ebenen laden',
  );
  post({ type: 'image-result', id: msg.id, png: toPng(composeCut(model, base, layers, w, h), w, h), reliable: true });
}

function onMessage(ev) {
  let msg = ev.data;
  if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch { return; } }
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'asset') onAsset(msg);
  else if (msg.type === 'ping') post({ type: 'ready', hasAssets: !!(binaries.wasm && binaries.model) });
  else if (msg.type === 'process') {
    // Android-WebView kann Nachrichten doppelt zustellen (window + document).
    if (seenJobs.has(msg.id)) return;
    seenJobs.add(msg.id);
    processImage(msg).catch((e) => post({ type: 'error', id: msg.id, message: String((e && e.message) || e) }));
  } else if (msg.type === 'fit') {
    if (seenJobs.has(msg.id)) return;
    seenJobs.add(msg.id);
    fitImage(msg).catch((e) => post({ type: 'error', id: msg.id, message: String((e && e.message) || e) }));
  } else if (msg.type === 'cut' || msg.type === 'compose') {
    if (seenJobs.has(msg.id)) return;
    seenJobs.add(msg.id);
    (msg.type === 'cut' ? cutPerson : composeOutfit)(msg).catch((e) => post({ type: 'error', id: msg.id, message: String((e && e.message) || e) }));
  }
}
window.addEventListener('error', (e) => post({ type: 'log', message: 'error: ' + (e && e.message) }));
window.addEventListener('unhandledrejection', (e) => post({ type: 'log', message: 'rejection: ' + (e && e.reason && e.reason.message) }));
window.addEventListener('message', onMessage);
document.addEventListener('message', onMessage); // Android-WebView
post({ type: 'ready', hasAssets: false });

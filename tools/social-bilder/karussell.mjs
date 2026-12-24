// Rendert die Karussells aus karussells.mjs als JPEG (1080 × 1350).
// Aufruf: node tools/social-bilder/karussell.mjs [name …]   Ergebnis: store/social/karussells/<name>/<n>.jpg
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { karussells } from './karussells.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const hier = dirname(fileURLToPath(import.meta.url));
const ziel = join(hier, '../../store/social/karussells');
const daten = (pfad, typ) => `data:${typ};base64,${readFileSync(pfad).toString('base64')}`;
const bild = (name) => daten(join(ziel, 'quellen', `${name}.webp`), 'image/webp');
const schrift = (familie, datei, gewicht) =>
  `@font-face{font-family:${familie};font-weight:${gewicht};src:url(${daten(join(hier, 'fonts', datei), 'font/otf')})}`;

const css = `${schrift('DMSerif', 'DMSerifDisplay-Regular.ttf', 400)}${schrift('Inter', 'Inter-SemiBold.otf', 600)}${schrift('Inter', 'Inter-Bold.otf', 700)}
*{box-sizing:border-box;margin:0}body{width:1080px;height:1350px;background:#F5F4F1;color:#141414;font:600 38px/1.4 Inter;position:relative;overflow:hidden}
.marke{font-size:30px;font-weight:700;color:#8A6A3B}h1{font:400 88px/1.06 DMSerif;margin:14px 0 20px;text-wrap:balance}.text{text-wrap:balance}
.kopf{position:absolute;left:80px;right:80px;top:80px}.fuss{position:absolute;left:80px;right:80px;bottom:52px;display:flex;justify-content:space-between;font-size:26px;color:#6B6862}
.ki{position:absolute;left:80px;top:40px;font-size:26px;line-height:1;color:rgba(128,122,116,.75)}.ki.dunkel{color:rgba(50,45,40,.65)}.ki.hell{color:rgba(255,255,255,.65);text-shadow:0 1px 8px rgba(0,0,0,.45)}
.foto{position:absolute;inset:0;overflow:hidden}.foto img{width:100%;height:100%;object-fit:cover}
.foto+.unten{position:absolute;left:0;right:0;bottom:0;padding:260px 80px 130px;color:#fff;background:linear-gradient(transparent,rgba(15,12,8,.62) 38%,rgba(15,12,8,.86))}
.unten .marke{color:#F0D9AE}.hell{color:#EDE8DF}
.look{position:absolute;right:80px;width:500px;top:80px;bottom:130px;border-radius:36px;overflow:hidden}.look img{width:100%;height:100%;object-fit:cover}.schmal{right:620px}.schmal h1{font-size:76px}
.teile{position:absolute;left:80px;right:80px;top:470px;bottom:130px;display:flex;gap:44px;align-items:center;justify-content:center}.teile img{flex:0 1 auto;min-width:0;max-height:100%;max-width:100%;object-fit:contain}
ol{list-style:none;padding:0;margin:56px 0;counter-reset:n}li{counter-increment:n;display:flex;gap:32px;align-items:baseline;padding:30px 0;border-top:2px solid #DDD9D1;font-size:42px}li:before{content:counter(n);font:400 52px/1 DMSerif;color:#8A6A3B;width:40px}`;

function folie(f, n, von) {
  const text = `<p class="marke">${f.marke}</p><h1>${f.titel}</h1>`;
  const unter = `<p class="text">${f.text}</p>`;
  const ki = f.art === 'liste' ? '' : `<div class="ki ${f.art !== 'foto' ? '' : f.hellerGrund ? 'dunkel' : 'hell'}">KI-generiert</div>`;
  const fuss = `<div class="fuss ${f.art === 'foto' ? 'hell' : ''}"><span>Tuckly</span><span>${n}/${von}</span></div>${ki}`;
  if (f.art === 'foto') {
    const stil = `object-position:${f.lage};transform:scale(${f.zoom ?? 1});transform-origin:${f.lage}`;
    return `<div class="foto"><img src="${bild(f.bild)}" style="${stil}"></div><div class="unten">${text}${unter}</div>${fuss}`;
  }
  if (f.art === 'look') return `<div class="kopf schmal">${text}${unter}</div><div class="look"><img src="${bild(f.bild)}"></div>${fuss}`;
  if (f.art === 'teile') {
    const breite = Math.floor((920 - 44 * (f.teile.length - 1)) / f.teile.length);
    return `<div class="kopf">${text}${unter}</div><div class="teile">${f.teile.map((t) => `<img src="${bild(t)}" style="max-width:${breite}px;height:${f.teile.length === 1 ? '100%' : 'auto'}">`).join('')}</div>${fuss}`;
  }
  return `<div class="kopf">${text}<ol>${f.punkte.map((p) => `<li>${p}</li>`).join('')}</ol>${unter}</div>${fuss}`;
}

const namen = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(karussells);
const browser = await chromium.launch();
const seite = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
for (const name of namen) {
  const folien = karussells[name];
  mkdirSync(join(ziel, name), { recursive: true });
  for (const [i, f] of folien.entries()) {
    await seite.setContent(`<style>${css}</style>${folie(f, i + 1, folien.length)}`);
    await seite.evaluate(() => document.fonts.ready);
    await seite.screenshot({ path: join(ziel, name, `${i + 1}.jpg`), type: 'jpeg', quality: 92 });
  }
}
await browser.close();

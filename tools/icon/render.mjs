// Erzeugt alle App-, Store- und Website-Icons aus einer Quelle (Bügel „5 Symmetrisch“).
// Aufruf: node tools/icon/render.mjs   (braucht Playwright/Chromium und ImageMagick für favicon.ico)
// Der Bügel sitzt geometrisch mittig: Mitte seines Umrisses (inkl. Linienstärke) = Mitte der Fläche.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const INK = '#141414';
const STROKE = 33; // vorher 30
// Bügel-Umriss im Zeichenraum: y 233,5–702,5 (mit Linie), x symmetrisch um 512 → Mitte (512, 468)
const PATHS = '<path d="M 512 432 V 350 A 50 50 0 1 0 462.0 300.0"/><path d="M 512 430 L 776 664 Q 800 686 770 686 L 254 686 Q 224 686 248 664 Z"/>';

/** SVG 1024×1024; scale = Größe des Bügels, bg = Hintergrund (null = transparent), rx = Eckenradius */
export function iconSvg({ scale = 1.1, bg = null, rx = 0, ink = INK, attrs = '' } = {}) {
  const rect = bg ? `<rect width="1024" height="1024"${rx ? ` rx="${rx}"` : ''} fill="${bg}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"${attrs}>${rect}<g transform="translate(512 512) scale(${scale}) translate(-512 -468)" fill="none" stroke="${ink}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${PATHS}</g></svg>`;
}

const P = (p) => join(root, p);
const RASTER = [
  // App (Expo): iOS-Icon vollflächig (iOS rundet selbst), Android adaptiv (Vordergrund im sicheren Bereich)
  { out: 'assets/images/icon.png', size: 1024, scale: 1.1, bg: '#F5F4F1' },
  { out: 'assets/images/android-icon-foreground.png', size: 1024, scale: 0.8, bg: null },
  { out: 'assets/images/android-icon-monochrome.png', size: 1024, scale: 0.8, bg: null, ink: '#000000' },
  { out: 'assets/images/splash-icon.png', size: 512, scale: 1.55, bg: null },
  { out: 'assets/images/favicon.png', size: 96, scale: 1.1, bg: '#F5F4F1' },
  // Store
  { out: 'fastlane/metadata/android/de-DE/images/icon.png', size: 512, scale: 1.1, bg: '#F5F4F1' },
  // Website
  { out: 'site/src/img/apple-touch-icon.png', size: 180, scale: 1.1, bg: '#F8F6F2' },
  { out: 'site/src/img/icon-192.png', size: 192, scale: 1.1, bg: '#F5F4F1' },
  { out: 'site/src/img/icon-96.png', size: 96, scale: 1.1, bg: '#F5F4F1' },
];

const browser = await chromium.launch();
const page = await browser.newPage();
async function render(svg, size, file) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
for (const r of RASTER) await render(iconSvg(r), r.size, P(r.out));

// favicon.ico (16/32/48) für die Website
const tmp = mkdtempSync(join(tmpdir(), 'icon-'));
const icoParts = [];
for (const s of [16, 32, 48]) {
  const f = join(tmp, `f${s}.png`);
  await render(iconSvg({ scale: 1.1, bg: '#F6F4EF', rx: 230 }), s, f);
  icoParts.push(f);
}
execFileSync('convert', [...icoParts, P('site/src/favicon.ico')]);
await browser.close();

// SVG-Quellen der Website
writeFileSync(P('site/src/logo.svg'), iconSvg({ bg: '#FFFFFF', rx: 230, attrs: ' role="img" aria-hidden="true"' }));
writeFileSync(P('site/src/favicon.svg'), iconSvg({ bg: '#F6F4EF', rx: 230, attrs: ' role="img" aria-hidden="true"' }));
console.log('Icons geschrieben.');

// Erzeugt fehlende Blogbilder aus site/src/img/blog/<slug>/bilder.json (Liste der Bildaufträge eines Artikels).
// Aufruf: GEMINI_API_KEY=… node tools/blog/bilder-nachholen.mjs <slug> [<slug> …]
// bilder.json: [{ "datei": "titel.webp", "format": "quer", "motiv": "englische Bildbeschreibung" }, …]
// "datei" relativ zum Bildordner des Artikels; Pfade mit "marketing/" sind relativ zum Repo (z. B. Pin-Bilder).
// Vorhandene Dateien bleiben unangetastet. Läuft in der Cloud-Wochenaufgabe und im Workflow blog-publish.yml.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
let fehlt = 0;
for (const slug of process.argv.slice(2)) {
  const ordner = join(root, 'site', 'src', 'img', 'blog', slug);
  const liste = join(ordner, 'bilder.json');
  if (!existsSync(liste)) { console.log(`${slug}: keine bilder.json`); continue; }
  for (const b of JSON.parse(readFileSync(liste, 'utf8'))) {
    const ziel = b.datei.startsWith('marketing/') ? join(root, b.datei) : join(ordner, b.datei);
    if (existsSync(ziel)) continue;
    try {
      execFileSync(process.execPath, [join(here, 'bild.mjs'), '--out', ziel, '--format', b.format ?? 'hoch', b.motiv], { stdio: 'inherit' });
    } catch {
      console.error(`${slug}/${b.datei}: nicht erzeugt`);
      fehlt++;
    }
  }
}
process.exit(fehlt ? 1 : 0);

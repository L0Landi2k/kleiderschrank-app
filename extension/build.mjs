// Baut die Chrome-Erweiterung nach extension/dist (zum Laden als „entpackte Erweiterung“)
// und packt sie als extension/kleiderschrank-anprobe.zip. Ausführen: npm run build:extension
// Server-Adresse: Umgebungsvariable KS_API_URL (sonst in der Erweiterung eintragen).
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
await build({
  entryPoints: { background: resolve(here, 'src/background.ts'), popup: resolve(here, 'src/popup.ts') },
  outdir: dist,
  bundle: true,
  format: 'esm',
  target: 'chrome116',
  // Funktionsnamen behalten: extractProductPage wird als Text in die Seite übertragen.
  minify: false,
  define: { __KS_API_URL__: JSON.stringify((process.env.KS_API_URL ?? '').replace(/\/+$/, '')) },
  logLevel: 'warning',
});
cpSync(resolve(here, 'static'), dist, { recursive: true });
const zip = resolve(here, 'kleiderschrank-anprobe.zip');
rmSync(zip, { force: true });
try {
  execFileSync('zip', ['-qr', zip, '.'], { cwd: dist });
  console.log('Erweiterung gebaut:', dist, '+', zip);
} catch {
  console.log('Erweiterung gebaut:', dist, '(zip nicht verfügbar)');
}

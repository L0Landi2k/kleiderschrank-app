// Baut den Freisteller-Worker zu einer einzelnen HTML-Zeichenkette
// (src/services/background/workerHtml.generated.ts). Ausführen: npm run build:bgworker
import { build } from 'esbuild';
import { writeFileSync, copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const res = await build({
  entryPoints: [resolve(root, 'tools/bgworker/worker.js')],
  bundle: true, format: 'iife', minify: true, write: false, target: 'es2019',
  define: {
    'import.meta.url': '"https://localhost/"',
    // Emscripten-Glue von onnxruntime wird inline mitgeliefert und zur Laufzeit als Blob-Modul geladen.
    __ORT_GLUE__: JSON.stringify(readFileSync(resolve(root, 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs'), 'utf8')
      .replaceAll('import.meta.url', '"https://localhost/ort-wasm-simd-threaded.mjs"')),
  },
  logLevel: 'warning',
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script>${js}</script></body></html>`;
mkdirSync(resolve(root, 'src/services/background'), { recursive: true });
writeFileSync(
  resolve(root, 'src/services/background/workerHtml.generated.ts'),
  `// GENERIERT von tools/bgworker/build.mjs – nicht von Hand ändern.\n/* eslint-disable */\nexport const WORKER_HTML: string = ${JSON.stringify(html)};\n`,
);
mkdirSync(resolve(root, 'assets/ml'), { recursive: true });
copyFileSync(resolve(root, 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'), resolve(root, 'assets/ml/ort.wasm'));
console.log('worker html:', (html.length / 1024).toFixed(0), 'KB');

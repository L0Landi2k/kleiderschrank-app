// Erzeugt ein Blogbild mit Gemini und legt es als WebP in passender Größe ab.
// Aufruf: GEMINI_API_KEY=… node tools/blog/bild.mjs --out site/src/img/blog/<slug>/titel.webp --format quer "Bildbeschreibung"
// Formate: quer (1600×900, Titelbild), hoch (1200×1500, im Text), quadrat (1200×1200), pin (1000×1500, Pinterest).
// Ohne --model: gemini-3-pro-image (beste Qualität, ca. 0,13 € je Bild), Ersatz gemini-3.1-flash-image.
// Der Stil-Vorspann (STIL) sorgt dafür, dass alle Bilder des Blogs zusammenpassen.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import sharp from 'sharp';

const FORMATE = {
  quer: { w: 1600, h: 900, ratio: '16:9' },
  hoch: { w: 1200, h: 1500, ratio: '4:5' },
  quadrat: { w: 1200, h: 1200, ratio: '1:1' },
  pin: { w: 1000, h: 1500, ratio: '2:3' },
};
const STIL = 'Editorial fashion photography for a calm, premium German style magazine. Natural soft daylight, warm off-white and sand tones (#F5F4F1, camel accents), '
  + 'realistic fabrics and textures, shallow depth of field, uncluttered composition. Absolutely no text, letters, logos, brand names, watermarks or price tags in the image. '
  + 'If people appear: adults, natural and diverse, relaxed poses, no celebrities, faces not the focus.';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const out = opt('out');
const format = FORMATE[opt('format', 'quer')];
const models = (opt('model') ?? 'gemini-3-pro-image,gemini-3.1-flash-image').split(',');
const prompt = args.join(' ').trim();
const key = process.env.GEMINI_API_KEY;
if (!out || !format || !prompt || !key) {
  console.error('Aufruf: GEMINI_API_KEY=… node tools/blog/bild.mjs --out <datei.webp> --format quer|hoch|quadrat|pin "Beschreibung"');
  process.exit(1);
}

let lastErr = '';
for (const model of models) {
  for (let versuch = 1; versuch <= 2; versuch++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `${STIL}\n\nMotiv: ${prompt}` }] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: format.ratio, imageSize: '2K' } },
      }),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
    if (!res.ok) { lastErr = `${model}: ${res.status} ${(await res.text()).slice(0, 300)}`; continue; }
    const data = await res.json();
    const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (!part) { lastErr = `${model}: kein Bild (${data.candidates?.[0]?.finishReason ?? 'ohne Grund'})`; continue; }
    const buf = await sharp(Buffer.from(part.inlineData.data, 'base64'))
      .resize(format.w, format.h, { fit: 'cover', position: 'attention' })
      .webp({ quality: 78, effort: 5 })
      .toBuffer();
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, buf);
    console.log(`${out}: ${format.w}×${format.h}, ${Math.round(buf.length / 1024)} KB (${model})`);
    process.exit(0);
  }
}
console.error(`Kein Bild erzeugt. Letzter Fehler: ${lastErr}`);
process.exit(1);

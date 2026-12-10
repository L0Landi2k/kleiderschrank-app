// Ersatz für Haiku beim Auslesen von Bestellmails (Tests und lokale Sichtprüfung).
// Liest den aufbereiteten Text so, wie ein Modell es täte: [img N] Name, darunter Marke, Farbe, Größe, Preis.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Fester Port des Bild-Servers: Die Fixtures enthalten http://127.0.0.1:18431/img/… */
export const IMAGE_PORT = 18431;
const DEMO = join(dirname(fileURLToPath(import.meta.url)), '../../../assets/demo');

export const isMailExtraction = (body) => typeof body.system === 'string' && body.system.includes('weitergeleitete E-Mails');

export function mailAnswer(body) {
  const text = body.messages?.[0]?.content ?? '';
  if (/newsletter/i.test(text)) return { is_order: false, items: [] };
  const shop = (text.match(/Zalando|ZARA|COS|Mango/i) ?? [])[0];
  const lines = text.split('\n');
  const items = [];
  lines.forEach((line, i) => {
    const m = line.match(/\[img (\d+)\] ([^|]+?)(?: \| (.+))?$/);
    if (!m || /^Empfehlung/.test(m[2])) return;
    const link = line.match(/\[link (\d+)\]/);
    const item = { name: m[2].trim(), image: Number(m[1]), quantity: 1 };
    const next = lines[i + 1] ?? '';
    if (m[3]) item.brand = m[3].trim();
    else if (next && next !== item.name && !/[:€\[]/.test(next)) item.brand = next.trim();
    if (link) item.link = Number(link[1]);
    for (const l of lines.slice(i + 1, i + 8)) {
      if (/\[img \d+\]/.test(l)) break;
      const color = l.match(/^Farbe: (.+)$/);
      const size = l.match(/^Größe: (.+)$/);
      const price = l.match(/^(\d+),(\d{2}) €$/);
      if (color) item.color = color[1];
      if (size) item.size = size[1];
      if (price) {
        item.price = Number(`${price[1]}.${price[2]}`);
        item.currency = 'EUR';
      }
    }
    items.push(item);
  });
  return items.length ? { is_order: true, shop: shop === 'ZARA' ? 'Zara' : shop, ordered_at: '2026-11-28', items } : { is_order: false, items: [] };
}

/** Antwort im Format der Messages-API. */
export function mailMessage(body) {
  return { id: 'msg_mail', model: 'claude-haiku-5-5', content: [{ type: 'text', text: JSON.stringify(mailAnswer(body)) }], usage: { input_tokens: 4000, output_tokens: 200 } };
}

/** Bilder: /img/dNN.png aus den Demo-Teilen, /img/huge.png übergroß, alles andere 404. */
export function serveImage(req, res) {
  // Übergroßes Bild ohne content-length (chunked), 9 MB in Stücken zu 64 KB.
  if (req.url === '/img/huge.png') {
    res.writeHead(200, { 'content-type': 'image/png' });
    const chunk = Buffer.alloc(64 * 1024, 1);
    let sent = 0;
    const pump = () => {
      while (sent < 9 * 1024 * 1024) {
        sent += chunk.length;
        if (!res.write(chunk)) return res.once('drain', pump);
      }
      res.end();
    };
    res.on('error', () => {});
    return pump();
  }
  const name = (req.url.match(/^\/img\/(d\d{2}\.png)/) ?? [])[1];
  if (!name) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'content-type': 'image/png' });
  res.end(readFileSync(join(DEMO, name)));
}

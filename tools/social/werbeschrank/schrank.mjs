// Werbe-Schrank für Videos: erzeugte Kleidungsstücke und fiktives Model (Nano Banana 3), nie Teile echter Personen.
// Die Bilder werden der echten App als Schrank bzw. fertige Anprobe übergeben, die App selbst bleibt unverändert.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const dataUri = (name) => `data:image/webp;base64,${fs.readFileSync(path.join(here, `${name}.webp`)).toString('base64')}`;

const c = (name, hex) => [{ name, hex, share: 1 }];
const COLD = ['autumn', 'winter'], ALL = ['spring', 'summer', 'autumn', 'winter'];
const DAY = ['casual', 'business_casual', 'date'], SMART = ['casual', 'business_casual', 'business', 'date', 'evening'];

// Reihenfolge = Reihenfolge im Schrank (neueste zuerst)
const ITEMS = [
  { id: 'w3', aspect: 686 / 900, category: 'tops', subcategory: 'Strickpullover', name: 'Bordeauxroter Strickpullover', colors: c('burgundy', '#6B1A2B'), fit: 'regular', material: 'Merinowolle', seasons: COLD, occasions: SMART, formality: 3, styleTags: ['klassisch', 'minimalistisch'], tuck: 'out' },
  { id: 'w1', aspect: 433 / 900, category: 'outerwear', subcategory: 'Wollmantel', name: 'Camelfarbener Wollmantel', colors: c('camel', '#B98A5A'), fit: 'regular', material: 'Wolle', seasons: COLD, occasions: SMART, formality: 3, styleTags: ['klassisch', 'elegant'] },
  { id: 'w2', aspect: 308 / 900, category: 'bottoms', subcategory: 'Straight Jeans', name: 'Hellblaue Straight Jeans', colors: c('denim', '#8FB0D0'), fit: 'regular', material: 'Denim', seasons: ALL, occasions: DAY, formality: 2, styleTags: ['klassisch', 'lässig'] },
  { id: 'w8', aspect: 786 / 617, category: 'shoes', subcategory: 'Stiefeletten', name: 'Schwarze Stiefeletten', colors: c('black', '#1B1B1B'), fit: 'regular', material: 'Leder', seasons: COLD, occasions: SMART, formality: 3, styleTags: ['klassisch'] },
  { id: 'w11', aspect: 579 / 771, category: 'tops', subcategory: 'Grobstrickpullover', name: 'Cremefarbener Grobstrick', colors: c('cream', '#E6DCC8'), fit: 'loose', material: 'Wolle', seasons: COLD, occasions: DAY, formality: 2, styleTags: ['gemütlich', 'minimalistisch'], tuck: 'out' },
  { id: 'w4', aspect: 409 / 900, category: 'bottoms', subcategory: 'Satinrock', name: 'Champagner Satinrock', colors: c('beige', '#CDB18E'), fit: 'regular', material: 'Satin', seasons: ALL, occasions: ['business_casual', 'date', 'evening'], formality: 3, styleTags: ['elegant', 'feminin'] },
  { id: 'w5', aspect: 555 / 806, category: 'outerwear', subcategory: 'Blazer', name: 'Grauer Oversize-Blazer', colors: c('grey', '#6E6F72'), fit: 'oversized', material: 'Wollmischung', seasons: ['spring', 'autumn', 'winter'], occasions: SMART, formality: 3, styleTags: ['minimalistisch', 'elegant'] },
  { id: 'w10', aspect: 584 / 825, category: 'bags', subcategory: 'Schultertasche', name: 'Schwarze Schultertasche', colors: c('black', '#1A1A1A'), fit: 'regular', material: 'Leder', seasons: ALL, occasions: SMART, formality: 3, styleTags: ['klassisch'], bagSize: 'small' },
  { id: 'w6', aspect: 332 / 900, category: 'bottoms', subcategory: 'Weite Stoffhose', name: 'Schwarze weite Stoffhose', colors: c('black', '#1E1E1F'), fit: 'loose', material: 'Wollmischung', seasons: ALL, occasions: SMART, formality: 4, styleTags: ['elegant', 'minimalistisch'] },
  { id: 'w7', aspect: 776 / 900, category: 'tops', subcategory: 'T-Shirt', name: 'Weißes T-Shirt', colors: c('white', '#F7F7F5'), fit: 'regular', material: 'Baumwolle', seasons: ['spring', 'summer'], occasions: DAY, formality: 2, styleTags: ['minimalistisch', 'lässig'], tuck: 'in' },
  { id: 'w12', aspect: 900 / 581, category: 'shoes', subcategory: 'Loafer', name: 'Schwarze Loafer', colors: c('black', '#191919'), fit: 'regular', material: 'Leder', seasons: ['spring', 'autumn', 'winter'], occasions: SMART, formality: 4, styleTags: ['klassisch'] },
  { id: 'w9', aspect: 900 / 573, category: 'shoes', subcategory: 'Sneaker', name: 'Weiße Ledersneaker', colors: c('white', '#F2F1EE'), fit: 'regular', material: 'Leder', seasons: ALL, occasions: ['casual'], formality: 1, styleTags: ['lässig'] },
];

// Fertige Anproben (Teile → Bild)
export const LOOKS = [
  { ids: ['w1', 'w11', 'w2', 'w8', 'w10'], image: 'look6' },
  { ids: ['w1', 'w3', 'w2', 'w8', 'w10'], image: 'look1' },
  { ids: ['w3', 'w2', 'w8'], image: 'look2' },
  { ids: ['w11', 'w2', 'w8'], image: 'look3' },
  { ids: ['w11', 'w4', 'w8'], image: 'look4' },
  { ids: ['w5', 'w7', 'w6', 'w12'], image: 'look5' },
];

/** Ersetzt den Demo-Schrank durch den Werbe-Schrank (Zustand von `wardrobe-v1`). */
export function applyWardrobe(state, now) {
  state.garments = ITEMS.map((g, i) => ({ pattern: 'solid', gender: 'women', favorite: false, wearCount: 0, demo: true, createdAt: now - 60000 * (i + 1), imageUri: dataUri(g.id), ...g }));
  state.wearLog = [];
  state.outfits = [];
  return state;
}

/** Zwischenspeicher `tryon-v1`; Schlüssel wie `tryOnKey` in src/services/studio/tryOn.ts (vollständige Looks, ungesteckt oder gesteckt). */
export function tryOnState(now) {
  const results = {};
  for (const l of LOOKS) {
    const key = `${[...l.ids].sort().join('+')}|model`;
    for (const k of [key, `${key}|tuck-in-base2`]) results[k] = { uri: dataUri(l.image), createdAt: now };
  }
  return { state: { results }, version: 1 };
}

/** Kalter, trockener Dezembertag in Berlin (`weather-v1`), damit „Heute“ das Wetter zeigt. */
export function weatherState(now) {
  const day = (n, tempMax, tempMin, code) => ({ date: new Date(now + n * 864e5).toISOString().slice(0, 10), tempMax, tempMin, feelsMax: tempMax - 2, rainProbability: 10, code });
  const city = { name: 'Berlin', country: 'Deutschland', lat: 52.52, lon: 13.405 };
  return { state: { city, days: [day(0, 5, 0, 2), day(1, 4, -1, 3), day(2, 6, 1, 2)], fetchedAt: now, fetchedFor: '52.520,13.405', setupDismissed: true }, version: 1 };
}

/**
 * Trage-Tagebuch Dezember 2026 für Rückblick und „Schrank in Zahlen“. Blazer und Sneaker bleiben liegen → Ladenhüter.
 */
export function applyWearLog(state) {
  const combos = [['w1', 'w3', 'w2', 'w8', 'w10'], ['w11', 'w2', 'w8'], ['w3', 'w6', 'w12'], ['w1', 'w11', 'w4', 'w8', 'w10'], ['w3', 'w2', 'w8', 'w10']];
  const log = [];
  let k = 0;
  for (let d = Date.UTC(2026, 11, 1); d <= Date.UTC(2027, 0, 8); d += 864e5) {
    const day = new Date(d).toISOString().slice(0, 10);
    if (['2026-12-06', '2026-12-13', '2026-12-25', '2027-01-01'].includes(day)) continue;
    log.push({ id: `w_${day}`, date: day, garmentIds: combos[k++ % combos.length], occasion: 'casual' });
  }
  state.wearLog = log.reverse();
  for (const g of state.garments) {
    const mine = state.wearLog.filter((w) => w.garmentIds.includes(g.id));
    g.createdAt = Date.parse('2026-08-20T10:00:00Z') - g.createdAt % 1000;
    g.wearCount = mine.length;
    if (mine.length) g.lastWornAt = mine[0].date;
  }
  return state;
}

// Shop-Teile (erzeugt, erfundener Shop) mit fertiger Anprobe. Zustand von `shop-tryon-v1` (ShopTryOn in src/services/shop/tryOn.ts).
const piece = (o) => ({ pattern: 'solid', gender: 'women', fit: 'regular', brand: undefined, ...o });
const SHOP = [
  { id: 'kleid', look: 'look7', image: 's1', aspect: 440 / 900, price: 79.95, pairedIds: ['w8'],
    fields: piece({ category: 'dresses', subcategory: 'Wickelkleid', name: 'Grünes Satin-Wickelkleid', colors: c('green', '#0F4A3A'), material: 'Satin', seasons: COLD, occasions: ['date', 'evening', 'business_casual'], formality: 4, styleTags: ['elegant', 'feminin'] }),
    feedback: { verdict: 'addition', score: 8, headline: 'Ein festlicher Farbtupfer für deinen ruhigen Schrank', colors: 'Dunkelgrün passt gut zu Camel, Creme und Schwarz, also zu fast allem, was du hast.', style: 'Eleganter als deine Alltagsteile, mit Stiefeletten und Mantel aber sofort tragbar.', similarIds: [], combinable: 5 } },
  { id: 'jacke-a', look: 'look8', image: 's2', aspect: 721 / 900, price: 149, pairedIds: ['w7', 'w2', 'w8'],
    fields: piece({ category: 'outerwear', subcategory: 'Bikerjacke', name: 'Schwarze Lederjacke', colors: c('black', '#1B1B1B'), material: 'Leder', seasons: ['spring', 'autumn'], occasions: DAY, formality: 2, styleTags: ['lässig', 'klassisch'] }),
    feedback: { verdict: 'match', score: 9, headline: 'Passt zu fast jedem Teil im Schrank', colors: 'Schwarz greift Tasche und Stiefeletten auf.', style: 'Lässiger Gegenpol zu Mantel und Blazer.', similarIds: [], combinable: 6 } },
  { id: 'jacke-b', look: 'look9', image: 's3', aspect: 754 / 900, price: 89.95, pairedIds: ['w7', 'w2', 'w8'],
    fields: piece({ category: 'outerwear', subcategory: 'Steppjacke', name: 'Olivgrüne Steppjacke', colors: c('olive', '#5B6038'), material: 'Polyester', seasons: COLD, occasions: ['casual'], formality: 1, styleTags: ['sportlich', 'lässig'] }),
    feedback: { verdict: 'exotic', score: 6, headline: 'Praktisch, aber sportlicher als dein Stil', colors: 'Oliv passt zu Creme und Denim.', style: 'Sportlicher als der Rest deines Schranks.', similarIds: [], combinable: 5 } },
  { id: 'jacke-c', look: 'look10', image: 's4', aspect: 700 / 800, price: 119, pairedIds: ['w7', 'w2', 'w8'],
    fields: piece({ category: 'outerwear', subcategory: 'Bouclé-Jacke', name: 'Cremefarbene Bouclé-Jacke', colors: c('cream', '#EDE3D0'), material: 'Bouclé', seasons: ['spring', 'autumn', 'winter'], occasions: SMART, formality: 3, styleTags: ['elegant', 'klassisch'] }),
    feedback: { verdict: 'match', score: 9, headline: 'Trifft deinen klassischen Stil', colors: 'Creme passt zu Denim, Schwarz und Bordeaux.', style: 'Elegant und trotzdem alltagstauglich.', similarIds: [], combinable: 7 } },
];

/** `only`: Kennungen der gewünschten Anproben. */
export function shopState(now, only) {
  const items = SHOP.filter((s) => only.includes(s.id)).map((s, i) => ({
    id: s.id, createdAt: now - 60000 * (i + 1), screenshotUri: dataUri(s.image), imageUri: dataUri(s.image), aspect: s.aspect,
    product: { name: s.fields.name, price: s.price, currency: 'EUR' }, fields: s.fields, feedback: s.feedback, pairedIds: s.pairedIds, tryOnUri: dataUri(s.look), status: 'done',
  }));
  return { state: { items }, version: 1 };
}

/** Produktseite eines erfundenen Shops (keine echte Marke), für „Screenshot aus dem Online-Shop“. */
export const shopPage = () => `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
*{box-sizing:border-box;margin:0}body{font-family:Inter,system-ui,sans-serif;color:#1c1c1c;background:#fff;padding-top:52px}
header{position:fixed;top:0;left:0;right:0;height:56px;background:#fff;border-bottom:1px solid #eee;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font-size:22px;z-index:2}
header b{font-size:16px;letter-spacing:.14em;font-weight:600}.img{width:100%;height:560px;object-fit:contain;background:#fff;display:block}
main{padding:18px}h1{font-size:21px;font-weight:600}.p{font-size:19px;margin:6px 0 18px}.s{display:flex;gap:10px;margin:10px 0 20px}.s span{border:1px solid #ccc;border-radius:6px;padding:11px 16px;font-size:15px}.s .on{border:2px solid #1c1c1c}
button{width:100%;height:52px;border:0;border-radius:6px;background:#1c1c1c;color:#fff;font:600 16px Inter,system-ui}.d{color:#666;font-size:15px;line-height:1.5;margin-top:18px}
#flash{position:fixed;inset:0;background:#fff;opacity:0;z-index:5;pointer-events:none}#thumb{position:fixed;left:18px;bottom:24px;width:120px;border:4px solid #fff;border-radius:14px;box-shadow:0 8px 30px #0005;opacity:0;z-index:4;background:#fff;transition:opacity .2s}
</style><header><span>☰</span><b>ONLINE-SHOP</b><span>♡</span></header><img class="img" src="${dataUri('s1-shop')}"><main><h1>Satin-Wickelkleid, Dunkelgrün</h1><p class="p">79,95 €</p><div class="s"><span>XS</span><span>S</span><span class="on">M</span><span>L</span></div><button>In den Warenkorb</button><p class="d">Midikleid mit V-Ausschnitt, langen Ärmeln und Bindegürtel.</p><div style="height:300px"></div></main><img id="thumb" src="${dataUri('s1-shop')}"><div id="flash"></div>`;

/** Angaben für die Wertschätzung (geschätzter Neupreis, Zustand); den Wert rechnet die App selbst. */
export function applyValues(state) {
  const price = { w1: 199, w2: 79, w3: 89, w4: 59, w5: 129, w6: 69, w7: 19, w8: 139, w9: 99, w10: 119, w11: 79, w12: 119 };
  const like = ['w1', 'w5', 'w10', 'w12'];
  for (const g of state.garments) Object.assign(g, { estNewPrice: price[g.id], condition: like.includes(g.id) ? 'like_new' : 'good', brandTier: 'mid' });
  return state;
}

/** Wetter für Berlin ab `now`: morgen 2 Grad und Regen, danach trocken und kalt (Stand der App: 16 Tage). */
export const FORECAST = [[4, 0, 3, 20], [2, 0, 63, 85], [5, 1, 3, 20], [6, 1, 2, 10], [4, -1, 3, 15], [3, -2, 1, 5], [5, 0, 2, 10], [4, 0, 3, 20], [3, -1, 2, 10], [5, 1, 3, 20], [6, 2, 2, 10], [4, 0, 2, 10], [3, -1, 3, 15], [4, 0, 2, 10], [5, 1, 3, 20], [4, 0, 2, 10]];
const plusDays = (now, n) => new Date(now + n * 864e5).toISOString().slice(0, 10);
export function rainWeather(now) {
  const w = weatherState(now);
  w.state.days = FORECAST.slice(0, 7).map(([tempMax, tempMin, code, rainProbability], n) => ({ date: plusDays(now, n), tempMax, tempMin, feelsMax: tempMax - 2, rainProbability, code }));
  return w;
}

/** Antworten von Open-Meteo in der Form des Dienstes (Ortssuche und Vorhersage), damit Reisen ohne Netz gleich aussehen. */
export function openMeteo(url, now) {
  if (url.includes('geocoding')) return { results: [{ id: 2761369, name: 'Wien', latitude: 48.2085, longitude: 16.3721, country: 'Österreich', admin1: 'Wien', country_code: 'AT', timezone: 'Europe/Vienna' }] };
  const n = Number(/forecast_days=(\d+)/.exec(url)?.[1] ?? 7), d = FORECAST.slice(0, n);
  return { daily: { time: d.map((_, i) => plusDays(now, i)), temperature_2m_max: d.map((x) => x[0]), temperature_2m_min: d.map((x) => x[1]), apparent_temperature_max: d.map((x) => x[0] - 2), precipitation_probability_max: d.map((x) => x[3]), weather_code: d.map((x) => x[2]) } };
}

/** Beispiel-Antwort im Stil-Chat (Form wie `StylistSchema`), nur mit Teilen aus dem Werbe-Schrank. */
export const CHAT_QUESTION = 'Ich hab am Samstag ein Date. Was ziehe ich an?';
export const CHAT_ANSWER = {
  reply: 'Für dein Date würde ich den Satinrock nehmen: elegant, aber mit dem Grobstrick nicht zu viel. Es wird kalt, also nimm den Wollmantel dazu.',
  piece_ids: [],
  outfits: [
    { title: 'Weich und elegant', garment_ids: ['w11', 'w4', 'w8', 'w1', 'w10'], why: 'Satin und Grobstrick geben einen schönen Kontrast, Creme und Champagner bleiben ruhig.' },
    { title: 'Klassisch mit Farbe', garment_ids: ['w3', 'w6', 'w12', 'w10'], why: 'Bordeaux ist der Hingucker, die weite Hose macht es schick.' },
  ],
  gaps: [],
  follow_ups: ['Und wenn es regnet?', 'Lieber mit Jeans?'],
};

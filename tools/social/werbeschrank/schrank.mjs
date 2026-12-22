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

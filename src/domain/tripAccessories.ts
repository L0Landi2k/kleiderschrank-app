import { colorPairScore } from './outfitEngine';
import { normalizeTerm } from './occasions';
import type { Category, Garment, StylePrefs, TripDay } from './types';
import { feltTemperature, isWet, type WeatherAdvice } from './weather';

/**
 * Mützen, Schals, Handschuhe, Sonnenbrillen …: Accessoires, die auf Reisen vom Wetter abhängen. Reine
 * Funktionen ohne Netz und KI. Gibt es im Schrank etwas Passendes, kommt es als Teil (mit Bild) in den
 * Koffer, farblich auf die Outfits der Tage abgestimmt; sonst bleibt der Eintrag auf der Checkliste.
 */

export const ACCESSORY_KINDS = ['scarf', 'beanie', 'gloves', 'sunglasses', 'sunhat', 'umbrella'] as const;
export type AccessoryKind = (typeof ACCESSORY_KINDS)[number];

/**
 * Erkennung über Art und Name (in allen App-Sprachen, ohne Akzente). Reihenfolge zählt: „Strohhut“ und
 * „Basecap“ vor der Mütze, Handschuhe vor allem anderen. Kurze Wörter nur als ganzes Wort.
 */
const PATTERNS: readonly (readonly [AccessoryKind | null, RegExp])[] = [
  [null, /einstecktuch|taschentuch|badetuch|strandtuch|handtuch|pocket square|bath towel/],
  ['gloves', /handschuh|faustling|\bglove|\bmitten|\bgants?\b|\bmoufle|\bguante|\bmanopla|\bguant[oi]\b|handschoen|rekawiczk|\bluvas?\b|eldiven/],
  ['sunglasses', /sonnenbrille|sunglasses|lunettes|\bgafas\b|occhiali|zonnebril|okulary|oculos|gunes gozlu/],
  ['umbrella', /schirm(?!mutze)|umbrella|parapluie|paraguas|ombrell|paraplu|parasol|guarda-?chuva|semsiye/],
  ['beanie', /filzhut|wollhut|(felt|wool|knit|bobble|winter) hat/],
  ['sunhat', /baseball|schirmmutze|basecap|\bcaps?\b|\bkappe\b|strohhut|sonnenhut|fischerhut|bucket|hut\b|\bhats?\b|chapeau|casquette|sombrero|\bgorra|cappell|\bhoed|zonnehoed|kapelusz|chapeu|\bbone\b|sapka/],
  ['beanie', /mutze|beanie|\bberet|\bbonnet|\bgorro|berrett|\bcuffia|\bmuts\b|czapk|\btouca|\bbere\b|\bboina|stirnband|ohrenwarmer|headband/],
  ['scarf', /schal\b|schals\b|scarf|scarves|tuch\b|tucher\b|\bstola|echarpe|foulard|bufanda|panuelo|sciarpa|sjaal|szalik|\bszal\b|cachecol|\blenco|\batki|\bsal\b/],
];

/** Art eines Wetter-Accessoires; undefined = keins (Gürtel, Krawatte, Kleidung). */
export function accessoryKind(g: Pick<Garment, 'category' | 'subcategory' | 'name'>): AccessoryKind | undefined {
  if (g.category !== 'accessories') return undefined;
  for (const text of [normalizeTerm(g.subcategory), normalizeTerm(g.name)]) {
    for (const [kind, re] of PATTERNS) if (re.test(text)) return kind ?? undefined;
  }
  return undefined;
}

/** Gefühlte Höchsttemperatur, ab bzw. bis zu der ein Accessoire dazugehört. */
const SCARF_UNTIL = 10;
const BEANIE_UNTIL = 5;
export const GLOVES_UNTIL = 3;
export const SUNGLASSES_FROM = 24;
const SUNHAT_FROM = 26;
/** Ohne Vorhersage: angenommene Temperatur je Jahreszeit am Ziel. */
const SEASON_TEMP = { winter: 2, spring: 14, autumn: 14, summer: 25 } as const;

/** Welche Accessoires das Wetter eines Tages nahelegt. */
export function dayAccessoryNeeds(day: Pick<TripDay, 'weather'>, advice: Pick<WeatherAdvice, 'season'>): AccessoryKind[] {
  const temp = day.weather ? feltTemperature(day.weather) : SEASON_TEMP[advice.season];
  const out: AccessoryKind[] = [];
  if (temp <= SCARF_UNTIL) out.push('scarf');
  if (temp <= BEANIE_UNTIL) out.push('beanie');
  if (temp <= GLOVES_UNTIL) out.push('gloves');
  if (temp >= SUNGLASSES_FROM) out.push('sunglasses');
  if (temp >= SUNHAT_FROM) out.push('sunhat');
  if (day.weather && isWet(day.weather)) out.push('umbrella');
  return out;
}

/** Wie stark die Farbe eines Teils neben einem Schal oder einer Mütze ins Auge fällt. */
const VISIBLE: Record<Category, number> = { outerwear: 1.3, tops: 1, dresses: 1, bottoms: 0.5, shoes: 0.3, bags: 0.4, jewelry: 0.1, accessories: 0.9 };

/** Farbliche Harmonie eines Accessoires mit einem Outfit, −1 … +1. */
export function accessoryHarmony(g: Garment, outfit: readonly Garment[]): number {
  const own = g.colors[0]?.name;
  if (!own) return 0;
  let sum = 0;
  let weight = 0;
  for (const other of outfit) {
    const c = other.colors[0]?.name;
    if (!c || other.id === g.id) continue;
    // Schal und Mütze in derselben Farbe wirken wie ein Set.
    const same = other.category === 'accessories' && c === own ? 0.4 : 0;
    sum += Math.min(1, colorPairScore(own, c) + same) * VISIBLE[other.category];
    weight += VISIBLE[other.category];
  }
  return weight ? sum / weight : 0;
}

export interface AccessoryPickInput {
  /** Je Tag: was das Wetter nahelegt und was getragen wird. */
  days: { needs: AccessoryKind[]; outfit: Garment[] }[];
  /** Aktive Teile, aus denen gewählt werden darf. */
  pool: readonly Garment[];
  prefs?: StylePrefs;
  /** Arten, die schon von Hand gewählt oder abgelehnt sind. */
  skip?: ReadonlySet<AccessoryKind>;
  /** Bisherige Auswahl: bleibt, solange nichts deutlich besser passt. */
  current?: readonly string[];
  /** Schon abgehakt: bleibt auf jeden Fall. */
  packed?: readonly string[];
}

/** Bestes Accessoire je Art, die das Wetter nahelegt (höchstens eines je Art). */
export function pickAccessories({ days, pool, prefs, skip, current = [], packed = [] }: AccessoryPickInput): Garment[] {
  const byKind = new Map<AccessoryKind, Garment[]>();
  for (const g of pool) {
    if (g.archivedAt || (prefs?.garment[g.id] ?? 0) <= -2) continue;
    const kind = accessoryKind(g);
    if (kind) byKind.set(kind, [...(byKind.get(kind) ?? []), g]);
  }
  const chosen: Garment[] = [];
  for (const kind of ACCESSORY_KINDS) {
    if (skip?.has(kind)) continue;
    const relevant = days.filter((d) => d.needs.includes(kind));
    const list = byKind.get(kind);
    if (!relevant.length || !list) continue;
    const score = (g: Garment) => {
      if (current.includes(g.id) && packed.includes(g.id)) return 100;
      const harmony = relevant.reduce((a, d) => a + accessoryHarmony(g, [...d.outfit, ...chosen]), 0) / relevant.length;
      const worn = relevant.flatMap((d) => d.outfit);
      const formality = worn.length ? worn.reduce((a, x) => a + x.formality, 0) / worn.length : g.formality;
      return (
        harmony +
        (current.includes(g.id) ? 0.25 : 0) +
        (g.favorite ? 0.1 : 0) +
        Math.max(-1, Math.min(1, prefs?.garment[g.id] ?? 0)) * 0.15 -
        Math.abs(g.formality - formality) * 0.08
      );
    };
    chosen.push([...list].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0]);
  }
  return chosen;
}

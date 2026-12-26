import { matchesAnyTerm } from './occasions';
import type { Category, Garment, Occasion, TripExtra } from './types';
import type { AccessoryKind } from './tripAccessories';
import { t } from '../i18n';

/**
 * Packmaß: wie viel in das Gepäck passt und wie viel die Kapsel braucht. Reine Schätzung in Litern,
 * ohne Netz und ohne KI – genau genug, um „passt“ von „wird eng“ zu unterscheiden.
 *
 * Idee: Gepäck hat ein Volumen, ein Teil davon gehört Kosmetik, Technik & Co. (Wahl der Nutzerin).
 * Der Rest ist Platz für Kleidung, Schuhe und Extras (Wäsche, Badesachen …). Was am Reisetag
 * getragen wird (die sperrigste Jacke und die sperrigsten Schuhe), braucht keinen Platz im Gepäck.
 */

// ═══════════════════════════════════════════════════════════════════════════
// GEPÄCK
// ═══════════════════════════════════════════════════════════════════════════

export const LUGGAGE_SIZES = ['backpack', 'carry_on', 'medium', 'large'] as const;
export type LuggageSize = (typeof LUGGAGE_SIZES)[number];

/** Nutzbares Volumen in Litern (Rucksack unter dem Sitz ~40×30×20, Trolley 55×40×20, Koffer M/L). */
export const LUGGAGE_LITERS: Record<LuggageSize, number> = {
  backpack: 20,
  carry_on: 40,
  medium: 65,
  large: 95,
};

/** Anteil für Kosmetik, Pflege, Technik und Accessoires, die keine Kleidung sind. */
export const OTHER_SHARES = ['little', 'normal', 'much', 'half'] as const;
export type OtherShare = (typeof OTHER_SHARES)[number];
export const OTHER_SHARE_VALUE: Record<OtherShare, number> = {
  little: 0.15,
  normal: 0.25,
  much: 0.4,
  half: 0.5,
};

export interface TripLuggage {
  size: LuggageSize;
  other: OtherShare;
  /** Mit dem Flugzeug: Flüssigkeiten-Regel und Powerbank ins Handgepäck. */
  flight: boolean;
}

export const DEFAULT_LUGGAGE: TripLuggage = {
  size: 'medium',
  other: 'normal',
  flight: false,
};

export function luggageLabel(size: LuggageSize): string {
  switch (size) {
    case 'backpack':
      return t('Rucksack');
    case 'carry_on':
      return t('Handgepäck');
    case 'medium':
      return t('Koffer M');
    case 'large':
      return t('Koffer L');
  }
}

export function luggageHint(size: LuggageSize): string {
  switch (size) {
    case 'backpack':
      return t('ca. 20 L');
    case 'carry_on':
      return t('ca. 40 L');
    case 'medium':
      return t('ca. 65 L');
    case 'large':
      return t('ca. 95 L');
  }
}

export function otherShareLabel(share: OtherShare): string {
  switch (share) {
    case 'little':
      return t('Wenig');
    case 'normal':
      return t('Mittel');
    case 'much':
      return t('Viel');
    case 'half':
      return t('Halber Koffer');
  }
}

/** Gepäck aus gespeicherten Daten (ältere Reisen haben keins). */
export function sanitizeLuggage(raw: unknown): TripLuggage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<TripLuggage>;
  if (!LUGGAGE_SIZES.includes(r.size as LuggageSize)) return undefined;
  return {
    size: r.size as LuggageSize,
    other: OTHER_SHARES.includes(r.other as OtherShare) ? (r.other as OtherShare) : 'normal',
    flight: !!r.flight,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// REISEART
// ═══════════════════════════════════════════════════════════════════════════

export const TRIP_KINDS = ['city', 'beach', 'wellness', 'active', 'mountains', 'business', 'party'] as const;
export type TripKind = (typeof TRIP_KINDS)[number];

export const TRIP_KIND_ICON: Record<TripKind, string> = {
  city: 'business-outline',
  beach: 'sunny-outline',
  wellness: 'water-outline',
  active: 'bicycle-outline',
  mountains: 'triangle-outline',
  business: 'briefcase-outline',
  party: 'sparkles-outline',
};

export function tripKindLabel(kind: TripKind): string {
  switch (kind) {
    case 'city':
      return t('Städtetrip');
    case 'beach':
      return t('Strand & Meer');
    case 'wellness':
      return t('Wellness');
    case 'active':
      return t('Sport & Aktiv');
    case 'mountains':
      return t('Berge & Wandern');
    case 'business':
      return t('Geschäftsreise');
    case 'party':
      return t('Ausgehen & Feiern');
  }
}

/** Anlässe, die eine Reiseart mitbringt (werden beim Antippen vorgewählt). */
export const TRIP_KIND_OCCASIONS: Record<TripKind, readonly Occasion[]> = {
  city: ['casual'],
  beach: ['casual'],
  wellness: ['lounge'],
  active: ['sporty'],
  mountains: ['sporty', 'casual'],
  business: ['business'],
  party: ['evening'],
};

export function sanitizeKinds(raw: unknown): TripKind[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((k): k is TripKind => TRIP_KINDS.includes(k as TripKind)))] : [];
}

// ═══════════════════════════════════════════════════════════════════════════
// VOLUMEN JE TEIL
// ═══════════════════════════════════════════════════════════════════════════

/** Begriffe (deutsch und englisch, weil Arten in der App-Sprache kommen). */
const TERMS = {
  knit: ['pullover', 'pulli', 'strick', 'cardigan', 'sweat', 'hoodie', 'sweater', 'jumper', 'knit', 'fleece', 'rollkragen', 'turtleneck'],
  light: ['t-shirt', 'tshirt', 'tee', 'top', 'tank', 'body', 'träger', 'polo', 'crop'],
  shorts: ['shorts', 'bermuda', 'rock', 'skirt', 'kurze hose'],
  jeans: ['jeans', 'denim', 'cargo', 'cord'],
  longDress: ['maxi', 'abendkleid', 'gown', 'lang'],
  coat: ['mantel', 'coat', 'parka', 'daune', 'down', 'puffer', 'steppjacke', 'teddy', 'lammfell', 'shearling'],
  lightJacket: ['trench', 'windbreaker', 'nylon', 'regenjacke', 'rain', 'blouson', 'jeansjacke', 'weste', 'gilet', 'bomber', 'übergang'],
  boots: ['stiefel', 'boot', 'wander', 'hiking', 'winterschuh'],
  sandals: ['sandale', 'sandal', 'flip', 'zehentrenner', 'pantolette', 'slide', 'espadrille', 'badelatsche', 'mule', 'pantolette'],
  flat: ['ballerina', 'pumps', 'heel', 'absatz', 'loafer', 'slipper', 'mokassin', 'slingback'],
  scarf: ['schal', 'scarf', 'tuch', 'mütze', 'beanie', 'hut', 'hat', 'cap'],
};

/** Grundwert je Kategorie (Liter, gefaltet bzw. gerollt). */
const BASE_LITERS: Record<Category, number> = {
  tops: 1,
  bottoms: 1.6,
  dresses: 1.5,
  outerwear: 4,
  shoes: 4,
  bags: 2,
  jewelry: 0.1,
  accessories: 0.5,
};

/** Geschätztes Packvolumen eines Teils in Litern. */
export function garmentLiters(g: Pick<Garment, 'category' | 'subcategory' | 'name' | 'styleTags' | 'material' | 'bagSize'>): number {
  const has = (terms: readonly string[]) => matchesAnyTerm(g, terms);
  switch (g.category) {
    case 'tops':
      if (has(TERMS.knit)) return 2.5;
      if (has(TERMS.light)) return 0.7;
      return 1;
    case 'bottoms':
      if (has(TERMS.shorts)) return 0.8;
      if (has(TERMS.jeans)) return 2;
      return 1.5;
    case 'dresses':
      return has(TERMS.longDress) ? 2 : 1.5;
    case 'outerwear':
      // Leichtes zuerst: „Trenchcoat“ ist kein Wintermantel.
      if (has(TERMS.lightJacket)) return 3;
      if (has(TERMS.coat)) return 7;
      if (has(TERMS.knit)) return 3;
      return 4;
    case 'shoes':
      if (has(TERMS.boots)) return 6;
      if (has(TERMS.sandals)) return 1.5;
      if (has(TERMS.flat)) return 2.5;
      return 4;
    case 'bags':
      return g.bagSize === 'mini' || g.bagSize === 'small' ? 0.8 : g.bagSize === 'large' ? 4 : 2;
    case 'accessories':
      return has(TERMS.scarf) ? 0.7 : 0.4;
    default:
      return BASE_LITERS[g.category];
  }
}

/** Strick und Co.: lässt sich über Hemd, Bluse oder Shirt ziehen. */
export function isLayerPiece(g: Pick<Garment, 'category' | 'subcategory' | 'name' | 'styleTags' | 'material'>): boolean {
  return (g.category === 'tops' || g.category === 'outerwear') && matchesAnyTerm(g, TERMS.knit);
}

/**
 * Teile für den Reisetag: die sperrigste Jacke und die sperrigsten Schuhe. Sie werden angezogen
 * statt gepackt. Eine Tasche wird ohnehin getragen (die größte), sie zählt ebenfalls nicht.
 */
export function travelDayPieces(pieces: readonly Garment[]): Garment[] {
  const out: Garment[] = [];
  for (const cat of ['outerwear', 'shoes', 'bags'] as const) {
    const list = pieces.filter((g) => g.category === cat);
    if (!list.length) continue;
    out.push(list.reduce((a, b) => (garmentLiters(b) > garmentLiters(a) ? b : a)));
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// FÜLLSTAND
// ═══════════════════════════════════════════════════════════════════════════

/** Liter je „Außerdem“-Eintrag (Vorschläge tragen ihren Wert, Eigenes zählt pauschal). */
export const CUSTOM_EXTRA_LITERS = 0.3;

export interface PackFill {
  /** Gesamtvolumen des Gepäcks. */
  capacity: number;
  /** Reserviert für Kosmetik, Technik & Co. */
  other: number;
  /** Platz für Kleidung, Schuhe und Extras. */
  budget: number;
  clothes: number;
  shoes: number;
  extras: number;
  /** Am Reisetag getragen (zählt nicht). */
  worn: Garment[];
  wornLiters: number;
  /** clothes + shoes + extras */
  used: number;
  /** budget − used (negativ = zu viel). */
  free: number;
  /** Anteil am ganzen Gepäck (inkl. Kosmetik & Co.), 0..∞. */
  ratio: number;
}

export function extraLiters(e: Pick<TripExtra, 'liters' | 'id'>): number {
  return typeof e.liters === 'number' && e.liters >= 0 ? e.liters : e.id.startsWith('x_') ? 0 : CUSTOM_EXTRA_LITERS;
}

/** Wie voll wird das Gepäck mit diesen Teilen und Extras? */
export function packFill(luggage: TripLuggage, pieces: readonly Garment[], extras: readonly Pick<TripExtra, 'liters' | 'id'>[] = []): PackFill {
  const capacity = LUGGAGE_LITERS[luggage.size];
  const other = capacity * OTHER_SHARE_VALUE[luggage.other];
  const budget = capacity - other;
  const worn = travelDayPieces(pieces);
  const wornIds = new Set(worn.map((g) => g.id));
  let clothes = 0;
  let shoes = 0;
  for (const g of pieces) {
    if (wornIds.has(g.id)) continue;
    if (g.category === 'shoes') shoes += garmentLiters(g);
    else clothes += garmentLiters(g);
  }
  const extrasL = extras.reduce((a, e) => a + extraLiters(e), 0);
  const used = clothes + shoes + extrasL;
  return {
    capacity,
    other,
    budget,
    clothes,
    shoes,
    extras: extrasL,
    worn,
    wornLiters: worn.reduce((a, g) => a + garmentLiters(g), 0),
    used,
    free: budget - used,
    ratio: (other + used) / capacity,
  };
}

/** Schuh-, Jacken- und Taschendeckel je Gepäck (klein = strenger). */
export function luggageCaps(size: LuggageSize): Partial<Record<Category, number>> {
  if (size === 'backpack') return { shoes: 2, outerwear: 1, bags: 1 };
  if (size === 'carry_on') return { shoes: 2, outerwear: 2, bags: 2 };
  return { shoes: 3, outerwear: 2, bags: 2 };
}

// ═══════════════════════════════════════════════════════════════════════════
// CHECKLISTE „NICHTS VERGESSEN“
// ═══════════════════════════════════════════════════════════════════════════

export const EXTRA_GROUPS = ['basics', 'swim', 'sport', 'care', 'tech', 'docs'] as const;
export type ExtraGroup = (typeof EXTRA_GROUPS)[number];

export function extraGroupLabel(g: ExtraGroup | undefined): string {
  switch (g) {
    case 'basics':
      return t('Wäsche & Wetter');
    case 'swim':
      return t('Bade-Garderobe');
    case 'sport':
      return t('Sport & Draußen');
    case 'care':
      return t('Pflege & Gesundheit');
    case 'tech':
      return t('Technik');
    case 'docs':
      return t('Papiere & Geld');
    default:
      return t('Eigenes');
  }
}

export interface ChecklistInput {
  days: number;
  kinds: readonly TripKind[];
  luggage?: TripLuggage;
  wet: boolean;
  hot: boolean;
  cold: boolean;
  /** Die Kapsel enthält schon eine regenfeste Jacke bzw. Sportschuhe. */
  hasRainJacket: boolean;
  hasSportShoes: boolean;
  /** Accessoires, die schon als Teil im Koffer liegen (oder abgelehnt sind) und nicht auf die Liste gehören. */
  covered?: ReadonlySet<AccessoryKind>;
}

/**
 * Vorschläge für die Checkliste: Grundausstattung, dazu was Reiseart, Wetter und Gepäck verlangen.
 * Kosmetik und Technik zählen zum reservierten Anteil (0 Liter), Wäsche und Badesachen zum Kleiderplatz.
 */
export function checklistExtras(input: ChecklistInput): TripExtra[] {
  const { days: n, kinds, luggage } = input;
  const out: TripExtra[] = [];
  const add = (id: string, label: string, group: ExtraGroup, liters = 0) => out.push({ id, label, group, liters, packed: false });
  const has = (k: TripKind) => kinds.includes(k);
  const overnight = n >= 2;

  // Wäsche & Wetter
  if (overnight) {
    add('x_underwear', t('Unterwäsche und Socken ({n}×)', { n }), 'basics', n * 0.25);
    add('x_sleep', t('Schlafsachen'), 'basics', 1);
  }
  const missing = (k: AccessoryKind) => !input.covered?.has(k);
  if (input.wet && missing('umbrella')) add('x_umbrella', t('Regenschirm'), 'basics', 0.6);
  if ((input.hot || has('beach')) && missing('sunglasses')) add('x_sunglasses', t('Sonnenbrille'), 'basics', 0.2);
  if (input.cold) {
    if (missing('beanie') && missing('scarf') && missing('gloves')) add('x_warm', t('Mütze, Schal und Handschuhe'), 'basics', 1);
    else {
      if (missing('beanie')) add('x_beanie', t('Mütze'), 'basics', 0.3);
      if (missing('scarf')) add('x_scarf', t('Schal'), 'basics', 0.4);
      if (missing('gloves')) add('x_gloves', t('Handschuhe'), 'basics', 0.3);
    }
  }

  // Bade-Garderobe
  if (has('beach') || has('wellness')) {
    const swim = has('beach') ? Math.min(2, Math.max(1, Math.ceil(n / 3))) : 1;
    add('x_swim', swim > 1 ? t('Badesachen ({n}×)', { n: swim }) : t('Badesachen'), 'swim', swim * 0.4);
    add('x_slides', t('Badelatschen'), 'swim', 1.5);
  }
  if (has('beach')) {
    add('x_beach_towel', t('Strandtuch'), 'swim', 1.5);
    add('x_sunscreen', t('Sonnencreme'), 'swim');
    add('x_coverup', t('Strandkleid oder Tunika'), 'swim', 0.6);
  }
  if (has('wellness')) add('x_robe', t('Bademantel (falls das Hotel keinen hat)'), 'swim', 3);

  // Sport & Draußen
  if (has('active')) {
    add(
      'x_sportswear',
      t('Sportkleidung ({n}×)', {
        n: Math.min(3, Math.max(1, Math.ceil(n / 2))),
      }),
      'sport',
      Math.min(3, Math.max(1, Math.ceil(n / 2))) * 0.8,
    );
    if (!input.hasSportShoes) add('x_sport_shoes', t('Sportschuhe'), 'sport', 4);
    add('x_bottle', t('Trinkflasche'), 'sport', 0.6);
  }
  if (has('mountains')) {
    add('x_hiking_shoes', t('Wanderschuhe (am Reisetag tragen)'), 'sport');
    add('x_daypack', t('Tagesrucksack'), 'sport', 1);
    if (!input.hasRainJacket) add('x_rain_jacket', t('Regenjacke'), 'sport', 1.5);
    add('x_blister', t('Blasenpflaster'), 'sport');
  }

  // Pflege & Gesundheit (Platz steckt im Anteil für Kosmetik & Co.)
  if (overnight) add('x_toiletries', t('Kulturbeutel'), 'care');
  if (luggage && (luggage.other === 'much' || luggage.other === 'half')) add('x_makeup', t('Schminktasche'), 'care');
  if (luggage?.flight && (luggage.size === 'backpack' || luggage.size === 'carry_on')) {
    add('x_liquids', t('Flüssigkeiten in 100-ml-Fläschchen, zusammen in einen 1-l-Beutel'), 'care');
  }
  add('x_meds', t('Medikamente'), 'care');

  // Technik
  add('x_charger', t('Ladekabel'), 'tech');
  if (luggage?.flight || n >= 3) add('x_powerbank', luggage?.flight ? t('Powerbank (nur ins Handgepäck)') : t('Powerbank'), 'tech');
  if (has('business')) add('x_laptop', t('Laptop und Netzteil'), 'tech', 2);

  // Papiere & Geld
  add('x_id', t('Ausweis oder Reisepass'), 'docs');
  add('x_tickets', luggage?.flight ? t('Bordkarte und Buchungen') : t('Tickets und Buchungen'), 'docs');
  add('x_wallet', t('Geldbörse und Karten'), 'docs');
  if (luggage?.flight) add('x_insurance', t('Krankenversicherungskarte'), 'docs');

  return out;
}

/** Reihenfolge der Gruppen in der Packliste; eigene Einträge zuletzt. */
export function groupExtras<T extends Pick<TripExtra, 'group'>>(extras: readonly T[]): { group: ExtraGroup | undefined; items: T[] }[] {
  const order: (ExtraGroup | undefined)[] = [...EXTRA_GROUPS, undefined];
  return order
    .map((group) => ({
      group,
      items: extras.filter((e) => (EXTRA_GROUPS.includes(e.group as ExtraGroup) ? e.group : undefined) === group),
    }))
    .filter((g) => g.items.length);
}

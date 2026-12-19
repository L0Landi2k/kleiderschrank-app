import { locale, t, tp } from '../i18n';
import { FAMILY } from './plans';

/**
 * Kinderprofile (Familie): Profile der Eltern, kein eigenes Konto, kein Körperfoto, kein KI-Modell. Der Bestand ist
 * eine Stückliste (Art, Größe, Wärmeklasse, Anzahl), ohne KI und ohne Kosten. Regeln für App **und** Server.
 *
 * Beide Eltern bearbeiten dieselbe Liste: Jede Zeile trägt `updatedAt`, beim Abgleich gewinnt die neuere
 * (`mergeFamilyDocs`); Gelöschtes bleibt als Vermerk (`deletedAt`), damit es nicht vom anderen Handy zurückkommt.
 */

/** Konfektionsgrößen für Kinder (Körpergröße in cm) mit dem Alter, bis zu dem sie üblicherweise passen (Richtwert). */
export const CHILD_SIZES: readonly { size: number; upToMonths: number }[] = [
  { size: 50, upToMonths: 1 },
  { size: 56, upToMonths: 2 },
  { size: 62, upToMonths: 4 },
  { size: 68, upToMonths: 6 },
  { size: 74, upToMonths: 9 },
  { size: 80, upToMonths: 12 },
  { size: 86, upToMonths: 18 },
  { size: 92, upToMonths: 24 },
  { size: 98, upToMonths: 36 },
  { size: 104, upToMonths: 48 },
  { size: 110, upToMonths: 60 },
  { size: 116, upToMonths: 72 },
  { size: 122, upToMonths: 84 },
  { size: 128, upToMonths: 96 },
  { size: 134, upToMonths: 108 },
  { size: 140, upToMonths: 120 },
  { size: 146, upToMonths: 132 },
  { size: 152, upToMonths: 144 },
  { size: 158, upToMonths: 156 },
  { size: 164, upToMonths: 168 },
  { size: 170, upToMonths: 180 },
  { size: 176, upToMonths: 192 },
];

export const isChildSize = (n: unknown): n is number => typeof n === 'number' && CHILD_SIZES.some((s) => s.size === n);

/** Wärmeklasse eines Teils: 1 leicht, 2 mittel, 3 warm, 4 sehr warm. */
export type Warmth = 1 | 2 | 3 | 4;

export function warmthLabel(w: Warmth): string {
  return w === 1 ? t('leicht') : w === 2 ? t('mittel') : w === 3 ? t('warm') : t('sehr warm');
}

/** Wo das Teil am Körper sitzt (für Übersicht und spätere Empfehlungen). */
export type ChildSlot = 'base' | 'top' | 'bottom' | 'onepiece' | 'outer' | 'head' | 'feet' | 'hands' | 'sleep' | 'extra';

export const CHILD_KINDS = [
  'body_short',
  'body_long',
  'romper',
  'shirt',
  'longsleeve',
  'sweater',
  'cardigan',
  'pants',
  'tights',
  'shorts',
  'dress',
  'jacket',
  'winter_jacket',
  'overall',
  'rainwear',
  'hat_thin',
  'hat_warm',
  'sunhat',
  'socks',
  'shoes',
  'boots',
  'mittens',
  'scarf',
  'sleepsuit',
  'sleeping_bag',
  'swimwear',
] as const;
export type ChildItemKind = (typeof CHILD_KINDS)[number];

interface KindInfo {
  slot: ChildSlot;
  /** Übliche Wärmeklasse (Vorschlag beim Anlegen, änderbar). */
  warmth: Warmth;
  /** Ionicons-Name. */
  icon: string;
}

export const CHILD_KIND_INFO: Record<ChildItemKind, KindInfo> = {
  body_short: { slot: 'base', warmth: 1, icon: 'shirt-outline' },
  body_long: { slot: 'base', warmth: 2, icon: 'shirt-outline' },
  romper: { slot: 'onepiece', warmth: 2, icon: 'body-outline' },
  shirt: { slot: 'top', warmth: 1, icon: 'shirt-outline' },
  longsleeve: { slot: 'top', warmth: 2, icon: 'shirt-outline' },
  sweater: { slot: 'top', warmth: 3, icon: 'shirt-outline' },
  cardigan: { slot: 'top', warmth: 3, icon: 'shirt-outline' },
  pants: { slot: 'bottom', warmth: 2, icon: 'reorder-two-outline' },
  tights: { slot: 'bottom', warmth: 2, icon: 'reorder-two-outline' },
  shorts: { slot: 'bottom', warmth: 1, icon: 'reorder-two-outline' },
  dress: { slot: 'onepiece', warmth: 1, icon: 'body-outline' },
  jacket: { slot: 'outer', warmth: 3, icon: 'layers-outline' },
  winter_jacket: { slot: 'outer', warmth: 4, icon: 'snow-outline' },
  overall: { slot: 'outer', warmth: 4, icon: 'snow-outline' },
  rainwear: { slot: 'outer', warmth: 2, icon: 'rainy-outline' },
  hat_thin: { slot: 'head', warmth: 1, icon: 'ellipse-outline' },
  hat_warm: { slot: 'head', warmth: 3, icon: 'ellipse-outline' },
  sunhat: { slot: 'head', warmth: 1, icon: 'sunny-outline' },
  socks: { slot: 'feet', warmth: 2, icon: 'footsteps-outline' },
  shoes: { slot: 'feet', warmth: 2, icon: 'footsteps-outline' },
  boots: { slot: 'feet', warmth: 4, icon: 'footsteps-outline' },
  mittens: { slot: 'hands', warmth: 3, icon: 'hand-left-outline' },
  scarf: { slot: 'extra', warmth: 2, icon: 'remove-outline' },
  sleepsuit: { slot: 'sleep', warmth: 2, icon: 'moon-outline' },
  sleeping_bag: { slot: 'sleep', warmth: 2, icon: 'moon-outline' },
  swimwear: { slot: 'extra', warmth: 1, icon: 'water-outline' },
};

export function childKindLabel(kind: ChildItemKind, count = 2): string {
  switch (kind) {
    case 'body_short':
      return tp(count, 'Kurzarmbody', 'Kurzarmbodys');
    case 'body_long':
      return tp(count, 'Langarmbody', 'Langarmbodys');
    case 'romper':
      return t('Strampler');
    case 'shirt':
      return tp(count, 'T-Shirt', 'T-Shirts');
    case 'longsleeve':
      return tp(count, 'Langarmshirt', 'Langarmshirts');
    case 'sweater':
      return t('Pullover');
    case 'cardigan':
      return tp(count, 'Strickjacke', 'Strickjacken');
    case 'pants':
      return tp(count, 'Hose', 'Hosen');
    case 'tights':
      return tp(count, 'Strumpfhose', 'Strumpfhosen');
    case 'shorts':
      return tp(count, 'Kurze Hose', 'Kurze Hosen');
    case 'dress':
      return tp(count, 'Kleid', 'Kleider');
    case 'jacket':
      return tp(count, 'Übergangsjacke', 'Übergangsjacken');
    case 'winter_jacket':
      return tp(count, 'Winterjacke', 'Winterjacken');
    case 'overall':
      return tp(count, 'Schneeanzug', 'Schneeanzüge');
    case 'rainwear':
      return t('Regensachen');
    case 'hat_thin':
      return tp(count, 'Dünne Mütze', 'Dünne Mützen');
    case 'hat_warm':
      return tp(count, 'Warme Mütze', 'Warme Mützen');
    case 'sunhat':
      return tp(count, 'Sonnenhut', 'Sonnenhüte');
    case 'socks':
      return t('Paar Socken');
    case 'shoes':
      return t('Paar Schuhe');
    case 'boots':
      return t('Paar Winterstiefel');
    case 'mittens':
      return t('Paar Handschuhe');
    case 'scarf':
      return tp(count, 'Halstuch oder Schal', 'Halstücher und Schals');
    case 'sleepsuit':
      return tp(count, 'Schlafanzug', 'Schlafanzüge');
    case 'sleeping_bag':
      return tp(count, 'Schlafsack', 'Schlafsäcke');
    case 'swimwear':
      return t('Badesachen');
  }
}

/** Name der Art ohne Anzahl (Auswahl-Chips): „Socken“ statt „Paar Socken“. */
export function childKindName(kind: ChildItemKind): string {
  if (kind === 'socks') return t('Socken');
  if (kind === 'shoes') return t('Schuhe');
  if (kind === 'boots') return t('Winterstiefel');
  if (kind === 'mittens') return t('Handschuhe');
  const name = childKindLabel(kind, 1);
  return name.charAt(0).toLocaleUpperCase(locale()) + name.slice(1);
}

export interface ChildProfile {
  id: string;
  name: string;
  /** Geburtstag (YYYY-MM-DD). */
  birth: string;
  /** Aktuelle Größe; die Eltern bestätigen sie, die App schlägt nur vor. */
  size: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface ChildItem {
  id: string;
  childId: string;
  kind: ChildItemKind;
  size: number;
  warmth: Warmth;
  /** Nur Schlafsäcke: TOG-Wert laut Etikett. */
  tog?: number;
  count: number;
  /** Freie Notiz, z. B. „von Oma, blau“. */
  label?: string;
  /** Aussortiert (zu klein, weitergegeben): zählt nicht mehr zum Bestand, bleibt aber sichtbar. */
  archivedAt?: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface FamilyDoc {
  v: 1;
  children: ChildProfile[];
  items: ChildItem[];
}

export const EMPTY_FAMILY: FamilyDoc = { v: 1, children: [], items: [] };

export const CHILD_LIMITS = {
  nameMax: 24,
  labelMax: 60,
  countMax: 30,
  /** Technische Obergrenzen des Dokuments (inkl. Aussortiertem und Lösch-Vermerken). */
  docChildren: 16,
  docItems: 3000,
  docBytes: 600_000,
} as const;

const ID = /^[\w-]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const stamp = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const clean = (v: unknown, max: number): string =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/** Geburtstag gültig und nicht in der Zukunft bzw. älter als 17 Jahre? */
export function isValidBirth(birth: string, today: string): boolean {
  if (!DATE.test(birth) || Number.isNaN(Date.parse(`${birth}T00:00:00Z`))) return false;
  if (new Date(`${birth}T00:00:00Z`).toISOString().slice(0, 10) !== birth) return false;
  return birth <= today && ageMonths(birth, today) < 17 * 12;
}

function cleanChild(raw: unknown): ChildProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = clean(r.name, CHILD_LIMITS.nameMax);
  if (typeof r.id !== 'string' || !ID.test(r.id) || typeof r.birth !== 'string' || !DATE.test(r.birth) || !stamp(r.updatedAt)) return null;
  const deletedAt = stamp(r.deletedAt);
  if (!name && !deletedAt) return null;
  return { id: r.id, name, birth: r.birth, size: isChildSize(r.size) ? r.size : 62, updatedAt: stamp(r.updatedAt), ...(deletedAt ? { deletedAt } : {}) };
}

function cleanItem(raw: unknown): ChildItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID.test(r.id) || typeof r.childId !== 'string' || !ID.test(r.childId) || !stamp(r.updatedAt)) return null;
  if (!CHILD_KINDS.includes(r.kind as ChildItemKind) || !isChildSize(r.size)) return null;
  const kind = r.kind as ChildItemKind;
  const warmth = r.warmth === 1 || r.warmth === 2 || r.warmth === 3 || r.warmth === 4 ? r.warmth : CHILD_KIND_INFO[kind].warmth;
  const count = typeof r.count === 'number' && Number.isFinite(r.count) ? Math.min(CHILD_LIMITS.countMax, Math.max(1, Math.round(r.count))) : 1;
  const tog = kind === 'sleeping_bag' && typeof r.tog === 'number' && r.tog >= 0.2 && r.tog <= 4 ? Math.round(r.tog * 10) / 10 : undefined;
  const label = clean(r.label, CHILD_LIMITS.labelMax);
  const archivedAt = stamp(r.archivedAt);
  const deletedAt = stamp(r.deletedAt);
  return {
    id: r.id,
    childId: r.childId,
    kind,
    size: r.size,
    warmth,
    ...(tog != null ? { tog } : {}),
    count,
    ...(label ? { label } : {}),
    ...(archivedAt ? { archivedAt } : {}),
    updatedAt: stamp(r.updatedAt),
    ...(deletedAt ? { deletedAt } : {}),
  };
}

/** Dokument prüfen (vom Server, vom anderen Handy): Unbekanntes fällt weg, je ID nur ein Eintrag. */
export function sanitizeFamilyDoc(raw: unknown): FamilyDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.children) || !Array.isArray(r.items)) return null;
  const unique = <T extends { id: string }>(list: (T | null)[], max: number): T[] => {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const x of list) {
      if (!x || seen.has(x.id) || out.length >= max) continue;
      seen.add(x.id);
      out.push(x);
    }
    return out;
  };
  const children = unique(r.children.map(cleanChild), CHILD_LIMITS.docChildren);
  const ids = new Set(children.map((c) => c.id));
  const items = unique(r.items.map(cleanItem), CHILD_LIMITS.docItems).filter((i) => ids.has(i.childId));
  return { v: 1, children, items };
}

/** Zwei Stände zusammenführen: je Eintrag gewinnt der neuere; bei Gleichstand der gelöschte. */
export function mergeFamilyDocs(a: FamilyDoc, b: FamilyDoc): FamilyDoc {
  const merge = <T extends { id: string; updatedAt: number; deletedAt?: number }>(x: T[], y: T[]): T[] => {
    const out = new Map<string, T>();
    for (const e of [...x, ...y]) {
      const have = out.get(e.id);
      if (!have || e.updatedAt > have.updatedAt || (e.updatedAt === have.updatedAt && !!e.deletedAt && !have.deletedAt)) out.set(e.id, e);
    }
    return [...out.values()];
  };
  const children = merge(a.children, b.children);
  const ids = new Set(children.map((c) => c.id));
  return { v: 1, children, items: merge(a.items, b.items).filter((i) => ids.has(i.childId)) };
}

export const sameFamilyDoc = (a: FamilyDoc, b: FamilyDoc) => JSON.stringify(sortDoc(a)) === JSON.stringify(sortDoc(b));
const sortDoc = (d: FamilyDoc) => ({ children: [...d.children].sort((x, y) => x.id.localeCompare(y.id)), items: [...d.items].sort((x, y) => x.id.localeCompare(y.id)) });

export const activeChildren = (doc: FamilyDoc): ChildProfile[] => doc.children.filter((c) => !c.deletedAt).sort((a, b) => a.birth.localeCompare(b.birth));
/** Alle Teile eines Kindes (ohne Gelöschtes). */
export const childItems = (doc: FamilyDoc, childId: string): ChildItem[] => doc.items.filter((i) => i.childId === childId && !i.deletedAt);
/** Bestand eines Kindes (ohne Aussortiertes). */
export const childStock = (doc: FamilyDoc, childId: string): ChildItem[] => childItems(doc, childId).filter((i) => !i.archivedAt);
export const pieceCount = (items: ChildItem[]): number => items.reduce((n, i) => n + i.count, 0);

/** Passt das Dokument zur Stufe? Zu viele Kinder oder zu viele Teile je Kind → Grund. */
export function familyLimitProblem(doc: FamilyDoc, maxChildren: number): 'children' | 'items' | null {
  const kids = activeChildren(doc);
  if (kids.length > maxChildren) return 'children';
  return kids.some((c) => pieceCount(childStock(doc, c.id)) > FAMILY.itemsPerChild) ? 'items' : null;
}

// ---------------------------------------------------------------------------
// Alter und Größe

const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

export const ageDays = (birth: string, today: string): number => Math.max(0, Math.round((utc(today) - utc(birth)) / 86_400_000));

/** Vollendete Lebensmonate. */
export function ageMonths(birth: string, today: string): number {
  const months = (Number(today.slice(0, 4)) - Number(birth.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(birth.slice(5, 7)) - (Number(today.slice(8, 10)) < Number(birth.slice(8, 10)) ? 1 : 0);
  return Math.max(0, months);
}

/** „3 Wochen“, „7 Monate“, „2 Jahre“, ab 2 Jahren mit Monaten nur im ersten Halbjahr nicht nötig. */
export function ageLabel(birth: string, today: string): string {
  const days = ageDays(birth, today);
  const months = ageMonths(birth, today);
  if (months < 1) return days < 7 ? tp(days, '{count} Tag', '{count} Tage') : tp(Math.floor(days / 7), '{count} Woche', '{count} Wochen');
  if (months < 24) return tp(months, '{count} Monat', '{count} Monate');
  return tp(Math.floor(months / 12), '{count} Jahr', '{count} Jahre');
}

/** Unter einem Jahr: Baby (nur dann nennt die App das Wort). */
export const isBaby = (birth: string, today: string): boolean => ageMonths(birth, today) < 12;

/** Übliche Größe in diesem Alter (Richtwert aus der Größentabelle). */
export function expectedSize(months: number): number {
  return (CHILD_SIZES.find((s) => months < s.upToMonths) ?? CHILD_SIZES[CHILD_SIZES.length - 1]).size;
}

export function nextSize(size: number): number | null {
  const i = CHILD_SIZES.findIndex((s) => s.size === size);
  return i >= 0 && i < CHILD_SIZES.length - 1 ? CHILD_SIZES[i + 1].size : null;
}

// ---------------------------------------------------------------------------
// Mitwachsen

export type ChildSeason = 'cold' | 'warm';
/** Oktober bis März: kalte Jahreszeit. */
export const childSeason = (today: string): ChildSeason => (Number(today.slice(5, 7)) >= 10 || Number(today.slice(5, 7)) <= 3 ? 'cold' : 'warm');

/**
 * Grundausstattung als Orientierung (keine Vorschrift): wie viele Teile einer Art in einer Größe üblich sind,
 * damit eine Woche ohne tägliches Waschen klappt. Mehrere Arten in einer Zeile zählen zusammen.
 */
export interface BasicNeed {
  kinds: ChildItemKind[];
  want: number;
}

export function basicsFor(size: number, season: ChildSeason): BasicNeed[] {
  const baby = size <= 74;
  const cold = season === 'cold';
  const list: BasicNeed[] = baby
    ? [
        { kinds: cold ? ['body_long'] : ['body_short', 'body_long'], want: 6 },
        { kinds: ['romper', 'pants', 'tights'], want: 5 },
        { kinds: ['sweater', 'cardigan', 'longsleeve'], want: cold ? 3 : 2 },
        { kinds: ['sleepsuit'], want: 3 },
        { kinds: ['sleeping_bag'], want: 1 },
        { kinds: ['socks'], want: 4 },
      ]
    : [
        { kinds: cold ? ['longsleeve'] : ['shirt', 'longsleeve'], want: 6 },
        { kinds: cold ? ['pants', 'tights'] : ['pants', 'shorts', 'dress'], want: 5 },
        { kinds: ['sweater', 'cardigan'], want: cold ? 3 : 2 },
        { kinds: ['sleepsuit'], want: 3 },
        { kinds: ['socks'], want: 7 },
        { kinds: ['shoes'], want: 1 },
        { kinds: ['rainwear'], want: 1 },
      ];
  if (cold) {
    list.push({ kinds: baby ? ['overall', 'winter_jacket'] : ['winter_jacket', 'overall'], want: 1 }, { kinds: ['hat_warm'], want: 1 });
    if (!baby) list.push({ kinds: ['mittens'], want: 1 }, { kinds: ['boots'], want: 1 });
  } else {
    list.push({ kinds: ['jacket'], want: 1 }, { kinds: ['sunhat'], want: 1 });
  }
  return list;
}

export interface NeedGap {
  kinds: ChildItemKind[];
  have: number;
  want: number;
}

/** Was in einer Größe zur Grundausstattung fehlt. */
export function gapsFor(stock: ChildItem[], size: number, season: ChildSeason): NeedGap[] {
  const inSize = stock.filter((i) => i.size === size);
  return basicsFor(size, season)
    .map((n) => ({ kinds: n.kinds, want: n.want, have: pieceCount(inSize.filter((i) => n.kinds.includes(i.kind))) }))
    .filter((g) => g.have < g.want);
}

export interface GrowthCheck {
  /** Laut Alter wäre eine größere Größe üblich: nachfragen, ob die aktuelle noch passt. */
  suggestSize: number | null;
  /** Teile im Bestand, die kleiner sind als die aktuelle Größe. */
  outgrown: ChildItem[];
  /** Nächste Größe, sobald sie in Sicht ist (in den nächsten etwa zwei Monaten üblich), mit dem, was dafür fehlt. */
  upcoming: { size: number; gaps: NeedGap[]; have: number } | null;
  /** Was in der aktuellen Größe fehlt. */
  gaps: NeedGap[];
}

/** „Mitwachsen“: zu klein Gewordenes, die nächste Größe und Lücken in der Grundausstattung. */
export function growthCheck(child: ChildProfile, stock: ChildItem[], today: string): GrowthCheck {
  const months = ageMonths(child.birth, today);
  const usual = expectedSize(months);
  const season = childSeason(today);
  const next = nextSize(child.size);
  const bound = CHILD_SIZES.find((s) => s.size === child.size)?.upToMonths ?? 0;
  // Vorausschauen: Bei Babys wechselt die Größe alle paar Wochen, später seltener.
  const lookAhead = months < 12 ? 1 : 2;
  const soon = next != null && months + lookAhead >= bound;
  // Jahreszeit der nächsten Größe: in zwei Monaten kann es schon die andere sein.
  const then = new Date(utc(today) + lookAhead * 30 * 86_400_000).toISOString().slice(0, 10);
  return {
    suggestSize: usual > child.size ? usual : null,
    outgrown: stock.filter((i) => i.size < child.size),
    upcoming: soon && next != null ? { size: next, gaps: gapsFor(stock, next, childSeason(then)), have: pieceCount(stock.filter((i) => i.size === next)) } : null,
    gaps: gapsFor(stock, child.size, season),
  };
}

/** „2 von 6 Langarmbodys“ als Text für eine Lücke: nennt die erste Art, bei mehreren „oder“. */
export function gapLabel(g: NeedGap): string {
  const missing = g.want - g.have;
  const names = g.kinds.slice(0, 2).map((k) => childKindLabel(k, missing));
  return names.length > 1 ? t('{count} × {a} oder {b}', { count: missing, a: names[0], b: names[1] }) : t('{count} × {a}', { count: missing, a: names[0] });
}

// ---------------------------------------------------------------------------
// Familien-Koffer

export interface PackRow {
  kinds: ChildItemKind[];
  need: number;
  /** Davon im Bestand in der aktuellen Größe. */
  have: number;
}

/**
 * Packliste für ein Kind: Stückzahlen nach Reisedauer und Wetter am Ziel (ohne KI). Ab einer Woche wird mit
 * einmal Waschen gerechnet. `have` zeigt, was davon in der aktuellen Größe im Bestand ist.
 */
export function childPackList(child: ChildProfile, stock: ChildItem[], trip: { days: number; minTemp: number | null; maxTemp: number | null; rain: boolean }, today: string): PackRow[] {
  const days = Math.max(1, Math.round(trip.days));
  const wear = Math.min(days, 7);
  const baby = child.size <= 74;
  const max = trip.maxTemp ?? (childSeason(today) === 'cold' ? 8 : 22);
  const min = trip.minTemp ?? max - 8;
  const cold = max < 12;
  const mild = !cold && max < 20;
  const rows: { kinds: ChildItemKind[]; need: number }[] = [];
  // Babys brauchen mehr Wechsel (Spucken, Windel): zwei je Tag.
  if (baby) rows.push({ kinds: cold || mild ? ['body_long', 'body_short'] : ['body_short', 'body_long'], need: Math.min(14, wear * 2) }, { kinds: ['romper', 'pants', 'tights'], need: Math.min(10, wear + 2) });
  else rows.push({ kinds: cold ? ['longsleeve', 'shirt'] : ['shirt', 'longsleeve'], need: wear + 1 }, { kinds: cold || mild ? ['pants', 'tights'] : ['shorts', 'pants', 'dress'], need: Math.ceil(wear / 2) + 1 });
  rows.push({ kinds: ['sweater', 'cardigan'], need: cold ? Math.ceil(wear / 3) + 1 : 1 });
  rows.push({ kinds: ['socks'], need: baby ? Math.ceil(wear / 2) + 1 : wear + 1 });
  rows.push({ kinds: ['sleepsuit'], need: Math.ceil(wear / 3) + (baby ? 1 : 0) });
  if (baby) rows.push({ kinds: ['sleeping_bag'], need: 1 });
  if (cold) rows.push({ kinds: baby ? ['overall', 'winter_jacket'] : ['winter_jacket', 'overall'], need: 1 }, { kinds: ['hat_warm'], need: 1 });
  else if (mild || min < 12) rows.push({ kinds: ['jacket'], need: 1 }, { kinds: ['hat_thin'], need: 1 });
  if (cold && !baby) rows.push({ kinds: ['mittens'], need: 1 }, { kinds: ['boots'], need: 1 });
  if (!baby) rows.push({ kinds: ['shoes'], need: 1 });
  if (max >= 20) rows.push({ kinds: ['sunhat'], need: 1 });
  if (max >= 25) rows.push({ kinds: ['swimwear'], need: 1 });
  if (trip.rain && !baby) rows.push({ kinds: ['rainwear'], need: 1 });
  const inSize = stock.filter((i) => i.size === child.size);
  return rows.map((r) => ({ ...r, have: Math.min(r.need, pieceCount(inSize.filter((i) => r.kinds.includes(i.kind)))) }));
}

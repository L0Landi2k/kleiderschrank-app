import { t } from '../i18n';
import { ageMonths, CHILD_KIND_INFO, type ChildItem, type ChildItemKind, type ChildProfile } from './children';

/**
 * Baby-Modus: Was zieht das Baby jetzt an? Feste Regeln statt KI, jede Zeile mit Grund.
 *
 * ENTWURF: Die Tabellen entsprechen dem Fragenkatalog an die Kinderärztin (Schlafen nach Raumtemperatur, draußen nach
 * gefühlter Temperatur, Trage/Kinderwagen/Autositz, Hitze, Kälte). Bis zur fachlichen Prüfung bleibt die Funktion auf
 * dem Server ausgeschaltet (`BABY_ENABLED`); Korrekturen der Ärztin werden hier in den Tabellen eingetragen.
 * Die App gibt keine medizinischen Ratschläge: keine Empfehlung bei Frühgeborenen, Fieber oder Krankheit.
 */

/** Die Regeln gelten im ersten Lebensjahr. */
export const BABY_MAX_MONTHS = 12;
export const isBabyAge = (child: Pick<ChildProfile, 'birth'>, today: string) => ageMonths(child.birth, today) < BABY_MAX_MONTHS;

export type BabySituation = 'sleep' | 'outside';
export type BabyTransport = 'stroller' | 'carrier' | 'carseat';

export interface BabyInput {
  situation: BabySituation;
  /** Schlafen: Raumtemperatur; draußen: gefühlte Temperatur (°C). */
  temp: number;
  transport?: BabyTransport;
  /** Frühgeboren, Fieber oder krank: keine Empfehlung. */
  special?: boolean;
}

export interface BabyLine {
  /** Arten, die passen (die erste ist die bevorzugte). */
  kinds: ChildItemKind[];
  /** Schlafsack: gewünschter TOG-Wert. */
  tog?: number;
  /** Teil aus dem Bestand in der aktuellen Größe, falls vorhanden. */
  item: ChildItem | null;
  /** Hat das Kind einen Schlafsack, aber mit anderem TOG-Wert? */
  otherTog?: number;
}

export interface BabyAdvice {
  blocked: boolean;
  /** Ein Satz, worauf die Empfehlung beruht („weil du 20 °C im Zimmer angegeben hast“). */
  reason: string;
  lines: BabyLine[];
  /** Feste Hinweise zur Situation (z. B. „keine Mütze im Bett“). */
  notes: string[];
  /** Warnstufe statt bloßer Empfehlung (große Hitze, strenge Kälte). */
  warning?: string;
  /** Prüfhinweis an jeder Empfehlung. */
  check: string;
}

interface Row {
  /** Gilt ab dieser Temperatur (einschließlich), gerundet auf ganze Grad. */
  from: number;
  layers: { kinds: ChildItemKind[]; tog?: number }[];
}

/** Schlafen nach Raumtemperatur (Schlafsack + darunter). */
const SLEEP_ROWS: Row[] = [
  { from: 25, layers: [{ kinds: ['sleeping_bag'], tog: 0.5 }, { kinds: ['body_short'] }] },
  { from: 22, layers: [{ kinds: ['sleeping_bag'], tog: 1 }, { kinds: ['body_short'] }] },
  { from: 18, layers: [{ kinds: ['sleeping_bag'], tog: 1 }, { kinds: ['sleepsuit', 'body_long'] }] },
  { from: 15, layers: [{ kinds: ['sleeping_bag'], tog: 2.5 }, { kinds: ['body_long'] }, { kinds: ['sleepsuit'] }] },
  { from: -99, layers: [{ kinds: ['sleeping_bag'], tog: 3.5 }, { kinds: ['body_long'] }, { kinds: ['sleepsuit'] }] },
];
/** 18 bis 21 °C mit dem wärmeren Schlafsack: dann nur ein Body darunter. */
const SLEEP_MILD_WARM_BAG: Row['layers'] = [{ kinds: ['sleeping_bag'], tog: 2.5 }, { kinds: ['body_short', 'body_long'] }];

/** Draußen nach gefühlter Temperatur (Baby im Kinderwagen, das sich nicht selbst bewegt). */
const OUTSIDE_ROWS: Row[] = [
  { from: 27, layers: [{ kinds: ['body_short'] }, { kinds: ['sunhat'] }] },
  { from: 21, layers: [{ kinds: ['body_short'] }, { kinds: ['pants', 'romper', 'shorts'] }, { kinds: ['sunhat'] }] },
  { from: 16, layers: [{ kinds: ['body_long'] }, { kinds: ['pants', 'romper', 'tights'] }, { kinds: ['jacket', 'cardigan'] }] },
  { from: 10, layers: [{ kinds: ['body_long', 'body_short'] }, { kinds: ['sweater', 'cardigan', 'longsleeve'] }, { kinds: ['pants', 'romper', 'tights'] }, { kinds: ['jacket'] }, { kinds: ['hat_thin', 'hat_warm'] }] },
  { from: 3, layers: [{ kinds: ['body_long'] }, { kinds: ['sweater', 'cardigan'] }, { kinds: ['pants', 'romper', 'tights'] }, { kinds: ['overall', 'winter_jacket'] }, { kinds: ['hat_warm'] }, { kinds: ['socks'] }] },
  { from: -99, layers: [{ kinds: ['body_long'] }, { kinds: ['sweater', 'cardigan'] }, { kinds: ['pants', 'romper', 'tights'] }, { kinds: ['overall', 'winter_jacket'] }, { kinds: ['hat_warm'] }, { kinds: ['socks'] }, { kinds: ['mittens'] }] },
];

export const BABY_LIMITS = {
  /** Ideale Raumtemperatur zum Schlafen. */
  roomIdeal: [16, 18] as const,
  /** Ab hier Hinweis: Mittagszeit drinnen oder im Schatten. */
  heatWarn: 30,
  /** Darunter Hinweis: Aufenthalte kurz halten. */
  coldWarn: -10,
  sleepRange: [12, 30] as const,
  outsideRange: [-20, 40] as const,
} as const;

/** Woher die festen Regeln stammen (Anzeige unter der Empfehlung). */
export const BABY_SOURCES = [{ label: 'kindergesundheit-info.de (Bundesinstitut für Öffentliche Gesundheit)', url: 'https://www.kindergesundheit-info.de' }] as const;

export const babyCheckHint = () => t('Fühle zwischen den Schulterblättern: warm und trocken ist richtig, verschwitzt ist zu warm. Kalte Hände und Füße sagen nichts aus.');

const rowFor = (rows: Row[], temp: number) => rows.find((r) => Math.round(temp) >= r.from) ?? rows[rows.length - 1];

/** Passendes Teil aus dem Bestand: bevorzugte Art zuerst, beim Schlafsack der nächstliegende TOG-Wert. */
function pick(stock: ChildItem[], kinds: ChildItemKind[], tog?: number): BabyLine {
  for (const kind of kinds) {
    const have = stock.filter((i) => i.kind === kind);
    if (!have.length) continue;
    if (tog == null) return { kinds, item: have[0] };
    const exact = have.find((i) => i.tog === tog);
    if (exact) return { kinds, tog, item: exact };
    // Ohne TOG-Angabe am Teil lässt sich nichts prüfen: zeigen, aber als „anderer/unbekannter Wert“ kennzeichnen.
    const known = have.filter((i) => i.tog != null).sort((a, b) => Math.abs(a.tog! - tog) - Math.abs(b.tog! - tog))[0];
    return { kinds, tog, item: null, otherTog: known?.tog ?? 0 };
  }
  return { kinds, ...(tog != null ? { tog } : {}), item: null };
}

/**
 * Empfehlung aus dem Bestand des Kindes (nur Teile in der aktuellen Größe). Liefert immer die Regel selbst;
 * `item` sagt, ob ein passendes Teil da ist. Erfindet nichts: Fehlt etwas, steht es als fehlend da.
 */
export function babyAdvice(child: Pick<ChildProfile, 'size'>, stock: ChildItem[], input: BabyInput): BabyAdvice {
  const check = babyCheckHint();
  if (input.special) {
    return { blocked: true, reason: t('Bei Frühgeborenen, Fieber oder Krankheit gelten andere Regeln. Bitte frag eure Kinderärztin oder Hebamme.'), lines: [], notes: [], check };
  }
  const inSize = stock.filter((i) => i.size === child.size && !i.archivedAt && !i.deletedAt);
  const temp = Math.round(input.temp);
  const notes: string[] = [];
  let warning: string | undefined;

  if (input.situation === 'sleep') {
    let layers = rowFor(SLEEP_ROWS, temp).layers;
    // 18 bis 21 °C: Wer nur den wärmeren Schlafsack hat, nimmt ihn mit weniger darunter.
    if (temp >= 18 && temp <= 21 && !inSize.some((i) => i.kind === 'sleeping_bag' && i.tog === 1) && inSize.some((i) => i.kind === 'sleeping_bag' && i.tog === 2.5)) layers = SLEEP_MILD_WARM_BAG;
    notes.push(t('Schlafsack statt Decke, nie beides zusammen.'), t('Im Bett keine Mütze, kein Kissen, kein Fell und kein Nestchen.'));
    if (temp > BABY_LIMITS.roomIdeal[1]) notes.push(t('Ideal zum Schlafen sind {min} bis {max} °C im Zimmer.', { min: BABY_LIMITS.roomIdeal[0], max: BABY_LIMITS.roomIdeal[1] }));
    return { blocked: false, reason: t('Weil du {temp} °C im Zimmer angegeben hast.', { temp }), lines: layers.map((l) => pick(inSize, l.kinds, l.tog)), notes, check };
  }

  const transport = input.transport ?? 'stroller';
  let layers = rowFor(OUTSIDE_ROWS, temp).layers;
  const thick = (k: ChildItemKind) => k === 'overall' || k === 'winter_jacket';
  const outer = (k: ChildItemKind) => CHILD_KIND_INFO[k].slot === 'outer';
  if (transport === 'carrier') {
    // Die Trage zählt als eine Schicht: die äußerste Schicht fällt weg.
    const drop = layers.findIndex((l) => l.kinds.some(outer));
    const mid = layers.findIndex((l) => l.kinds.includes('sweater'));
    const index = drop >= 0 ? drop : mid;
    if (index >= 0) layers = layers.filter((_, i) => i !== index);
    notes.push(t('Die Trage zählt als eine Schicht, deshalb eine Schicht weniger. Kopf, Hände und Füße schauen heraus und brauchen bei Kälte eigenen Schutz.'));
  } else if (transport === 'carseat') {
    if (layers.some((l) => l.kinds.some(thick))) {
      layers = layers.filter((l) => !l.kinds.some(thick));
      notes.push(t('Im Autositz keine dicke Jacke unter dem Gurt: dünn anziehen und eine Decke über den Gurt legen.'));
    }
  } else {
    if (temp < 3) notes.push(t('Im Kinderwagen dazu einen Fußsack.'));
    else if (temp < 10) notes.push(t('Im Kinderwagen bei Wind zusätzlich Fußsack oder Decke.'));
    if (temp >= 21) notes.push(t('Den Kinderwagen bei Wärme nicht mit Tüchern abhängen, darunter staut sich die Hitze.'));
  }
  if (temp >= 21) notes.push(t('Im ersten Lebensjahr nicht in die direkte Sonne: Schatten suchen.'));
  if (temp >= 16 && temp < 21) notes.push(t('Bei Wind eine dünne Mütze.'));
  if (temp >= BABY_LIMITS.heatWarn) warning = t('Ab {temp} °C die Mittagszeit drinnen oder im Schatten verbringen.', { temp: BABY_LIMITS.heatWarn });
  if (temp < BABY_LIMITS.coldWarn) warning = t('Unter {temp} °C Aufenthalte draußen kurz halten.', { temp: BABY_LIMITS.coldWarn });
  return { blocked: false, reason: t('Weil du {temp} °C gefühlte Temperatur draußen angegeben hast.', { temp }), lines: layers.map((l) => pick(inSize, l.kinds)), notes, ...(warning ? { warning } : {}), check };
}

/** Beispiel-Bestand für die fachliche Prüfung (Demokonto): ein Baby mit üblichem Schrank in einer Größe. */
export function demoBabyItems(size: number): { kind: ChildItemKind; count: number; tog?: number }[] {
  void size;
  return [
    { kind: 'body_short', count: 5 },
    { kind: 'body_long', count: 6 },
    { kind: 'romper', count: 5 },
    { kind: 'pants', count: 3 },
    { kind: 'sweater', count: 2 },
    { kind: 'cardigan', count: 1 },
    { kind: 'jacket', count: 1 },
    { kind: 'overall', count: 1 },
    { kind: 'hat_thin', count: 1 },
    { kind: 'hat_warm', count: 1 },
    { kind: 'sunhat', count: 1 },
    { kind: 'socks', count: 5 },
    { kind: 'mittens', count: 1 },
    { kind: 'sleepsuit', count: 3 },
    { kind: 'sleeping_bag', count: 1, tog: 1 },
    { kind: 'sleeping_bag', count: 1, tog: 2.5 },
  ];
}

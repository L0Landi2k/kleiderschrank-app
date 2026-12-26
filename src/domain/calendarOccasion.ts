import { t as tr } from '../i18n';
import { isoDate } from './catalog';
import { normalizeTerm, resolveOccasion } from './occasions';
import type { CustomOccasion, Occasion, OccasionId } from './types';

/**
 * Kalender → Anlass (nur lesen, alles auf dem Gerät). Aus dem Titel eines Termins wird ein Anlass
 * abgeleitet („Hochzeit Lena“ → Festlich, „Dinner 19:30“ → Ausgehen). Eigene Anlässe gehen vor
 * („Brunch mit der Familie“ trifft den Termin „Brunch“). Geburtstagskalender, abgesagte und
 * vergangene Termine zählen nicht. Die App schlägt nur vor, sie wechselt nie selbst.
 */

export interface CalendarEventLite {
  title: string;
  /** Beginn in Ortszeit (ganztägig: Mitternacht des ersten Tags). */
  start: Date;
  /** Ende in Ortszeit (ganztägig: Mitternacht nach dem letzten Tag). */
  end: Date;
  allDay: boolean;
  /** Art des Kalenders; „birthdays“ = Geburtstage der Kontakte. */
  calendarKind?: 'birthdays' | 'other';
  /** Abgesagt bzw. abgelehnt. */
  declined?: boolean;
}

export interface CalendarMatch {
  occasion: OccasionId;
  /** Anzeigewort, z. B. „Hochzeit“ oder der Name des eigenen Anlasses. */
  keyword: string;
}

/**
 * Wie ein Begriff im Titel stehen muss: `word` = ganzes Wort, `prefix` = Wortanfang („Bürotag“),
 * `part` = irgendwo, auch in Zusammensetzungen („Teammeeting“, „Hochzeitsfeier“).
 */
type Mode = 'word' | 'prefix' | 'part';
/** Ohne `label` zeigt die App das Wort so, wie es im Termin steht („Weihnachtsfeier“) – braucht keine Übersetzung. */
type Keyword = [term: string, mode: Mode, label?: string];

/** `meal`: Essen, Geburtstag und Ähnliches – abends ist das Ausgehen, tagsüber Casual. */
type Group = Occasion | 'meal';

/** Kurzform für Begriffe ohne eigenes Anzeigewort. */
const words = (mode: Mode, ...terms: string[]): Keyword[] => terms.map((term) => [term, mode]);

/** Trauerfälle: zurückhaltend und förmlich. Im Kalender „Business“, beim eigenen Anlass zusätzlich gedeckte Farben. */
const MOURNING: Keyword[] = [
  ...words('part', 'beerdigung', 'trauerfeier', 'beisetzung', 'begrabnis', 'bestattung', 'urnenfeier', 'enterrement', 'funerale', 'begrafenis', 'pogrzeb'),
  ...words('word', 'funeral', 'trauergottesdienst', 'entierro', 'cenaze'),
];

/** Von oben nach unten geprüft: Genaueres zuerst („Hochzeitstag“ vor „Hochzeit“, „Kindergeburtstag“ vor „Geburtstag“). */
const KEYWORDS: [Group, Keyword[]][] = [
  ['business', MOURNING],
  ['date', [['hochzeitstag', 'part'], ['wedding anniversary', 'part'], ['candle light', 'part'], ['candlelight', 'part'], ['valentinstag', 'part']]],
  ['casual', words('part', 'kindergeburtstag', 'weihnachtsmarkt', 'christkindlmarkt', 'feierabendbier', 'biergarten', 'spieleabend', 'sommerfest', 'straßenfest', 'gartenparty', 'gartenfest', 'grillparty', 'garden party')],
  ['business', words('part', 'geschaftsessen', 'business lunch', 'business dinner', 'kundengesprach', 'verhandlung', 'vorstandssitzung', 'aufsichtsrat', 'gerichtstermin', 'assessment center')],
  ['business_casual', [...words('part', 'mitarbeitergesprach', 'jahresgesprach', 'jour fixe', 'teamevent', 'probearbeiten', 'schulung', 'seminar', 'fortbildung', 'weiterbildung', 'einschulung'), ['arbeitstag', 'part']]],
  [
    'festive',
    [
      ['hochzeit', 'part', tr('Hochzeit')],
      ['trauung', 'part', tr('Trauung')],
      ['wedding', 'part', tr('Hochzeit')],
      ['taufe', 'prefix', tr('Taufe')],
      ['gala', 'word', tr('Gala')],
      ['ball', 'word', tr('Ball')],
      ['abiball', 'part', tr('Abiball')],
      ['abschlussball', 'part', tr('Abschlussball')],
      ['abschlussfeier', 'part', tr('Abschlussfeier')],
      ['graduation', 'part', tr('Abschlussfeier')],
      ...words('part', 'standesamt', 'konfirmation', 'jugendweihe', 'verlobungsfeier', 'abiturfeier', 'abifeier', 'zeugnisverleihung', 'preisverleihung', 'polterabend', 'opernball'),
      ...words('part', 'kommunion', 'christening', 'mariage', 'matrimonio', 'bruiloft', 'casamento'),
      ...words('word', 'firmung', 'baptism', 'prom', 'boda', 'slub', 'dugun', 'galaabend', 'galadinner'),
    ],
  ],
  [
    'business',
    [
      ['vorstellungsgesprach', 'part', tr('Vorstellungsgespräch')],
      ['bewerbungsgesprach', 'part', tr('Vorstellungsgespräch')],
      ['interview', 'part', tr('Interview')],
      ['kundentermin', 'part', tr('Kundentermin')],
      ['prasentation', 'part', tr('Präsentation')],
      ['presentation', 'part', tr('Präsentation')],
      ['konferenz', 'part', tr('Konferenz')],
      ['conference', 'part', tr('Konferenz')],
      ['meeting', 'part', tr('Meeting')],
      ['pitch', 'word', tr('Pitch')],
      ...words('word', 'messe', 'notar', 'notartermin', 'vortrag', 'keynote', 'bewerbung', 'kongress', 'tagung', 'mulakat', 'trade fair'),
      ...words('part', 'entretien d', 'entrevista de trabajo', 'colloquio di lavoro', 'sollicitatiegesprek', 'rozmowa kwalifikacyjna'),
    ],
  ],
  [
    'business_casual',
    [
      ['buro', 'prefix', tr('Büro')],
      ['office', 'word', tr('Büro')],
      ['workshop', 'part', tr('Workshop')],
      ['teamtag', 'part', tr('Teamtag')],
    ],
  ],
  [
    'evening',
    [
      ['dinner', 'part', tr('Dinner')],
      ['abendessen', 'part', tr('Abendessen')],
      ['restaurant', 'part', tr('Restaurant')],
      ['theater', 'part', tr('Theater')],
      ['theatre', 'part', tr('Theater')],
      ['oper', 'word', tr('Oper')],
      ['opera', 'word', tr('Oper')],
      ['konzert', 'part', tr('Konzert')],
      ['concert', 'part', tr('Konzert')],
      ['party', 'part', tr('Party')],
      ...words('part', 'weihnachtsfeier', 'firmenfeier', 'betriebsfeier', 'jubilaum', 'silvester', 'heiligabend', 'vernissage', 'cocktail', 'clubnacht', 'musical', 'ballett', 'oktoberfest', 'geburtstagsfeier', 'abschiedsfeier', 'einweihungsfeier', 'jantar', 'kolacja'),
      ...words('word', 'bar', 'club', 'jga', 'feiern', 'weinprobe', 'comedy', 'kabarett', 'christmas eve', 'drinks'),
    ],
  ],
  [
    'date',
    [
      ['date', 'word', tr('Date')],
      ['jahrestag', 'part', tr('Jahrestag')],
      ['anniversary', 'part', tr('Jahrestag')],
    ],
  ],
  [
    'sporty',
    [
      ['sport', 'prefix', tr('Sport')],
      ['gym', 'word', tr('Gym')],
      ['fitness', 'part', tr('Fitness')],
      ['yoga', 'part', tr('Yoga')],
      ['pilates', 'part', tr('Pilates')],
      ['training', 'part', tr('Training')],
      ['workout', 'part', tr('Workout')],
      ...(['lauf', 'laufen', 'lauftreff', 'laufrunde', 'laufgruppe', 'laufkurs'] as const).map((w): Keyword => [w, 'word', tr('Laufen')]),
      ['joggen', 'prefix', tr('Joggen')],
      ...words('part', 'schwimm', 'tennis', 'wander', 'radtour', 'skifahren', 'skikurs', 'skitag', 'skitour', 'snowboard', 'kletter', 'boulder', 'marathon', 'badminton', 'volleyball', 'crossfit'),
      ...words('word', 'ski', 'padel', 'squash', 'spinning', 'zumba', 'reiten', 'reitstunde', 'golf', 'hiking', 'hike', 'swimming', 'running', 'cycling'),
    ],
  ],
  [
    'meal',
    [
      ...words('part', 'geburtstag', 'birthday', 'essen mit', 'essen gehen', 'essen bei'),
      ...words('word', 'italiener', 'grieche', 'sushi', 'pizza', 'pizzeria', 'tapas', 'steakhaus'),
    ],
  ],
  [
    'casual',
    [
      ...words('part', 'brunch', 'fruhstuck', 'mittagessen', 'museum', 'picknick', 'grillen', 'grillabend', 'flohmarkt', 'shopping', 'stadtbummel', 'ausstellung', 'elternabend', 'ausflug'),
      ...words('prefix', 'kaffee', 'kino'),
      ...words('word', 'cafe', 'zoo', 'lunch', 'coffee', 'cinema', 'movies', 'bbq'),
    ],
  ],
];

/**
 * Erledigungen rund um einen Anlass sagen nichts über die Kleidung: „Konzertkarten kaufen“,
 * „Hochzeitsgeschenk“, „Laufzeit Handyvertrag“, „Büromaterial bestellen“.
 */
const ERRAND = new RegExp(
  [
    '(^|[^a-z])(kaufen|besorgen|bestellen|abholen|zuruckschicken|zuruckgeben|umtauschen|uberweisen|bezahlen|kundigen|kundigung|anrufen|verlangern|reservieren|buchen|beantragen|absagen|schreiben|putzen|reparieren|rechnung|vertrag|vorverkauf|podcast|radio|livestream|steuererklarung|frist|deadline|buy|pick up|cancel|invoice|contract|tickets?)($|[^a-z])',
    'handyvertrag|mietvertrag|laufzeit|geschenk|partyservice|materialbestellung|(theater|konzert|opern|kino|ball)karten',
  ].join('|'),
);

/** Wendungen, in denen ein Stichwort etwas anderes heißt. */
const NOISE = /home[ -]?office|save the date|due date|release date/g;

/** „Excel Training“, „SAP-Training“: Weiterbildung im Büro, kein Sport. */
const OFFICE_TRAINING = /(excel|sap|powerpoint|software|online|vertriebs?|sales|compliance|sicherheits|fuhrungskrafte|onboarding|schulungs)[ -]*training|training (excel|sap|powerpoint|compliance)/;

/** Termine, die nichts über die eigene Kleidung sagen: Geburtstage anderer. */
const BIRTHDAY = /geburtstag von|hat geburtstag|['’]s birthday|birthday of|^🎂/i;

const LETTER = 'a-z0-9ß';

function hits(title: string, term: string, mode: Mode): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (mode === 'part') return title.includes(term);
  if (mode === 'prefix') return new RegExp(`(^|[^${LETTER}])${escaped}`).test(title);
  return new RegExp(`(^|[^${LETTER}])${escaped}($|[^${LETTER}])`).test(title);
}

/** Das Wort des Titels, in dem der Begriff steckt, in der Schreibweise der Nutzerin („Weihnachtsfeier“). */
function wordInTitle(raw: string, term: string): string {
  const first = term.split(' ')[0];
  return raw.split(/[\s,;:()|/!?]+/).find((w) => normalizeTerm(w).includes(first)) ?? raw;
}

/** Ab dieser Stunde ist ein Essen oder Geburtstag „Ausgehen“ statt „Casual“. */
const EVENING_FROM = 17;

/** Eingebauter Anlass zu einem Text (Termin-Titel oder Name eines eigenen Anlasses). `hour`: Beginn, falls bekannt. */
export function occasionForText(raw: string, hour: number | null = null): (CalendarMatch & { occasion: Occasion; mourning: boolean }) | null {
  const title = normalizeTerm(raw).replace(NOISE, ' ');
  if (!title.trim() || ERRAND.test(title)) return null;
  if (OFFICE_TRAINING.test(title)) return { occasion: 'business_casual', keyword: tr('Training'), mourning: false };
  for (const [group, list] of KEYWORDS) {
    for (const [term, mode, label] of list) {
      if (!hits(title, term, mode)) continue;
      const occasion = group === 'meal' ? (hour != null && hour >= EVENING_FROM ? 'evening' : 'casual') : group;
      return { occasion, keyword: label ?? wordInTitle(raw, term), mourning: list === MOURNING };
    }
  }
  return null;
}

/** Zu allgemein, um allein einen eigenen Anlass zu erkennen („Essen mit Kunden“ ist nicht jedes Essen). */
const GENERIC = new Set(
  'essen treffen abend abends termin tag party feier ausflug besuch arbeit meeting urlaub sport mittag morgen wochenende freunde freunden freundin familie kinder schule neuer neue mein meine dinner date geburtstag event kurs lunch work friends family'.split(' '),
);
const FILLER = new Set('mit der die das den dem und bei beim in im am an auf fur zu zum zur von vom the with and at for of a ein eine einer'.split(' '));

/** Trifft der Termin einen eigenen Anlass? 2 = ganzer Name, 1 = das prägende Wort („Brunch“ aus „Brunch mit der Familie“). */
function customHit(title: string, label: string): 0 | 1 | 2 {
  if (label.length < 3) return 0;
  if (hits(title, label, 'prefix')) return 2;
  // Kurzer Termin, langer Name: „Party“ trifft „Party im Büro“.
  if (title.length >= 4 && label.startsWith(title) && !/[a-z0-9ß]/.test(label.charAt(title.length))) return 2;
  const parts = label.split(/[^a-z0-9ß]+/).filter((w) => w.length >= 3 && !FILLER.has(w));
  if (parts.length > 1 && parts.every((w) => hits(title, w, 'word'))) return 2;
  const lead = parts.find((w) => !GENERIC.has(w));
  if (!lead || lead !== parts[0]) return 0;
  // Auch am Wortende: „Sonntagsbrunch“, „Familienbrunch“.
  return hits(title, lead, 'word') || (lead.length >= 5 && title.split(/[^a-z0-9ß]+/).some((w) => w.endsWith(lead))) ? 1 : 0;
}

/** Anlass zu einem Termin, oder null. Eigene Anlässe zuerst, der ganze Name vor dem prägenden Wort. */
export function occasionForEvent(ev: CalendarEventLite, customs: readonly CustomOccasion[] = []): CalendarMatch | null {
  if (ev.declined || ev.calendarKind === 'birthdays') return null;
  const raw = ev.title?.trim() ?? '';
  if (!raw || BIRTHDAY.test(raw)) return null;
  const title = normalizeTerm(raw);
  // Ganztägiger Geburtstag ist fast immer nur ein Merker, keine Einladung.
  if (ev.allDay && /geburtstag|birthday/.test(title) && !/feier|party/.test(title)) return null;
  if (!ERRAND.test(title)) {
    const ranked = customs.map((c) => ({ c, hit: customHit(title, normalizeTerm(c.label)) })).filter((x) => x.hit > 0);
    const best = ranked.find((x) => x.hit === 2) ?? ranked[0];
    if (best) return { occasion: best.c.id, keyword: best.c.label };
  }
  const match = occasionForText(raw, ev.allDay ? null : ev.start.getHours());
  return match && { occasion: match.occasion, keyword: match.keyword };
}

/**
 * Bestimmt der Termin wirklich, was man den ganzen Tag trägt? Yoga um 18 Uhr oder Kaffee um 15 Uhr machen aus einem
 * Arbeitstag keinen Sport- oder Freizeittag. Wochenende und ganztägige Termine zählen immer.
 */
function shapesDay(ev: CalendarEventLite, match: CalendarMatch): boolean {
  if (ev.allDay || ev.start.getDay() === 0 || ev.start.getDay() === 6) return true;
  return match.occasion !== 'sporty' && match.occasion !== 'casual';
}

export interface DayRules {
  /** Freizeit-Termine an Werktagen übergehen (Wochenplan und Vorabend-Hinweis, wo niemand vorher bestätigt). */
  wholeDayOnly?: boolean;
}

/** Wie formell ein Anlass ist (für „der wichtigste Termin des Tages“). */
function weight(id: OccasionId, customs: readonly CustomOccasion[]): number {
  const [lo, hi] = resolveOccasion(id, customs).formality;
  return hi * 10 + lo;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export interface DayPick extends CalendarMatch {
  /** Beginn (null bei ganztägigen Terminen). */
  start: Date | null;
}

/**
 * Anlass für heute: der formellste Termin, der heute stattfindet und noch nicht vorbei ist.
 * Bei Gleichstand gewinnt der frühere Termin.
 */
export function pickDayOccasion(events: readonly CalendarEventLite[], now: Date, customs: readonly CustomOccasion[] = [], rules: DayRules = {}): DayPick | null {
  const dayStart = startOfDay(now).getTime();
  const dayEnd = dayStart + 86_400_000;
  let best: { pick: DayPick; w: number; t: number } | null = null;
  for (const ev of events) {
    const s = ev.start.getTime();
    const e = ev.end.getTime();
    if (!(s < dayEnd && e > dayStart)) continue; // nicht heute
    if (e <= now.getTime()) continue; // schon vorbei
    const match = occasionForEvent(ev, customs);
    if (!match || (rules.wholeDayOnly && !shapesDay(ev, match))) continue;
    const w = weight(match.occasion, customs);
    if (!best || w > best.w || (w === best.w && s < best.t)) best = { pick: { ...match, start: ev.allDay ? null : ev.start }, w, t: s };
  }
  return best?.pick ?? null;
}

/** Tage (JJJJ-MM-TT), an denen ein Termin zählt: zeitlich am Tag des Beginns, ganztägig an jedem Tag. */
function eventDays(ev: CalendarEventLite): string[] {
  if (!ev.allDay) return [isoDate(ev.start)];
  const out: string[] = [];
  const d = startOfDay(ev.start);
  // Ganztägig: Ende ist Mitternacht danach (exklusiv); mindestens ein Tag.
  while (out.length === 0 || d.getTime() < ev.end.getTime()) {
    out.push(isoDate(d));
    d.setDate(d.getDate() + 1);
    if (out.length > 31) break;
  }
  return out;
}

export interface TripCalendarDay extends CalendarMatch {
  date: string;
}

/** Je Reisetag der formellste Termin mit Anlass (nur Tage mit Treffer). */
export function tripCalendarDays(events: readonly CalendarEventLite[], dates: readonly string[], customs: readonly CustomOccasion[] = [], rules: DayRules = {}): TripCalendarDay[] {
  const wanted = new Set(dates);
  const best = new Map<string, { day: TripCalendarDay; w: number; t: number }>();
  for (const ev of events) {
    const match = occasionForEvent(ev, customs);
    if (!match || (rules.wholeDayOnly && !shapesDay(ev, match))) continue;
    const w = weight(match.occasion, customs);
    const t = ev.start.getTime();
    for (const date of eventDays(ev)) {
      if (!wanted.has(date)) continue;
      const cur = best.get(date);
      if (!cur || w > cur.w || (w === cur.w && t < cur.t)) best.set(date, { day: { date, ...match }, w, t });
    }
  }
  return dates.filter((d) => best.has(d)).map((d) => best.get(d)!.day);
}

/** Feste Anlässe je Reisetag (Datum → Anlass) für `dayOccasions`. */
export function fixedTripOccasions(events: readonly CalendarEventLite[], dates: readonly string[], customs: readonly CustomOccasion[] = [], rules: DayRules = {}): Record<string, OccasionId> {
  return Object.fromEntries(tripCalendarDays(events, dates, customs, rules).map((d) => [d.date, d.occasion]));
}

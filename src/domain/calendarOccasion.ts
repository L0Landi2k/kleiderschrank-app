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
type Keyword = [term: string, mode: Mode, label: string];

const KEYWORDS: [Occasion, Keyword[]][] = [
  [
    'festive',
    [
      ['hochzeit', 'part', 'Hochzeit'],
      ['trauung', 'part', 'Trauung'],
      ['wedding', 'part', 'Hochzeit'],
      ['taufe', 'prefix', 'Taufe'],
      ['gala', 'prefix', 'Gala'],
      ['ball', 'word', 'Ball'],
      ['abiball', 'part', 'Abiball'],
      ['abschlussball', 'part', 'Abschlussball'],
      ['abschlussfeier', 'part', 'Abschlussfeier'],
      ['graduation', 'part', 'Abschlussfeier'],
    ],
  ],
  [
    'business',
    [
      ['vorstellungsgesprach', 'part', 'Vorstellungsgespräch'],
      ['bewerbungsgesprach', 'part', 'Vorstellungsgespräch'],
      ['interview', 'part', 'Interview'],
      ['kundentermin', 'part', 'Kundentermin'],
      ['prasentation', 'part', 'Präsentation'],
      ['presentation', 'part', 'Präsentation'],
      ['konferenz', 'part', 'Konferenz'],
      ['conference', 'part', 'Konferenz'],
      ['meeting', 'part', 'Meeting'],
      ['pitch', 'word', 'Pitch'],
    ],
  ],
  [
    'business_casual',
    [
      ['buro', 'prefix', 'Büro'],
      ['office', 'word', 'Büro'],
      ['workshop', 'part', 'Workshop'],
      ['teamtag', 'part', 'Teamtag'],
    ],
  ],
  [
    'evening',
    [
      ['dinner', 'part', 'Dinner'],
      ['abendessen', 'part', 'Abendessen'],
      ['restaurant', 'part', 'Restaurant'],
      ['theater', 'part', 'Theater'],
      ['theatre', 'part', 'Theater'],
      ['oper', 'word', 'Oper'],
      ['opera', 'word', 'Oper'],
      ['konzert', 'part', 'Konzert'],
      ['concert', 'part', 'Konzert'],
      ['party', 'part', 'Party'],
    ],
  ],
  [
    'date',
    [
      ['date', 'word', 'Date'],
      ['jahrestag', 'part', 'Jahrestag'],
      ['anniversary', 'part', 'Jahrestag'],
    ],
  ],
  [
    'sporty',
    [
      ['sport', 'prefix', 'Sport'],
      ['gym', 'word', 'Gym'],
      ['fitness', 'part', 'Fitness'],
      ['yoga', 'part', 'Yoga'],
      ['pilates', 'part', 'Pilates'],
      ['training', 'part', 'Training'],
      ['workout', 'part', 'Workout'],
      ['lauf', 'prefix', 'Laufen'],
      ['joggen', 'prefix', 'Joggen'],
    ],
  ],
];

/** Termine, die nichts über die eigene Kleidung sagen: Geburtstage anderer. */
const BIRTHDAY = /geburtstag von|hat geburtstag|['’]s birthday|birthday of|^🎂/i;

const LETTER = 'a-z0-9ß';

function hits(title: string, term: string, mode: Mode): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (mode === 'part') return title.includes(term);
  if (mode === 'prefix') return new RegExp(`(^|[^${LETTER}])${escaped}`).test(title);
  return new RegExp(`(^|[^${LETTER}])${escaped}($|[^${LETTER}])`).test(title);
}

/** Anlass zu einem Termin, oder null. Eigene Anlässe (nach Name) zuerst. */
export function occasionForEvent(ev: CalendarEventLite, customs: readonly CustomOccasion[] = []): CalendarMatch | null {
  if (ev.declined || ev.calendarKind === 'birthdays') return null;
  const raw = ev.title?.trim() ?? '';
  if (!raw || BIRTHDAY.test(raw)) return null;
  const title = normalizeTerm(raw);
  for (const c of customs) {
    const label = normalizeTerm(c.label);
    // Eigener Anlass „Brunch“ trifft „Brunch bei Mama“; „Brunch mit der Familie“ trifft den Termin „Brunch“.
    if (label.length >= 3 && (hits(title, label, 'prefix') || (title.length >= 4 && hits(label, title, 'prefix')))) return { occasion: c.id, keyword: c.label };
  }
  for (const [occasion, list] of KEYWORDS) {
    for (const [term, mode, label] of list) if (hits(title, term, mode)) return { occasion, keyword: label };
  }
  return null;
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
export function pickDayOccasion(events: readonly CalendarEventLite[], now: Date, customs: readonly CustomOccasion[] = []): DayPick | null {
  const dayStart = startOfDay(now).getTime();
  const dayEnd = dayStart + 86_400_000;
  let best: { pick: DayPick; w: number; t: number } | null = null;
  for (const ev of events) {
    const s = ev.start.getTime();
    const e = ev.end.getTime();
    if (!(s < dayEnd && e > dayStart)) continue; // nicht heute
    if (e <= now.getTime()) continue; // schon vorbei
    const match = occasionForEvent(ev, customs);
    if (!match) continue;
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
export function tripCalendarDays(events: readonly CalendarEventLite[], dates: readonly string[], customs: readonly CustomOccasion[] = []): TripCalendarDay[] {
  const wanted = new Set(dates);
  const best = new Map<string, { day: TripCalendarDay; w: number; t: number }>();
  for (const ev of events) {
    const match = occasionForEvent(ev, customs);
    if (!match) continue;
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
export function fixedTripOccasions(events: readonly CalendarEventLite[], dates: readonly string[], customs: readonly CustomOccasion[] = []): Record<string, OccasionId> {
  return Object.fromEntries(tripCalendarDays(events, dates, customs).map((d) => [d.date, d.occasion]));
}

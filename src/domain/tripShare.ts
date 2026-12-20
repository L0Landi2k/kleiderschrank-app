/**
 * Reise teilen → Koffer packen: Aus einem geteilten Link (Booking.com, Airbnb, Expedia …), einem
 * kopierten Buchungstext oder den schema.org-Daten einer Buchungsmail werden Ort, Anreise und
 * Abreise gelesen. Ohne KI, nur Mustersuche. Alles hier ist fremder Inhalt: Ergebnis immer über
 * `sanitizeTripDraft` bzw. `sanitizeTripPrefill`, und die Nutzerin bestätigt im Reise-Formular.
 *
 * Läuft in der App und auf dem Server (Bestellmail-Weg), deshalb ohne React/Expo und ohne Texte.
 */

/** Ein Ort der Reise; `from` = ab diesem Tag dort (fehlt beim ersten Ort). */
export interface TripPlaceDraft {
  name: string;
  country?: string;
  lat?: number;
  lon?: number;
  from?: string;
}

export interface TripDraft {
  places: TripPlaceDraft[];
  start?: string;
  end?: string;
  /** Anbieter für die Anzeige („Booking.com“). */
  source?: string;
}

/** Höchstzahl Orte aus einer Buchung (wie `MAX_STOPS` + Start). */
const MAX_PLACES = 4;
/** Längste Reise, die wir aus einer Buchung übernehmen (längere sind eher Fehler beim Lesen). */
const MAX_SPAN_DAYS = 60;
/** Wie weit in der Zukunft eine Reise liegen darf. */
const MAX_AHEAD_DAYS = 550;

// ── Anbieter ───────────────────────────────────────────────────────────────────

const TRAVEL_HOSTS: readonly [RegExp, string][] = [
  [/(^|\.)booking\.com$/, 'Booking.com'],
  [/(^|\.)airbnb\.[a-z.]+$|(^|\.)abnb\.me$|(^|\.)airbnb\.app\.link$/, 'Airbnb'],
  [/(^|\.)expedia\.[a-z.]+$|(^|\.)expe\.app\.link$/, 'Expedia'],
  [/(^|\.)hotels\.com$/, 'Hotels.com'],
  [/(^|\.)agoda\.com$/, 'Agoda'],
  [/(^|\.)vrbo\.com$|(^|\.)fewo-direkt\.de$|(^|\.)abritel\.fr$|(^|\.)homeaway\.[a-z.]+$/, 'Vrbo'],
  [/(^|\.)hrs\.[a-z.]+$/, 'HRS'],
  [/(^|\.)trivago\.[a-z.]+$/, 'trivago'],
  [/(^|\.)holidaycheck\.[a-z.]+$/, 'HolidayCheck'],
  [/(^|\.)tui\.[a-z.]+$/, 'TUI'],
  [/(^|\.)check24\.[a-z.]+$/, 'CHECK24'],
  [/(^|\.)kayak\.[a-z.]+$/, 'KAYAK'],
  [/(^|\.)tripadvisor\.[a-z.]+$/, 'Tripadvisor'],
  [/(^|\.)hostelworld\.com$/, 'Hostelworld'],
  [/(^|\.)lastminute\.[a-z.]+$/, 'lastminute'],
  [/(^|\.)opodo\.[a-z.]+$|(^|\.)edreams\.[a-z.]+$/, 'eDreams'],
  [/(^|\.)lufthansa\.com$|(^|\.)eurowings\.com$|(^|\.)ryanair\.com$|(^|\.)easyjet\.com$|(^|\.)condor\.com$/, 'Flug'],
  [/(^|\.)bahn\.de$|(^|\.)flixbus\.[a-z.]+$|(^|\.)oebb\.at$|(^|\.)sbb\.ch$/, 'Bahn'],
];

/** Reiseanbieter eines Links (Anzeigename) oder undefined. */
export function travelSource(url: string | undefined): string | undefined {
  if (!url) return undefined;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  return TRAVEL_HOSTS.find(([re]) => re.test(host))?.[1];
}

// ── Datum ──────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');

function iso(y: number, m: number, d: number): string | undefined {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return undefined;
  if (y < 100) y += 2000;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return undefined;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Datum aus einem Parameter: 2027-01-03, 2027-01-03T15:00, 03.01.2027, 1/3/2027 (US: Monat zuerst). */
export function parseDateValue(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(s);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (m) {
    // Monat zuerst (Expedia/Hotels.com), außer der „Monat“ ist größer als 12.
    const a = +m[1];
    const b = +m[2];
    return a > 12 ? iso(+m[3], b, a) : iso(+m[3], a, b);
  }
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  return undefined;
}

const START_KEYS = [
  'checkin',
  'check_in',
  'check-in',
  'chkin',
  'checkindate',
  'arrival',
  'arrivaldate',
  'arrival_date',
  'startdate',
  'start_date',
  'start',
  'datefrom',
  'date_from',
  'from',
  'd1',
  'q-check-in',
  'anreise',
  'outbounddate',
  'departuredate',
];
const END_KEYS = [
  'checkout',
  'check_out',
  'check-out',
  'chkout',
  'checkoutdate',
  'departure',
  'departure_date',
  'enddate',
  'end_date',
  'end',
  'dateto',
  'date_to',
  'to',
  'd2',
  'q-check-out',
  'abreise',
  'returndate',
  'inbounddate',
];

/** An- und Abreise aus den Parametern eines Buchungslinks. */
export function datesFromUrl(url: string): { start?: string; end?: string } {
  let params: URLSearchParams;
  try {
    params = new URL(url).searchParams;
  } catch {
    return {};
  }
  const lower = new Map<string, string>();
  params.forEach((v, k) => {
    if (!lower.has(k.toLowerCase())) lower.set(k.toLowerCase(), v);
  });
  const pick = (keys: readonly string[]) => {
    for (const k of keys) {
      const d = parseDateValue(lower.get(k));
      if (d) return d;
    }
    return undefined;
  };
  let start = pick(START_KEYS);
  let end = pick(END_KEYS);
  // Booking.com (älter): checkin_year / checkin_month / checkin_monthday.
  if (!start) start = iso(Number(lower.get('checkin_year')), Number(lower.get('checkin_month')), Number(lower.get('checkin_monthday')));
  if (!end) end = iso(Number(lower.get('checkout_year')), Number(lower.get('checkout_month')), Number(lower.get('checkout_monthday')));
  // Agoda: checkIn + Anzahl Nächte (los).
  const nights = Number(lower.get('los') ?? lower.get('nights'));
  if (start && !end && Number.isInteger(nights) && nights > 0 && nights <= MAX_SPAN_DAYS) end = addDaysIso(start, nights);
  return { start, end };
}

const MONTHS: Record<string, number> = {};
(
  [
    ['januar jan janvier janv enero ene gennaio gen januari styczeń stycznia sty ocak oca janeiro january', 1],
    ['februar feb février févr fevrier febrero febbraio februari luty lutego lut şubat subat şub fevereiro fev february', 2],
    ['märz mär maerz mrz mars marzo mar maart marzec marca mart março march', 3],
    ['april apr avril abril aprile kwiecień kwietnia kwi nisan nis', 4],
    ['mai may mayo maggio mag mei maj maja mayıs mayis maio', 5],
    ['juni jun juin junio giugno giu czerwiec czerwca cze haziran haz junho june', 6],
    ['juli jul juillet juil julio luglio lug lipiec lipca lip temmuz tem julho july', 7],
    ['august aug août aout agosto ago augustus sierpień sierpnia sie ağustos agustos ağu', 8],
    ['september sep sept septembre septiembre settembre set wrzesień września wrz eylül eylul eyl setembro', 9],
    ['oktober okt octobre oct octubre ottobre ott października październik paź ekim eki outubro out october', 10],
    ['november nov novembre noviembre listopad listopada lis kasım kasim kas novembro', 11],
    ['dezember dez décembre déc decembre diciembre dic dicembre december grudzień grudnia gru aralık aralik ara dezembro', 12],
  ] as const
).forEach(([names, n]) => names.split(' ').forEach((name) => (MONTHS[name] = n)));

const MONTH_RE = `(${Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')})\\.?(?!\\p{L})`;

interface FoundDate {
  date: string;
  index: number;
  /** Ende eines Bereichs „3.–7. Januar“ (gehört zum selben Fund). */
  rangeEnd?: string;
}

/** Ohne Jahr: nächstes Vorkommen ab heute (gestern zählt noch, falls die Reise gerade beginnt). */
function withYear(m: number, d: number, today: string): string | undefined {
  const y = Number(today.slice(0, 4));
  const thisYear = iso(y, m, d);
  if (!thisYear) return undefined;
  return daysBetween(today, thisYear) >= -1 ? thisYear : iso(y + 1, m, d);
}

/** Alle Daten im Text, in Reihenfolge des Auftretens. */
export function datesInText(text: string, today: string): FoundDate[] {
  const out: FoundDate[] = [];
  const taken: [number, number][] = [];
  const free = (i: number, len: number) => !taken.some(([a, b]) => i < b && i + len > a);
  const add = (index: number, len: number, date: string | undefined, rangeEnd?: string) => {
    if (!date || !free(index, len)) return;
    taken.push([index, index + len]);
    out.push({ date, index, rangeEnd });
  };
  const lower = text.toLowerCase();
  let m: RegExpExecArray | null;
  // Bereich mit Monatsnamen: „3.–7. Januar 2027“, „3 - 7 Jan“.
  const range = new RegExp(`\\b(\\d{1,2})\\.?\\s*(?:[–—-]|bis|to|au|al)\\s*(\\d{1,2})\\.?\\s+${MONTH_RE}(?:\\s+(\\d{4}))?`, 'giu');
  while ((m = range.exec(lower))) {
    const month = MONTHS[m[3]];
    const year = m[4] ? Number(m[4]) : undefined;
    const a = year ? iso(year, month, +m[1]) : withYear(month, +m[1], today);
    const b = year ? iso(year, month, +m[2]) : withYear(month, +m[2], today);
    if (a && b && b > a) add(m.index, m[0].length, a, b);
  }
  // ISO 2027-01-03
  const isoRe = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
  while ((m = isoRe.exec(lower))) add(m.index, m[0].length, iso(+m[1], +m[2], +m[3]));
  // 03.01.2027 / 3.1.27 / 03/01/2027 (europäisch: Tag zuerst)
  const dotted = /\b(\d{1,2})[./](\d{1,2})[./](\d{2,4})\b/g;
  while ((m = dotted.exec(lower))) add(m.index, m[0].length, iso(+m[3], +m[2], +m[1]));
  // „3. Januar 2027“, „Fr., 3. Jan.“, „3 January 2027“
  const dayMonth = new RegExp(`\\b(\\d{1,2})\\.?\\s+(?:de\\s+)?${MONTH_RE}(?:\\s+(?:de\\s+)?(\\d{4}))?`, 'giu');
  while ((m = dayMonth.exec(lower))) {
    const month = MONTHS[m[2]];
    add(m.index, m[0].length, m[3] ? iso(+m[3], month, +m[1]) : withYear(month, +m[1], today));
  }
  // „January 3, 2027“, „Jan 3“
  const monthDay = new RegExp(`${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b,?(?:\\s+(\\d{4}))?`, 'giu');
  while ((m = monthDay.exec(lower))) {
    const month = MONTHS[m[1]];
    add(m.index, m[0].length, m[3] ? iso(+m[3], month, +m[2]) : withYear(month, +m[2], today));
  }
  return out.sort((a, b) => a.index - b.index);
}

const START_WORDS = /(check[\s-]?in|anreise|ankunft|arrival|arrivée|arrivo|llegada|aankomst|przyjazd|giriş|hinflug|abflug|von|from|du|vom)\W{0,3}$/i;
const END_WORDS = /(check[\s-]?out|abreise|departure|départ|partenza|salida|vertrek|wyjazd|çıkış|rückflug|rückreise|bis|until|to|au)\W{0,3}$/i;

/** An- und Abreise aus freiem Text (kopierte Buchungsbestätigung, Teilen-Text). */
export function datesFromText(text: string, today: string): { start?: string; end?: string } {
  const found = datesInText(text, today);
  if (!found.length) return {};
  const ranged = found.find((f) => f.rangeEnd);
  if (ranged) return { start: ranged.date, end: ranged.rangeEnd };
  // Wörter direkt vor dem Datum („Check-in: Fr., 3. Jan.“) entscheiden; bis zu 40 Zeichen davor.
  const before = (f: FoundDate) =>
    text.slice(Math.max(0, f.index - 40), f.index).replace(/\b(mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s*$/i, '');
  const notPast = (f: FoundDate) => daysBetween(today, f.date) >= -1;
  let start = found.find((f) => notPast(f) && START_WORDS.test(before(f)))?.date;
  const endFound = found.find((f) => notPast(f) && END_WORDS.test(before(f)) && (!start || f.date > start));
  const end = endFound?.date;
  // „… 14.02.2027 bis 16.02.2027“: Anreise = das Datum direkt davor.
  if (!start && endFound) start = found.filter((f) => f.index < endFound.index && notPast(f) && f.date < endFound.date).at(-1)?.date;
  if (start || end) return { start, end };
  // Sonst: die ersten beiden plausiblen Daten (aufsteigend, nicht vergangen, nicht zu weit auseinander).
  const upcoming = [...new Set(found.map((f) => f.date))].filter((d) => daysBetween(today, d) >= -1);
  if (!upcoming.length) return {};
  const first = upcoming[0];
  const second = upcoming.slice(1).find((d) => d > first && daysBetween(first, d) <= MAX_SPAN_DAYS);
  return { start: first, end: second };
}

// ── schema.org (JSON-LD in Seiten und Buchungsmails) ────────────────────────────

type Node = Record<string, unknown>;
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const types = (o: Node) => asArray(o['@type']).map((x) => String(x).replace(/^https?:\/\/schema\.org\//, ''));
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const num = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
const obj = (v: unknown): Node | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Node) : undefined);

function nodesOf(data: readonly unknown[]): Node[] {
  const out: Node[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 6 || out.length > 500) return;
    for (const x of asArray(v)) {
      const o = obj(x);
      if (!o) continue;
      out.push(o);
      if (o['@graph']) walk(o['@graph'], depth + 1);
      if (o.subReservation) walk(o.subReservation, depth + 1);
    }
  };
  walk(data, 0);
  return out;
}

const LODGING_TYPES = [
  'Hotel',
  'LodgingBusiness',
  'Accommodation',
  'VacationRental',
  'Apartment',
  'House',
  'Resort',
  'Hostel',
  'BedAndBreakfast',
  'Motel',
  'Campground',
  'SingleFamilyResidence',
  'Suite',
  'Room',
  'HotelRoom',
  'Place',
];

/** Ort aus einem schema.org-Objekt (Hotel, Flughafen, Bahnhof …). */
function placeOf(p: Node | undefined, fallbackName?: (n: Node) => string | undefined): TripPlaceDraft | undefined {
  if (!p) return undefined;
  const address = obj(p.address);
  const geo = obj(p.geo);
  const country = str(obj(address?.addressCountry)?.name) ?? str(address?.addressCountry);
  let name = str(address?.addressLocality) ?? str(address?.addressRegion) ?? (fallbackName ? fallbackName(p) : undefined);
  if (!name && typeof p.address === 'string') name = localityFromAddress(p.address);
  const lat = num(geo?.latitude);
  const lon = num(geo?.longitude);
  if (!name && (lat == null || lon == null)) return undefined;
  return { name: name ?? str(p.name) ?? '', country, lat, lon };
}

/** „Philharmoniker Str. 4, 1010 Wien, Österreich“ → „Wien“ (Teil mit Postleitzahl, sonst vorletzter). */
export function localityFromAddress(address: string): string | undefined {
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const m = /^(?:[A-Z]{1,2}-)?\d{4,5}(?:-\d{3})?\s+(.+)$/.exec(part) ?? /^(.+?)\s+\d{4,5}$/.exec(part);
    if (m) return m[1].trim();
  }
  return parts.length >= 2 ? parts[parts.length - 2] : undefined;
}

/** Flughafen-/Bahnhofsname → Ort: „Flughafen Wien-Schwechat (VIE)“ → „Wien-Schwechat“; besser die Adresse. */
function stationName(p: Node): string | undefined {
  const raw = str(p.name);
  if (!raw) return undefined;
  return (
    raw
      .replace(/\([^)]*\)/g, '')
      .replace(
        /\b(international\s+)?(airport|aeroporto|aéroport|aeropuerto|airport|flughafen|lotnisko|havalimanı|luchthaven|hbf|hauptbahnhof|bahnhof|central station|station|gare|stazione)\b/gi,
        '',
      )
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s,–-]+|[\s,–-]+$/g, '')
      .trim() || undefined
  );
}

const dateOf = (v: unknown) => parseDateValue(str(v));

/** Reise aus schema.org-Daten: Hotelbuchungen (mehrere = mehrere Orte), Flüge, Bahn, Mietwagen, sonst Hotelseite. */
export function tripFromJsonLd(data: readonly unknown[]): TripDraft | null {
  const nodes = nodesOf(data);
  const stays: { place: TripPlaceDraft; start?: string; end?: string }[] = [];
  const legs: { from?: string; to?: TripPlaceDraft; fromCode?: string; toCode?: string; date?: string }[] = [];
  let lodging: TripPlaceDraft | undefined;
  for (const o of nodes) {
    const t = types(o);
    if (t.includes('LodgingReservation')) {
      const place = placeOf(obj(o.reservationFor), (n) => str(n.name));
      if (place) stays.push({ place, start: dateOf(o.checkinTime) ?? dateOf(o.checkinDate), end: dateOf(o.checkoutTime) ?? dateOf(o.checkoutDate) });
    } else if (t.includes('FlightReservation') || t.includes('TrainReservation') || t.includes('BusReservation')) {
      const trip = obj(o.reservationFor);
      if (!trip) continue;
      const to = obj(trip.arrivalAirport) ?? obj(trip.arrivalStation) ?? obj(trip.arrivalBusStop);
      const from = obj(trip.departureAirport) ?? obj(trip.departureStation) ?? obj(trip.departureBusStop);
      legs.push({
        to: placeOf(to, stationName),
        from: from ? (placeOf(from, stationName)?.name ?? undefined) : undefined,
        fromCode: str(from?.iataCode),
        toCode: str(to?.iataCode),
        date: dateOf(trip.arrivalTime) ?? dateOf(trip.departureTime) ?? dateOf(trip.departureDate),
      });
    } else if (t.includes('RentalCarReservation')) {
      const place = placeOf(obj(o.pickupLocation), (n) => str(n.name));
      if (place) stays.push({ place, start: dateOf(o.pickupTime), end: dateOf(o.dropoffTime) });
    } else if (!lodging && t.some((x) => LODGING_TYPES.includes(x)) && (o.address || o.geo)) {
      lodging = placeOf(o, (n) => (typeof n.address === 'string' ? localityFromAddress(n.address) : undefined));
    }
  }
  if (stays.length) {
    const sorted = stays.filter((s) => s.start).sort((a, b) => (a.start! < b.start! ? -1 : 1));
    const list = sorted.length ? sorted : stays;
    const places: TripPlaceDraft[] = [];
    for (const [i, s] of list.entries()) {
      // Gleicher Ort hintereinander (zwei Zimmer, Hotelwechsel in derselben Stadt) = ein Ort.
      if (places.length && places[places.length - 1].name.toLowerCase() === s.place.name.toLowerCase()) continue;
      places.push({ ...s.place, ...(i > 0 && s.start ? { from: s.start } : {}) });
    }
    const ends = list.map((s) => s.end).filter((d): d is string => !!d);
    const flightHome = legs.map((l) => l.date).filter((d): d is string => !!d);
    const end = ends.length ? ends.sort().at(-1) : flightHome.sort().at(-1);
    return { places, start: list[0].start, end };
  }
  if (legs.length) {
    const dated = legs.filter((l) => l.date).sort((a, b) => (a.date! < b.date! ? -1 : 1));
    const list = dated.length ? dated : legs;
    const out = list[0];
    if (!out.to) return null;
    // Rückflug: ein späteres Teilstück, das dort ankommt, wo der Hinflug startete.
    const home = list.slice(1).find((l) => (out.fromCode && l.toCode === out.fromCode) || (out.from && l.to?.name === out.from));
    return { places: [out.to], start: out.date, end: home?.date };
  }
  if (lodging) return { places: [lodging] };
  return null;
}

// ── Seiten (geteilter Link) ─────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  middot: '·',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  szlig: 'ß',
};
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (all, code: string) => {
    const lower = code.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower];
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16) || 32);
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10) || 32);
    return all;
  });
}

/** Inhalte aller <script type="application/ld+json">-Blöcke (fehlerhafte fallen weg). */
export function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < 30) {
    try {
      out.push(JSON.parse(m[1].trim().replace(/^<!--|-->$/g, '')));
    } catch {
      // kaputtes JSON: überspringen
    }
  }
  return out;
}

function meta(html: string, key: string): string | undefined {
  const re = new RegExp(`<meta\\b[^>]*(?:property|name)\\s*=\\s*["']${key.replace(/[.:]/g, '\\$&')}["'][^>]*>`, 'i');
  const tag = re.exec(html)?.[0];
  const content = tag ? /content\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag) : null;
  const value = content ? (content[2] ?? content[3]) : undefined;
  return value ? decode(value).trim() || undefined : undefined;
}

/** Airbnb-Titel „Wohnung in Wien · ★4,92 · 1 Schlafzimmer“ → „Wien“. */
function placeFromListingTitle(title: string | undefined): string | undefined {
  if (!title) return undefined;
  const m = /\s(?:in|à|en|a|em|w|bei|near|nahe)\s+([^·|•,(]+?)\s*(?:[·|•,(]|$)/i.exec(title);
  const name = m?.[1]?.trim();
  return name && name.length <= 60 && !/\d{2}/.test(name) ? name : undefined;
}

/** Expedia-Pfad „/Wien-Hotels-Hotel-Sacher.h123.Hotel-Informationen“ → „Wien“. */
function placeFromPath(url: string): string | undefined {
  try {
    const path = decodeURIComponent(new URL(url).pathname);
    const m = /^\/([^/]+?)-(?:Hotels|Hoteles|Hôtels|Alberghi|Hotell?er)-/i.exec(path);
    return m ? m[1].replace(/-/g, ' ').trim() || undefined : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reise aus einer geteilten Seite: Daten aus der (End-)Adresse, Ort aus JSON-LD, Koordinaten der Karte
 * (Booking.com `data-atlas-latlng`), Meta-Angaben oder dem Titel.
 */
export function tripFromPage(html: string, finalUrl: string, sharedUrl?: string): TripDraft {
  const fromLd = tripFromJsonLd(jsonLdBlocks(html));
  const urlDates = datesFromUrl(finalUrl);
  const sharedDates = sharedUrl ? datesFromUrl(sharedUrl) : {};
  let place = fromLd?.places[0];
  if (!place || place.lat == null) {
    const atlas = /data-atlas-latlng\s*=\s*["'](-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)["']/i.exec(html);
    const lat = num(atlas?.[1]) ?? num(meta(html, 'place:location:latitude')) ?? num(meta(html, 'og:latitude'));
    const lon = num(atlas?.[2]) ?? num(meta(html, 'place:location:longitude')) ?? num(meta(html, 'og:longitude'));
    const name =
      place?.name ||
      meta(html, 'og:locality') ||
      placeFromPath(finalUrl) ||
      placeFromListingTitle(meta(html, 'og:title')) ||
      placeFromListingTitle(/<title>([^<]*)<\/title>/i.exec(html)?.[1]);
    if (name || (lat != null && lon != null)) place = { ...place, name: name ?? place?.name ?? '', lat: lat ?? place?.lat, lon: lon ?? place?.lon };
  }
  const places = fromLd && fromLd.places.length > 1 ? fromLd.places : place ? [place] : [];
  return {
    places,
    start: urlDates.start ?? sharedDates.start ?? fromLd?.start,
    end: urlDates.end ?? sharedDates.end ?? fromLd?.end,
    source: travelSource(finalUrl) ?? travelSource(sharedUrl),
  };
}

/**
 * Ort aus freiem Text: Postleitzahl + Ort („1100-053 Lissabon“, „1010 Wien“), „Wohnung in Wien · …“ (Airbnb-Teilen),
 * sonst eine Zeile nach „Adresse“/„Ort“. Keine Treffer = undefined (die Nutzerin wählt selbst).
 */
export function placeFromText(text: string): string | undefined {
  // Teilen-Text von Booking.com: „Schau dir die Unterkunft Mandarin Oriental, Munich auf Booking.com an!“ → „Munich“.
  const shared =
    /(?:unterkunft|property|accommodation|hébergement|alojamiento|struttura|accommodatie|obiekt|tesis|alojamento|hotel)\s+(.+?)\s+(?:auf|on|sur|en|su|op|na|w|em|'?da)\s+booking\.com/iu.exec(
      text,
    );
  if (shared) {
    const parts = shared[1]
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const city = parts.length > 1 ? parts[parts.length - 1] : undefined;
    if (city && city.length <= 60 && !/\d/.test(city)) return city;
  }
  const postal = /(?:^|[\s,(])(?:[A-Z]{1,2}-)?\d{4,5}(?:-\d{3})?\s+([A-ZÄÖÜÉÈ][\p{L}'.-]+(?:[ -][A-ZÄÖÜ][\p{L}'.-]+)?)/u.exec(text);
  if (postal) return postal[1].replace(/[.,]$/, '');
  for (const line of text.split(/\n/)) {
    const listing = placeFromListingTitle(line.trim());
    if (listing && /·|\||•/.test(line)) return listing;
  }
  const labeled = /(?:adresse|address|ort|location|reiseziel|destination|ziel)\s*:\s*([^\n]+)/i.exec(text);
  if (!labeled) return undefined;
  // „Via Roma 1, Florenz“: Teile mit Hausnummern fallen weg, der erste Rest ist meist der Ort.
  const parts = labeled[1]
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x && !/\d/.test(x));
  return parts[0]?.slice(0, 60) || undefined;
}

/** Reise aus geteiltem Text ohne Seite (Link nicht ladbar oder reiner Text). */
export function tripFromShareText(text: string, url: string | undefined, today: string): TripDraft {
  const fromUrl = url ? datesFromUrl(url) : {};
  const plain = text.replace(/https?:\/\/\S+/g, ' ');
  const fromText = datesFromText(plain, today);
  const name = (url ? placeFromPath(url) : undefined) ?? placeFromText(plain);
  return {
    places: name ? [{ name }] : [],
    start: fromUrl.start ?? fromText.start,
    end: fromUrl.end ?? fromText.end,
    source: travelSource(url),
  };
}

/** Sieht ein geteilter Text nach einer Reise aus (ohne Reise-Link)? Zwei Daten und ein Reisewort. */
export function looksLikeTrip(text: string, today: string): boolean {
  if (
    !/(check[\s-]?in|check[\s-]?out|anreise|abreise|buchung|booking|reservierung|reservation|hotel|unterkunft|flug|flight|nächte|nights|airbnb)/i.test(
      text,
    )
  )
    return false;
  const d = datesFromText(text, today);
  return !!d.start && !!d.end;
}

// ── Prüfen ─────────────────────────────────────────────────────────────────────

const cleanName = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const s = v
    .replace(/[\u0000-\u001f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return s ? s.slice(0, 80) : undefined;
};
const isIso = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && parseDateValue(v) === v;

/**
 * Entwurf prüfen: Orte mit Namen oder Koordinaten (höchstens 4), Daten gültig, nicht vergangen, Abreise nach
 * Anreise, nicht zu lang. Unpassende Daten fallen weg (die Nutzerin wählt sie dann selbst).
 */
export function sanitizeTripDraft(raw: unknown, today: string): TripDraft | undefined {
  const o = obj(raw);
  if (!o) return undefined;
  let start = isIso(o.start) ? o.start : undefined;
  let end = isIso(o.end) ? o.end : undefined;
  if (start && (daysBetween(today, start) < -1 || daysBetween(today, start) > MAX_AHEAD_DAYS)) start = undefined;
  if (!start || (end && (end < start || daysBetween(start, end) > MAX_SPAN_DAYS))) end = undefined;
  const places: TripPlaceDraft[] = [];
  for (const p of asArray(o.places).slice(0, MAX_PLACES * 2)) {
    const q = obj(p);
    if (!q) continue;
    const name = cleanName(q.name) ?? '';
    const lat = num(q.lat);
    const lon = num(q.lon);
    const coords = lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
    if (!name && !coords) continue;
    const from = isIso(q.from) && start && q.from > start && (!end || q.from <= end) ? q.from : undefined;
    if (places.length && !from) continue; // weitere Orte nur mit Datum
    places.push({
      name,
      ...(cleanName(q.country) ? { country: cleanName(q.country) } : {}),
      ...(coords ? { lat, lon } : {}),
      ...(from ? { from } : {}),
    });
    if (places.length >= MAX_PLACES) break;
  }
  if (!places.length && !start) return undefined;
  const source = cleanName(o.source)?.slice(0, 30);
  return { places, ...(start ? { start } : {}), ...(end ? { end } : {}), ...(source ? { source } : {}) };
}

/** Taugt der Entwurf für das Reise-Formular (Ort oder Datum erkannt)? */
export function draftUseful(d: TripDraft | undefined): d is TripDraft {
  return !!d && (d.places.length > 0 || !!d.start);
}

// ── Vorbelegung des Reise-Formulars ─────────────────────────────────────────────

export interface PrefillCity {
  name: string;
  admin?: string;
  country?: string;
  lat: number;
  lon: number;
}

/** Was das Reise-Formular übernimmt: Orte schon mit Koordinaten (Wetter), dazu ein Ortsname, falls nicht gefunden. */
export interface TripPrefill {
  city?: PrefillCity;
  stops?: { city: PrefillCity; from: string }[];
  start?: string;
  end?: string;
  source?: string;
  /** Erkannter Ortsname ohne Treffer in der Ortssuche (Formular zeigt ihn als Hinweis). */
  placeHint?: string;
}

function prefillCity(v: unknown): PrefillCity | undefined {
  const o = obj(v);
  if (!o) return undefined;
  const name = cleanName(o.name);
  const lat = num(o.lat);
  const lon = num(o.lon);
  if (!name || lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  const admin = cleanName(o.admin);
  const country = cleanName(o.country);
  return { name, lat, lon, ...(admin ? { admin } : {}), ...(country ? { country } : {}) };
}

/** Vorbelegung aus dem Routen-Parameter prüfen (kann von außen kommen: Deep Link). */
export function sanitizeTripPrefill(raw: unknown, today: string): TripPrefill | undefined {
  let value = raw;
  if (typeof raw === 'string') {
    if (raw.length > 4000) return undefined;
    try {
      value = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  const o = obj(value);
  if (!o) return undefined;
  const dates = sanitizeTripDraft({ places: [], start: o.start, end: o.end }, today);
  const start = dates?.start;
  const end = dates?.end;
  const city = prefillCity(o.city);
  const stops: { city: PrefillCity; from: string }[] = [];
  if (city && start && end) {
    for (const s of asArray(o.stops).slice(0, MAX_PLACES - 1)) {
      const q = obj(s);
      const c = prefillCity(q?.city);
      const from = q?.from;
      if (c && isIso(from) && from > start && from <= end && !stops.some((x) => x.from === from)) stops.push({ city: c, from });
    }
  }
  const source = cleanName(o.source)?.slice(0, 30);
  const placeHint = city ? undefined : cleanName(o.placeHint);
  if (!city && !start && !placeHint) return undefined;
  return {
    ...(city ? { city } : {}),
    ...(stops.length ? { stops } : {}),
    ...(start ? { start } : {}),
    ...(end ? { end } : {}),
    ...(source ? { source } : {}),
    ...(placeHint ? { placeHint } : {}),
  };
}

// ── Screenshot/PDF einer Buchung lesen (Haiku, nur mit Abo) ─────────────────────

/** Festes Modell fürs Lesen eines Buchungs-Screenshots (Server erzwingt es). */
export const TRIP_READ_MODEL = 'claude-haiku-5-5';
export const TRIP_READ_MAX_TOKENS = 600;
/** Höchstens so viele Buchungen am Tag per Screenshot lesen (je Konto). */
export const TRIP_READS_PER_DAY = 10;

export const TRIP_READ_SYSTEM = `You read a travel booking (screenshot or PDF page: hotel, holiday flat, flight, train) and return where and when the trip takes place.
- places: the destination city or town of each stay in chronological order (city name as written, no street, no hotel name). For flights use the arrival city of the outbound flight, never the home airport.
- from: for the 2nd and later places the date the traveller arrives there (YYYY-MM-DD), empty for the first place.
- start: arrival / check-in date of the first stay (YYYY-MM-DD). end: departure / check-out date or return flight date (YYYY-MM-DD).
- Only use what is visible. Unknown values stay empty. If it is not a travel booking, set is_booking to false.`;

/** Antwort der KI in einen Entwurf übersetzen (danach `sanitizeTripDraft`). */
export function draftFromTripRead(raw: unknown): TripDraft | null {
  const o = obj(raw);
  if (!o || o.is_booking === false) return null;
  const places = asArray(o.places)
    .map((p) => obj(p))
    .filter((p): p is Node => !!p)
    .map((p) => ({
      name: str(p.name) ?? '',
      ...(str(p.country) ? { country: str(p.country) } : {}),
      ...(parseDateValue(str(p.from)) ? { from: parseDateValue(str(p.from)) } : {}),
    }))
    .filter((p) => p.name);
  return { places, start: parseDateValue(str(o.start)), end: parseDateValue(str(o.end)) };
}

/** Höchstens so viele Reise-Entwürfe aus Mails warten je Konto auf die App. */
export const MAX_PENDING_TRIPS = 5;

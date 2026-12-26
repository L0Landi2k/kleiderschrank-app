import { matchesAnyTerm } from './occasions';
import { garmentLiters, isLayerPiece, packFill } from './packing';
import { RAIN_OUTERWEAR, TRIP_RAIN_UNSUITABLE_SHOES, tripDayAdvice, tripLat, tripLength, tripPieces } from './trip';
import { placeOn } from './tripStops';
import type { Garment, Season, StylePrefs, Trip, TripDay } from './types';
import { feltTemperature, isWet, type DayWeather } from './weather';
import { accessoryKind } from './tripAccessories';
import { t, tp } from '../i18n';

/**
 * „Für alle Fälle“: Was wäre, wenn das Wetter umschlägt? Reine Funktionen ohne Netz.
 *
 * Die Kapsel ist für die Vorhersage gepackt. Hier wird geprüft, wo sie danebenliegen könnte – Regen ist
 * möglich, aber nicht wahrscheinlich; die Vorhersage ist noch weit weg oder fehlt; nachts wird es kühl –
 * und ob der Koffer dafür schon etwas hat. Nur wenn nicht, kommt ein Vorschlag aus dem eigenen Schrank
 * (sonst ein Taschenschirm), immer mit Begründung. Höchstens zwei Vorschläge, damit die Liste nicht wächst.
 */

export type ReserveKind = 'rain' | 'shoes' | 'warm';

export interface ReserveSuggestion {
  kind: ReserveKind;
  /** Teil aus dem Schrank; fehlt, wenn es nur ein Extra ist (Taschenschirm). */
  garment?: Garment;
  /** Eintrag für „Nichts vergessen“, wenn kein passendes Teil im Schrank ist. */
  extra?: { id: string; label: string; liters: number };
  /** Überschrift, z. B. „Falls es regnet“. */
  title: string;
  /** Warum: welcher Tag, welcher Ort, welcher Wert. */
  reason: string;
  /** Geschätzter Platz im Gepäck. */
  liters: number;
  /** Passt noch ins Gepäck (fehlt ohne Packmaß). */
  fits?: boolean;
}

/** Höchstens so viele Vorschläge auf einmal. */
export const MAX_RESERVE = 2;

/** Ab dieser Regenwahrscheinlichkeit ist Regen „möglich“ (unter `isWet`, das schon die Kapsel bedient). */
export const POSSIBLE_RAIN = 25;
/** Weiter weg ist die Vorhersage unsicherer: dann zählt schon diese Wahrscheinlichkeit. */
export const POSSIBLE_RAIN_FAR = 15;
/** Ab so vielen Tagen Abstand gilt die Vorhersage als unsicher. */
export const UNSURE_FROM_DAYS = 5;
/** Unsichere Vorhersage: so viele Grad kälter könnte es werden. */
export const UNSURE_MARGIN = 4;
/** Nachts/abends kälter als das: etwas zum Drüberziehen. */
export const COOL_NIGHT_BELOW = 12;
/** Gefühlt unter diesem Wert gehört eine Jacke dazu (wie `jacketOptionalBelow`). */
const JACKET_BELOW = 19;

/** Taschenschirm als Ersatz, wenn der Schrank keine Regenjacke hat. */
export const RESERVE_UMBRELLA_ID = 'r_umbrella';

interface Risk {
  date: string;
  place: string;
  /** Kurzbeschreibung des Werts („40 % Regenrisiko“, „nachts 7°“). */
  detail: string;
  season: Season;
}

/** „Sa 19.12.“ ohne Intl (Hermes-sicher). */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = [t('So'), t('Mo'), t('Di'), t('Mi'), t('Do'), t('Fr'), t('Sa')][new Date(y, m - 1, d).getDay()];
  return `${weekday} ${d}.${m}.`;
}

function whenLabel(risks: readonly Risk[], multiPlace: boolean): string {
  const first = risks[0];
  const day = dayLabel(first.date);
  const head = multiPlace ? t('{day} in {place}', { day, place: first.place }) : day;
  if (risks.length === 1) return head;
  return tp(risks.length - 1, '{head} (und 1 weiterer Tag)', '{head} (und {count} weitere Tage)', { head });
}

/** Tage ab heute (0 = heute). */
function lead(today: string, date: string): number {
  return date < today ? -1 : tripLength(today, date) - 1;
}

/** Für die Anzeige: Ort mit dem nässesten bzw. kältesten Wetter an Wechseltagen. */
function legFor(day: TripDay, pick: (w: DayWeather) => number): { name?: string; weather?: DayWeather } {
  if (!day.legs?.length) return { weather: day.weather };
  const best = day.legs.reduce((a, b) => (pick(b.weather) > pick(a.weather) ? b : a));
  return { name: best.name, weather: best.weather };
}

/** Regen möglich, aber in der Kapsel nicht eingeplant (Tage mit Regen bedient die Kapsel selbst). */
export function rainRisks(trip: Trip, today: string): Risk[] {
  const lat = tripLat(trip);
  const out: Risk[] = [];
  for (const d of trip.days) {
    const ahead = lead(today, d.date);
    if (ahead < 0) continue;
    const place = placeOn(trip, d.date).name;
    const season = tripDayAdvice(d, lat).season;
    if (!d.weather) {
      out.push({ date: d.date, place, detail: t('noch keine Vorhersage'), season });
      continue;
    }
    if (isWet(d.weather)) continue;
    const threshold = ahead >= UNSURE_FROM_DAYS ? POSSIBLE_RAIN_FAR : POSSIBLE_RAIN;
    const leg = legFor(d, (w) => w.rainProbability);
    const p = Math.round(leg.weather?.rainProbability ?? d.weather.rainProbability);
    if (p < threshold) continue;
    out.push({ date: d.date, place: leg.name ?? place, detail: t('{p} % Regenrisiko', { p }), season });
  }
  return out;
}

/** Könnte es kälter werden, als die Outfits annehmen? Nur Tage ohne Jacke im Outfit. */
export function coolRisks(trip: Trip, garments: readonly Garment[], today: string): Risk[] {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const lat = tripLat(trip);
  const out: Risk[] = [];
  for (const d of trip.days) {
    const ahead = lead(today, d.date);
    if (ahead < 0 || !d.garmentIds.length) continue;
    if (d.garmentIds.some((id) => byId.get(id)?.category === 'outerwear')) continue;
    const advice = tripDayAdvice(d, lat);
    const place = placeOn(trip, d.date).name;
    if (!d.weather) {
      if (advice.season !== 'summer') out.push({ date: d.date, place, detail: t('noch keine Vorhersage'), season: advice.season });
      continue;
    }
    const leg = legFor(d, (w) => -w.tempMin);
    const w = leg.weather ?? d.weather;
    if (w.tempMin < COOL_NIGHT_BELOW) {
      out.push({ date: d.date, place: leg.name ?? place, detail: t('abends nur {min}°', { min: Math.round(w.tempMin) }), season: advice.season });
    } else if (ahead >= UNSURE_FROM_DAYS && feltTemperature(w) - UNSURE_MARGIN < JACKET_BELOW) {
      out.push({ date: d.date, place: leg.name ?? place, detail: t('Vorhersage noch unsicher, {t}° ± {m}°', { t: Math.round(feltTemperature(w)), m: UNSURE_MARGIN }), season: advice.season });
    }
  }
  return out;
}

function fitsSeason(g: Garment, seasons: ReadonlySet<Season>): boolean {
  return !g.seasons.length || g.seasons.some((s) => seasons.has(s));
}

/** Regenjacke: fast alles, nur reine Winterteile (Mantel) nicht. */
function rainSeason(g: Garment, seasons: ReadonlySet<Season>): boolean {
  return seasons.has('winter') || !g.seasons.length || g.seasons.some((s) => s !== 'winter');
}

/** Schuhe: im Sommer auch Frühlingsschuhe, aber keine Herbst-/Winterstiefel. */
function shoeSeason(g: Garment, seasons: ReadonlySet<Season>): boolean {
  if (!g.seasons.length) return true;
  const ok = new Set<Season>(seasons);
  if (seasons.has('summer')) ok.add('spring');
  if (seasons.has('spring') || seasons.has('autumn')) ['spring', 'autumn', 'winter'].forEach((x) => ok.add(x as Season));
  return g.seasons.some((s) => ok.has(s));
}

/** Kleinste, beliebteste Wahl; bei Gleichstand die neutralere Formalität. */
function pick(candidates: readonly Garment[], prefs: StylePrefs | undefined, formality: number): Garment | undefined {
  const liked = (g: Garment) => Math.max(-1, Math.min(1, prefs?.garment[g.id] ?? 0));
  const score = (g: Garment) => -garmentLiters(g) * 0.6 + liked(g) + (g.favorite ? 0.5 : 0) - Math.abs(g.formality - formality) * 0.5;
  return [...candidates]
    .filter((g) => (prefs?.garment[g.id] ?? 0) > -2)
    .sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))[0];
}

/**
 * Vorschläge „Für alle Fälle“ (höchstens `MAX_RESERVE`). `pool`: aktive Teile passend zum Schrank-Typ.
 * Abgelehnte Arten (`trip.reserveSkipped`) kommen nicht wieder.
 */
export function reserveSuggestions(trip: Trip, pool: readonly Garment[], today: string, prefs?: StylePrefs): ReserveSuggestion[] {
  if (trip.end < today) return [];
  const excluded = new Set(trip.excludedIds ?? []);
  const active = pool.filter((g) => !g.archivedAt && !excluded.has(g.id));
  const byId = new Map(active.map((g) => [g.id, g]));
  const ids = new Set(tripPieces(trip));
  const pieces = [...ids].map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  if (!pieces.length) return [];
  const skipped = new Set(trip.reserveSkipped ?? []);
  const multiPlace = !!trip.stops?.length;
  const formality = pieces.reduce((a, g) => a + g.formality, 0) / pieces.length;
  const out: ReserveSuggestion[] = [];

  const rain = rainRisks(trip, today);
  if (rain.length) {
    const seasons = new Set(rain.map((r) => r.season));
    const when = whenLabel(rain, multiPlace);
    const risk = rain[0].detail;
    const hasUmbrella = trip.extras.some((e) => e.id === 'x_umbrella' || e.id === RESERVE_UMBRELLA_ID) || pieces.some((g) => accessoryKind(g) === 'umbrella');
    const rainReady = hasUmbrella || pieces.some((g) => g.category === 'outerwear' && matchesAnyTerm(g, RAIN_OUTERWEAR));
    if (!rainReady && !skipped.has('rain')) {
      const jacket = pick(
        active.filter((g) => !ids.has(g.id) && g.category === 'outerwear' && matchesAnyTerm(g, RAIN_OUTERWEAR) && rainSeason(g, seasons)),
        prefs,
        formality,
      );
      out.push(
        jacket
          ? {
              kind: 'rain',
              garment: jacket,
              title: t('Falls es regnet'),
              reason: t('{when}: {risk}. Bisher ist nichts Regenfestes im Koffer.', { when, risk }),
              liters: garmentLiters(jacket),
            }
          : {
              kind: 'rain',
              extra: { id: RESERVE_UMBRELLA_ID, label: t('Taschenschirm (für alle Fälle)'), liters: 0.4 },
              title: t('Falls es regnet'),
              reason: t('{when}: {risk}. In deinem Schrank ist keine Regenjacke, ein Taschenschirm braucht kaum Platz.', { when, risk }),
              liters: 0.4,
            },
      );
    }
    const shoes = pieces.filter((g) => g.category === 'shoes');
    const openOnly = shoes.length > 0 && shoes.every((g) => matchesAnyTerm(g, TRIP_RAIN_UNSUITABLE_SHOES));
    if (openOnly && !skipped.has('shoes')) {
      const closed = pick(
        active.filter((g) => !ids.has(g.id) && g.category === 'shoes' && !matchesAnyTerm(g, TRIP_RAIN_UNSUITABLE_SHOES) && shoeSeason(g, seasons)),
        prefs,
        formality,
      );
      if (closed)
        out.push({
          kind: 'shoes',
          garment: closed,
          title: t('Für nasse Wege'),
          reason: t('{when}: {risk}. Eingeplant sind nur offene oder luftige Schuhe, diese halten die Füße trocken.', { when, risk }),
          liters: garmentLiters(closed),
        });
    }
  }

  const cool = coolRisks(trip, active, today);
  const hasLayer = pieces.some((g) => isLayerPiece(g) || g.category === 'outerwear');
  if (cool.length && !hasLayer && !skipped.has('warm')) {
    const seasons = new Set(cool.map((r) => r.season));
    const layer =
      pick(
        active.filter((g) => !ids.has(g.id) && g.category === 'tops' && isLayerPiece(g) && fitsSeason(g, seasons)),
        prefs,
        formality,
      ) ?? pick(active.filter((g) => !ids.has(g.id) && g.category === 'outerwear' && fitsSeason(g, seasons)), prefs, formality);
    if (layer)
      out.push({
        kind: 'warm',
        garment: layer,
        title: t('Falls es kühler wird'),
        reason: t('{when}: {risk}. Bisher ist keine Jacke und nichts zum Drüberziehen eingeplant.', {
          when: whenLabel(cool, multiPlace),
          risk: cool[0].detail,
        }),
        liters: garmentLiters(layer),
      });
  }

  const list = out.slice(0, MAX_RESERVE);
  if (!trip.luggage) return list;
  // Mit Packmaß: Passt es noch? (Jacke/Schuhe könnten am Reisetag getragen werden – das rechnet packFill mit.)
  const luggage = trip.luggage;
  return list.map((s) => {
    const extras = s.extra ? [...trip.extras, { id: s.extra.id, liters: s.extra.liters }] : trip.extras;
    const fill = packFill(luggage, s.garment ? [...pieces, s.garment] : pieces, extras);
    return { ...s, fits: fill.free >= 0 };
  });
}

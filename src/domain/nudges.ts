import { locale, t, tp } from '../i18n';
import { isoDate } from './catalog';
import { STREAK_GOALS, wearStreak } from './habit';
import { recapTier } from './monthRecap';
import { nextYearlySwitchAt, type YearlySwitchStage } from './offers';
import { tasterState, type TasterLog } from './tasters';
import type { DayWeather } from './weather';
import { feltTemperature, isWet } from './weather';
import type { Trip, WearEntry } from './types';

/**
 * Benachrichtigungen, die Kundinnen halten (reine Planung, ohne Geräte-API): Jede zeigt etwas Fertiges
 * („dein Look steht“), nie nur „komm mal wieder“. Alles lokal auf dem Handy, kein Server.
 *
 * Spielregeln (`NUDGE_RULES`): höchstens eine am Tag und vier in sieben Tagen, nie zwischen 21 und 7 Uhr.
 * Bleiben drei einer Art hintereinander ungeöffnet, kommt diese Art höchstens noch alle zwei Wochen.
 * Jede Art lässt sich im Profil abschalten. Die drei selbst gewählten Erinnerungen (Outfit am Morgen,
 * Outfit für morgen, Ladenhüter) zählen nicht mit: Dort hat die Nutzerin Zeit und Häufigkeit selbst bestimmt.
 */

export const NUDGE_KINDS = [
  'trialEnd',
  'trip',
  'calendar',
  'weather',
  'children',
  'streak',
  'recap',
  'rediscover',
  'newPiece',
  'season',
  'anniversary',
  'weekStart',
  'yearlyOffer',
  'taster',
] as const;
export type NudgeKind = (typeof NUDGE_KINDS)[number];

export const NUDGE_RULES = {
  perDay: 1,
  perWeek: 4,
  /** Ruhezeit: ab 21 Uhr bis 7 Uhr. */
  quietFrom: 21,
  quietTo: 7,
  /** So viele ungeöffnete Meldungen einer Art in Folge machen die Art seltener … */
  unopened: 3,
  /** … dann höchstens alle so viele Tage. */
  slowDays: 14,
  /** So weit im Voraus wird geplant (beim nächsten Öffnen neu). */
  horizonDays: 14,
} as const;

/** Wofür die Nutzerin die Art abschalten kann (Profil). */
export function nudgeLabel(kind: NudgeKind): string {
  switch (kind) {
    case 'trialEnd':
      return t('Ende der Probezeit');
    case 'trip':
      return t('Reisen: Koffer und Wetter am Ziel');
    case 'calendar':
      return t('Termine: Look am Vorabend');
    case 'weather':
      return t('Wetterumschwung am nächsten Tag');
    case 'streak':
      return t('Serie: abends, wenn der Eintrag fehlt');
    case 'recap':
      return t('Monatsrückblick');
    case 'yearlyOffer':
      return t('Angebote fürs Jahresabo');
    case 'taster':
      return t('Funktionen zum Ausprobieren');
    case 'children':
      return t('Kinder: neue Größe, Kälte, was fehlt');
    case 'rediscover':
      return t('Lieblingsteile, die lange im Schrank hängen');
    case 'newPiece':
      return t('Neue Teile: womit sie passen');
    case 'season':
      return t('Saisonwechsel im Schrank');
    case 'anniversary':
      return t('Jahrestage deiner Lieblingsteile');
    case 'weekStart':
      return t('Sonntags: Woche planen');
  }
}

/**
 * Eine von mehreren Textvarianten, fest je Kennung (dieselbe Meldung behält beim Neuplanen ihren Text,
 * aufeinanderfolgende Meldungen einer Art wechseln sich ab).
 */
export function variant<T>(id: string, options: readonly T[]): T {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return options[h % options.length];
}

export interface Nudge {
  /** Stabile Kennung (je Anlass genau eine Meldung, auch über mehrere Planungen hinweg). */
  id: string;
  kind: NudgeKind;
  at: Date;
  title: string;
  body: string;
  /** Wohin Antippen führt. */
  /** `today` mit `param` = Teil-ID: Outfit mit diesem Teil; `child` mit Kind-ID; `wardrobe` = Schrank-Reiter. */
  target: { to: 'today' | 'tomorrow' | 'diary' | 'recap' | 'trip' | 'plans' | 'week' | 'wardrobe' | 'child'; param?: string };
}

/** Zugestellte Meldung (für Tages-/Wochengrenze und „ungeöffnet“). */
export interface NudgeHistory {
  id: string;
  kind: NudgeKind;
  at: number;
  opened: boolean;
}

const PRIORITY: Record<NudgeKind, number> = Object.fromEntries(NUDGE_KINDS.map((k, i) => [k, i])) as Record<NudgeKind, number>;

function at(day: Date, hour: number, minute = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
}

function plusDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** In die Wachzeit schieben: vor 7 Uhr auf 7:30, ab 21 Uhr auf 20:00 desselben Tags. */
export function awake(d: Date): Date {
  if (d.getHours() < NUDGE_RULES.quietTo) return at(d, NUDGE_RULES.quietTo, 30);
  if (d.getHours() >= NUDGE_RULES.quietFrom) return at(d, NUDGE_RULES.quietFrom - 1, 0);
  return d;
}

/** Ist die Art gerade „seltener“ (die letzten drei zugestellten ungeöffnet)? */
export function isSlowed(kind: NudgeKind, history: readonly NudgeHistory[]): boolean {
  const last = history.filter((h) => h.kind === kind).sort((a, b) => a.at - b.at).slice(-NUDGE_RULES.unopened);
  return last.length === NUDGE_RULES.unopened && last.every((h) => !h.opened);
}

/**
 * Aus allen Anlässen die Meldungen wählen, die wirklich geplant werden: Ruhezeit, abgeschaltete Arten,
 * schon Zugestelltes, Tages- und Wochengrenze (inklusive der schon zugestellten), Wichtiges zuerst.
 */
export function planNudges(
  candidates: readonly Nudge[],
  opts: { now: Date; history: readonly NudgeHistory[]; disabled?: readonly NudgeKind[] },
): Nudge[] {
  const now = opts.now.getTime();
  const horizon = now + NUDGE_RULES.horizonDays * 86_400_000;
  const delivered = new Set(opts.history.map((h) => h.id));
  const times: number[] = opts.history.map((h) => h.at);
  const lastOfKind = new Map<NudgeKind, number>();
  for (const h of opts.history) lastOfKind.set(h.kind, Math.max(lastOfKind.get(h.kind) ?? 0, h.at));
  const slowed = new Set(NUDGE_KINDS.filter((k) => isSlowed(k, opts.history)));

  const pool = candidates
    .filter((c) => !opts.disabled?.includes(c.kind) && !delivered.has(c.id))
    .map((c) => ({ ...c, at: awake(c.at) }))
    .filter((c) => c.at.getTime() > now + 60_000 && c.at.getTime() <= horizon)
    .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || a.at.getTime() - b.at.getTime());

  const chosen: Nudge[] = [];
  for (const c of pool) {
    const ms = c.at.getTime();
    const day = isoDate(c.at);
    if (times.filter((x) => isoDate(new Date(x)) === day).length >= NUDGE_RULES.perDay) continue;
    // Rollendes Fenster: in den sieben Tagen bis einschließlich dieses Tags und in den sieben ab ihm.
    const week = 7 * 86_400_000;
    const before = times.filter((x) => x > ms - week && x <= ms).length;
    const after = times.filter((x) => x >= ms && x < ms + week).length;
    if (before >= NUDGE_RULES.perWeek || after >= NUDGE_RULES.perWeek) continue;
    if (slowed.has(c.kind) && ms - (lastOfKind.get(c.kind) ?? 0) < NUDGE_RULES.slowDays * 86_400_000) continue;
    chosen.push(c);
    times.push(ms);
    lastOfKind.set(c.kind, Math.max(lastOfKind.get(c.kind) ?? 0, ms));
  }
  return chosen.sort((a, b) => a.at.getTime() - b.at.getTime());
}

// ── Anlässe ─────────────────────────────────────────────────────────────────────

/** Abends, wenn die Serie läuft und heute noch nichts eingetragen ist (nur für heute, ein Eintrag plant neu). */
export function streakNudge(wearLog: readonly Pick<WearEntry, 'date'>[], now: Date): Nudge | null {
  const today = isoDate(now);
  const s = wearStreak(wearLog, today);
  if (s.loggedToday || s.current < 2) return null;
  const goal = STREAK_GOALS.find((g) => g === s.current + 1);
  return {
    id: `streak-${today}`,
    kind: 'streak',
    at: at(now, 19, 30),
    title: goal
      ? t('Noch ein Tag bis zu deiner {goal}-Tage-Serie', { goal })
      : variant(today, [tp(s.current, 'Deine Serie: 1 Tag', 'Deine Serie: {count} Tage'), tp(s.current, '1 Tag am Stück. Nicht abreißen lassen!', '{count} Tage am Stück. Nicht abreißen lassen!')]),
    body: goal
      ? t('Trag ein, was du heute anhast, dann steht die Serie.')
      : variant(today, [t('Trag noch ein, was du heute anhast, damit sie weiterläuft.'), t('Ein Tipp genügt: Was hattest du heute an?')]),
    target: { to: 'today' },
  };
}

/** Am 1. des nächsten Monats, wenn im laufenden Monat schon etwas eingetragen ist. */
export function recapNudge(wearLog: readonly Pick<WearEntry, 'date'>[], now: Date): Nudge | null {
  const today = isoDate(now);
  const month = today.slice(0, 7);
  if (recapTier(wearLog, month, today) === 'empty') return null;
  const first = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const name = new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString(locale(), { month: 'long' });
  return {
    id: `recap-${month}`,
    kind: 'recap',
    at: at(first, 10),
    title: variant(month, [t('Dein {month} in Outfits ist fertig', { month: name }), t('Dein {month}-Rückblick wartet auf dich', { month: name })]),
    body: variant(month, [
      t('Sieh dir an, was du im {month} am liebsten getragen hast.', { month: name }),
      t('Dein Lieblingsteil, deine Farben, deine Serie: alles auf einen Blick.'),
    ]),
    target: { to: 'recap', param: month },
  };
}

/** Drei Tage vor der Reise (solange nichts abgehakt ist) und am Vortag. */
export function tripNudges(trips: readonly Pick<Trip, 'id' | 'start' | 'city' | 'packed'>[], now: Date): Nudge[] {
  const today = isoDate(now);
  const out: Nudge[] = [];
  for (const trip of trips) {
    if (trip.start <= today) continue;
    const start = parseIso(trip.start);
    if (!trip.packed.length) {
      out.push({
        id: `trip3-${trip.id}`,
        kind: 'trip',
        at: at(plusDays(start, -3), 18),
        title: t('In 3 Tagen geht es nach {city}', { city: trip.city.name }),
        body: variant(trip.id, [
          t('Koffer packen? Deine Outfits für jeden Reisetag stehen schon.'),
          t('Ich habe deinen Koffer schon geplant: ein Outfit für jeden Tag, passend zum Wetter in {city}.', { city: trip.city.name }),
        ]),
        target: { to: 'trip', param: trip.id },
      });
    }
    out.push({
      id: `trip1-${trip.id}`,
      kind: 'trip',
      at: at(plusDays(start, -1), 18),
      title: t('Morgen geht es nach {city}', { city: trip.city.name }),
      body: variant(trip.id, [
        t('Sieh dir das Wetter am Ziel an und hak ab, was schon im Koffer ist.'),
        t('Letzter Check: Packliste abhaken, dann kann es losgehen. Gute Reise!'),
      ]),
      target: { to: 'trip', param: trip.id },
    });
  }
  return out;
}

/** Ab so viel Grad Unterschied (gefühlt) gilt es als Wetterumschwung. */
export const WEATHER_SWING_DEGREES = 6;

/**
 * Text mit den Hauptteilen des fertigen Looks („Ich habe dir die beige Chino mit dem weißen Hemd zusammengestellt.“).
 * Ohne Look `null`, dann bleibt der allgemeine Satz.
 */
export function lookSentence(id: string, look: readonly string[] | undefined): string | null {
  if (!look?.length) return null;
  if (look.length === 1) return variant(id, [t('{a} ist schon eingeplant. Jetzt ansehen?', { a: look[0] }), t('Ich habe dir einen Look mit {a} gebaut.', { a: look[0] })]);
  const p = { a: look[0], b: look[1] };
  return variant(id, [t('Ich habe dir {a} mit {b} zusammengestellt.', p), t('Dein Look steht schon: {a} und {b}.', p), t('Wie wäre es mit {a} und {b}? Liegt schon bereit.', p)]);
}

/** Am Vorabend, wenn es morgen deutlich kälter/wärmer wird oder Regen kommt. Mit Ort und Look, wenn bekannt. */
export function weatherNudge(
  today: DayWeather | undefined,
  tomorrow: DayWeather | undefined,
  now: Date,
  extra: { city?: string; look?: readonly string[] } = {},
): Nudge | null {
  if (!today || !tomorrow || today.date !== isoDate(now)) return null;
  const diff = Math.round(feltTemperature(tomorrow) - feltTemperature(today));
  const rain = isWet(tomorrow) && !isWet(today);
  const id = `weather-${tomorrow.date}`;
  const city = extra.city;
  let title: string;
  if (diff <= -WEATHER_SWING_DEGREES) {
    const degrees = -diff;
    if (city) title = rain ? t('Morgen wird es in {city} {degrees} Grad kälter, mit Regen', { city, degrees }) : t('Morgen wird es in {city} {degrees} Grad kälter', { city, degrees });
    else title = rain ? t('Morgen wird es {degrees} Grad kälter, mit Regen', { degrees }) : t('Morgen wird es {degrees} Grad kälter', { degrees });
  } else if (diff >= WEATHER_SWING_DEGREES) {
    const degrees = diff;
    if (city) title = rain ? t('Morgen wird es in {city} {degrees} Grad wärmer, mit Regen', { city, degrees }) : t('Morgen wird es in {city} {degrees} Grad wärmer', { city, degrees });
    else title = rain ? t('Morgen wird es {degrees} Grad wärmer, mit Regen', { degrees }) : t('Morgen wird es {degrees} Grad wärmer', { degrees });
  } else if (rain) {
    title = city ? variant(id, [t('Morgen regnet es in {city}', { city }), t('Regen in {city} morgen? Kein Problem.', { city })]) : t('Morgen regnet es');
  } else return null;
  return {
    id,
    kind: 'weather',
    at: at(now, 19),
    title,
    body: lookSentence(id, extra.look) ?? t('Dein Outfit für morgen ist schon angepasst. Jetzt ansehen?'),
    target: { to: 'tomorrow' },
  };
}

/**
 * Am Vorabend eines Termins aus dem Kalender (z. B. „Morgen Date um 19 Uhr“). Mit dem fertigen Look und,
 * wenn eines passt, einem Lieblingsteil, das lange nicht dran war („Wie wäre es mit der grünen Bluse?“).
 */
export function calendarNudge(
  pick: { keyword: string; start: Date | null } | null,
  tomorrow: string,
  now: Date,
  extra: { look?: readonly string[]; rediscover?: { name: string; weeks: number } } = {},
): Nudge | null {
  if (!pick || isoDate(plusDays(now, 1)) !== tomorrow) return null;
  const id = `cal-${tomorrow}`;
  const body = extra.rediscover
    ? t('Wie wäre es mit {name}? Hattest du seit {weeks} Wochen nicht an und es passt perfekt dazu.', extra.rediscover)
    : (lookSentence(id, extra.look) ?? t('Dein Look für morgen ist fertig. Jetzt ansehen?'));
  const time = pick.start ? pick.start.toLocaleTimeString(locale(), { hour: 'numeric', minute: pick.start.getMinutes() ? '2-digit' : undefined }) : null;
  return {
    id,
    kind: 'calendar',
    at: at(now, 19),
    title: time ? t('Morgen {event} um {time}', { event: pick.keyword, time }) : t('Morgen: {event}', { event: pick.keyword }),
    body,
    target: { to: 'tomorrow' },
  };
}

/** Zwei Tage vor dem Ende einer Probezeit. Ehrlich: Folgt ein bezahltes Abo, steht es so da. */
export function trialEndNudge(
  user: { storeTrial?: boolean; introTrial?: boolean; giftUntil?: number | null; planExpiresAt: number | null },
  now: Date,
): Nudge | null {
  const gift = !!user.giftUntil && user.giftUntil > now.getTime();
  const ends = gift ? user.giftUntil! : user.planExpiresAt;
  if (!ends || !(user.storeTrial || user.introTrial || gift)) return null;
  const paidFollows = !!user.storeTrial && !user.introTrial && !gift;
  const endDate = new Date(ends);
  const date = endDate.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
  return {
    id: `trial-${isoDate(endDate)}`,
    kind: 'trialEnd',
    at: at(plusDays(endDate, -2), 18),
    title: paidFollows ? t('In 2 Tagen beginnt dein Abo') : t('In 2 Tagen endet deine Probezeit'),
    body: paidFollows
      ? t('Deine Probezeit endet am {date}. Kündigen kannst du bis dahin jederzeit im Store.', { date })
      : t('Danach geht es kostenlos weiter, deine Teile bleiben. Mit Plus behältst du alles.'),
    target: { to: 'plans' },
  };
}

/** Jahresabo-Angebot nach Monat 1 und 3 (nur wenn der Store es anbietet; Preis und Ersparnis vom Store). */
export function yearlyOfferNudge(paidSince: number | null | undefined, now: Date, seen: readonly number[], offer: { price: string; saving: string | null } | null): Nudge | null {
  if (!paidSince || !offer) return null;
  const next = nextYearlySwitchAt(paidSince, now.getTime(), seen);
  if (!next) return null;
  return {
    id: `yearly-${next.stage}-${isoDate(new Date(paidSince))}`,
    kind: 'yearlyOffer',
    at: at(new Date(next.at), 11),
    title: yearlyOfferTitle(next.stage),
    body: offer.saving
      ? t('Wechsle aufs Jahresabo: die nächsten 11 Monate für {price}, du sparst {saving}.', offer)
      : t('Wechsle aufs Jahresabo: die nächsten 11 Monate für {price}.', offer),
    target: { to: 'plans', param: 'yearly' },
  };
}

export function yearlyOfferTitle(stage: YearlySwitchStage): string {
  return stage === 1 ? t('Du bist seit einem Monat dabei') : t('Du bist seit drei Monaten dabei');
}

/** Kostenlose Stufe: höchstens einmal pro Woche eine Kostprobe, an einem passenden Tag. */
export function tasterNudge(log: TasterLog | undefined, now: Date): Nudge | null {
  const today = isoDate(now);
  const days = (target: number) => (target - now.getDay() + 7) % 7 || 7;
  if (tasterState('trip', log, today) === 'available') {
    const day = plusDays(now, days(6));
    return {
      id: `taster-trip-${isoDate(day)}`,
      kind: 'taster',
      at: at(day, 10),
      title: t('Verreist du bald?'),
      body: t('Einmal gratis: Tuckly packt deinen ersten Koffer aus deinem Schrank, passend zum Wetter am Ziel.'),
      target: { to: 'trip' },
    };
  }
  if (tasterState('weekPlan', log, today) === 'available') {
    const day = plusDays(now, days(0));
    return {
      id: `taster-week-${isoDate(day)}`,
      kind: 'taster',
      at: at(day, 17),
      title: t('Deine Woche in einem Zug planen?'),
      body: t('Einmal gratis: Plane alle Outfits der kommenden Woche, abgestimmt auf deine Anlässe.'),
      target: { to: 'week' },
    };
  }
  return null;
}

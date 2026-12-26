import { locale, t, tp } from '../i18n';
import { isBabyAge, babyAdvice } from './babyDress';
import { isoDate, seasonOf } from './catalog';
import { activeChildren, childKindName, childSeason, childStock, gapLabel, growthCheck, pieceCount, type ChildItemKind, type FamilyDoc } from './children';
import { variant, type Nudge } from './nudges';
import { paidFor } from './quantity';
import { daysBetween } from './rotation';
import { fitsSeason, seasonStart, seasonSwapOffer } from './seasonSwap';
import { combinableWith } from './shopCheck';
import type { Garment, OccasionId, Season } from './types';

/**
 * Persönliche Hinweise aus dem eigenen Schrank (reine Planung, ohne Geräte-API): Lieblingsteile, die lange
 * hängen, neue Teile, Jahrestage, Saisonwechsel, Wochenstart und Kinder. Jede Meldung nennt etwas Konkretes
 * (Teil, Ort, Kind, Größe) und bringt direkt zur passenden Stelle. Die Spielregeln (höchstens eine am Tag,
 * vier in der Woche, Ruhezeit, seltener bei Ungeöffnetem) gelten über `planNudges` für alle zusammen.
 */

type Fields = Pick<Garment, 'id' | 'name' | 'category' | 'subcategory' | 'colors' | 'pattern' | 'styleTags' | 'formality' | 'occasions' | 'seasons' | 'favorite' | 'wearCount' | 'lastWornAt' | 'createdAt' | 'archivedAt' | 'storedAt' | 'demo' | 'price' | 'quantity'>;

const DAY = 86_400_000;

function at(day: Date, hour: number, minute = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
}
function plusDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
}
/** Nächster Wochentag (0 = Sonntag) ab morgen. */
function nextWeekday(now: Date, weekday: number): Date {
  return plusDays(now, (weekday - now.getDay() + 7) % 7 || 7);
}
/** Anzeigename wie im Schrank (Possessiv und Artikel passen nicht in allen Sprachen). */
const nameOf = (g: Pick<Garment, 'name'>) => g.name.trim();

const wearable = <T extends Fields>(garments: readonly T[]) => garments.filter((g) => !g.archivedAt && !g.storedAt && !g.demo);

// ── Lieblingsteil, das lange hängt ──────────────────────────────────────────────

/** Ab so vielen Tagen ohne Tragen fällt ein beliebtes Teil auf. */
export const REDISCOVER_DAYS = 42;

/**
 * Ein Teil, das früher gern getragen wurde (Favorit oder mindestens dreimal), jetzt zur Jahreszeit passt und seit
 * sechs Wochen hängt. Mit Anlass: nur Teile, die dazu passen. Das meistgetragene gewinnt.
 */
export function rediscoverPick<T extends Fields>(garments: readonly T[], today: string, occasion?: OccasionId): { garment: T; weeks: number } | null {
  const season = seasonOf(new Date(`${today}T12:00:00`));
  let best: { garment: T; weeks: number; score: number } | null = null;
  for (const g of wearable(garments)) {
    if (!g.lastWornAt || !(g.favorite || g.wearCount >= 3)) continue;
    if (!fitsSeason(g, season)) continue;
    if (occasion && !g.occasions.includes(occasion)) continue;
    const idle = daysBetween(g.lastWornAt, today);
    if (idle < REDISCOVER_DAYS) continue;
    const score = g.wearCount + (g.favorite ? 5 : 0);
    if (!best || score > best.score) best = { garment: g, weeks: Math.floor(idle / 7), score };
  }
  return best ? { garment: best.garment, weeks: best.weeks } : null;
}

/** Freitagnachmittag: „Die grüne Bluse hattest du lange nicht an. Wie wäre es am Wochenende?“ Einmal je Teil und Monat. */
export function rediscoverNudge(garments: readonly Fields[], now: Date): Nudge | null {
  const pick = rediscoverPick(garments, isoDate(now));
  if (!pick) return null;
  const day = nextWeekday(now, 5);
  const id = `rediscover-${pick.garment.id}-${isoDate(day).slice(0, 7)}`;
  const name = nameOf(pick.garment);
  return {
    id,
    kind: 'rediscover',
    at: at(day, 16, 30),
    title: variant(id, [
      t('{name} vermisst dich', { name }),
      t('Lange nicht gesehen: {name}', { name }),
      t('{name} hattest du seit {weeks} Wochen nicht an', { name, weeks: pick.weeks }),
    ]),
    body: variant(id, [
      t('Zieh es doch am Wochenende an. Ich habe dir schon einen Look damit gebaut.'),
      t('Wie wäre es fürs Wochenende? Ein Tipp und der Look damit steht.'),
    ]),
    target: { to: 'today', param: pick.garment.id },
  };
}

// ── Neues Teil ──────────────────────────────────────────────────────────────────

/** Am Abend nach dem Anlegen: „Neu im Schrank: Blazer. Passt zu 7 deiner Teile.“ Nur das neueste, noch ungetragene Teil. */
export function newPieceNudge(garments: readonly Fields[], now: Date): Nudge | null {
  const list = wearable(garments);
  const fresh = list
    .filter((g) => g.wearCount === 0 && now.getTime() - g.createdAt < 2 * DAY && now.getTime() >= g.createdAt)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!fresh) return null;
  const count = combinableWith(fresh, list).length;
  if (count < 3) return null;
  const created = new Date(fresh.createdAt);
  const day = plusDays(created, 1);
  const name = nameOf(fresh);
  const id = `new-${fresh.id}`;
  return {
    id,
    kind: 'newPiece',
    at: at(day, 18),
    title: variant(id, [t('Neu im Schrank: {name}', { name }), t('{name} ist eingezogen', { name })]),
    body: variant(id, [
      tp(count, 'Passt zu einem deiner Teile. Dein erster Look damit wartet.', 'Passt zu {count} deiner Teile. Dein erster Look damit wartet.'),
      tp(count, 'Lässt sich mit einem deiner Teile kombinieren. Lust auf den ersten Look?', 'Lässt sich mit {count} deiner Teile kombinieren. Lust auf den ersten Look?'),
    ]),
    target: { to: 'today', param: fresh.id },
  };
}

// ── Jahrestag ───────────────────────────────────────────────────────────────────

/** Ein Jahr im Schrank und oft getragen (mindestens fünfmal oder Favorit): kleine Feier mit Kosten pro Tragen. */
export function anniversaryNudge(garments: readonly Fields[], now: Date, horizonDays = 14): Nudge | null {
  const end = now.getTime() + horizonDays * DAY;
  let best: { g: Fields; when: Date; years: number } | null = null;
  for (const g of wearable(garments)) {
    if (!(g.wearCount >= 5 || (g.favorite && g.wearCount >= 2))) continue;
    const c = new Date(g.createdAt);
    for (const year of [now.getFullYear(), now.getFullYear() + 1]) {
      const when = at(new Date(year, c.getMonth(), c.getDate()), 10);
      const years = year - c.getFullYear();
      if (years < 1 || when.getTime() <= now.getTime() || when.getTime() > end) continue;
      if (!best || g.wearCount > best.g.wearCount) best = { g, when, years };
    }
  }
  if (!best) return null;
  const { g, when, years } = best;
  const name = nameOf(g);
  const id = `anniv-${g.id}-${when.getFullYear()}`;
  const perWear = g.price && g.wearCount ? (paidFor(g) / g.wearCount).toLocaleString(locale(), { style: 'currency', currency: 'EUR' }) : null;
  return {
    id,
    kind: 'anniversary',
    at: when,
    title: tp(years, 'Ein Jahr mit {name}', '{count} Jahre mit {name}', { name }),
    body: perWear
      ? t('{times}-mal getragen, nur noch {price} pro Tragen. Ein echtes Lieblingsteil.', { times: g.wearCount, price: perWear })
      : t('{times}-mal getragen. Ein echtes Lieblingsteil, heute wieder?', { times: g.wearCount }),
    target: { to: 'today', param: g.id },
  };
}

// ── Saisonwechsel ───────────────────────────────────────────────────────────────

function seasonTitle(season: Season, id: string): string {
  switch (season) {
    case 'winter':
      return variant(id, [t('Es wird kalt: Zeit für die warmen Sachen'), t('Winter im Anmarsch: Pullis nach vorn!')]);
    case 'spring':
      return variant(id, [t('Der Frühling kommt: Zeit für leichtere Sachen'), t('Frühling im Schrank? Die dicken Sachen können Pause machen.')]);
    case 'summer':
      return variant(id, [t('Sommer! Zeit für die luftigen Teile'), t('Es wird warm: Sommersachen nach vorn')]);
    case 'autumn':
      return variant(id, [t('Herbst im Anmarsch: Zeit für Jacken und Strick'), t('Die ersten kühlen Tage kommen')]);
  }
}

/**
 * Zum Beginn einer Jahreszeit (oder, wenn sie schon läuft und der Schrank es noch nicht erledigt hat, morgen):
 * eingelagerte Teile zurückholen bzw. die der vergangenen Jahreszeit einlagern. Einmal je Jahreszeit.
 */
export function seasonNudge(garments: readonly Pick<Garment, 'id' | 'seasons' | 'archivedAt' | 'storedAt'>[], now: Date, answered: string | undefined, horizonDays = 14): Nudge | null {
  const current = seasonStart(now);
  const nextDate = [1, 2, 3, 4].map((m) => new Date(now.getFullYear(), now.getMonth() + m, 1)).find((d) => seasonStart(d).key !== current.key)!;
  const candidates: Date[] = [];
  if (current.key !== answered) candidates.push(at(plusDays(now, 1), 18));
  if (nextDate.getTime() - now.getTime() <= horizonDays * DAY) candidates.push(at(nextDate, 10));
  for (const when of candidates) {
    const offer = seasonSwapOffer(garments, when, answered);
    if (!offer) continue;
    const id = `season-${offer.key}`;
    const back = offer.returnIds.length;
    return {
      id,
      kind: 'season',
      at: when,
      title: seasonTitle(offer.season, id),
      body: back
        ? tp(back, 'Ein eingelagertes Teil passt wieder. Mit einem Tipp ist es zurück im Schrank.', '{count} eingelagerte Teile passen wieder. Mit einem Tipp sind sie zurück im Schrank.')
        : tp(offer.storeIds.length, 'Ein Teil passt gerade nicht zur Jahreszeit. Einlagern schafft Platz für deine Looks.', '{count} Teile passen gerade nicht zur Jahreszeit. Einlagern schafft Platz für deine Looks.'),
      target: { to: 'wardrobe' },
    };
  }
  return null;
}

// ── Wochenstart ─────────────────────────────────────────────────────────────────

/**
 * Sonntag 17 Uhr, wenn für die kommende Woche noch nichts geplant ist. Mit Termin- oder Regenhinweis, wenn bekannt.
 * `planned` = Tage (JJJJ-MM-TT) mit festgelegtem Outfit.
 */
/** Der Sonntag, an dem der Wochenstart-Hinweis käme (heute vor 17 Uhr, sonst der nächste). */
export function weekStartSunday(now: Date): Date {
  return now.getDay() === 0 && now.getHours() < 17 ? now : nextWeekday(now, 0);
}

export function weekStartNudge(now: Date, planned: readonly string[], hints: { events?: number; rainDay?: string } = {}): Nudge | null {
  const sunday = weekStartSunday(now);
  const monday = plusDays(sunday, 1);
  const week = Array.from({ length: 7 }, (_, i) => isoDate(plusDays(monday, i)));
  if (week.some((d) => planned.includes(d))) return null;
  const id = `week-${isoDate(monday)}`;
  let body: string;
  if (hints.events) body = tp(hints.events, 'Ein Termin steht an. Plan die Woche in zwei Minuten, dann sind die Morgen entspannt.', '{count} Termine stehen an. Plan die Woche in zwei Minuten, dann sind die Morgen entspannt.');
  else if (hints.rainDay) body = t('Am {day} soll es regnen. Plan die Woche jetzt, dann bist du für alles angezogen.', { day: hints.rainDay });
  else body = variant(id, [t('Sieben Looks, ein Tipp: Plan deine Woche, dann sind die Morgen entspannt.'), t('Deine Looks für die Woche sind in zwei Minuten geplant.')]);
  return {
    id,
    kind: 'weekStart',
    at: at(sunday, 17),
    title: variant(id, [t('Neue Woche, neue Looks'), t('Bereit für die Woche?'), t('Was ziehst du diese Woche an?')]),
    body,
    target: { to: 'week' },
  };
}

// ── Kinder ──────────────────────────────────────────────────────────────────────

/** Warme Teile, die vor der Kälte da sein sollten (eines aus jeder Gruppe). */
const COLD_GROUPS: readonly ChildItemKind[][] = [['winter_jacket', 'overall'], ['hat_warm'], ['boots'], ['mittens']];
/** Unter so viel Grad (gefühlt) gilt es für die Kälte-Meldung als kalt. */
export const CHILD_COLD_DEGREES = 5;
/** Ab so vielen zu klein gewordenen Teilen lohnt der Hinweis aufs Aussortieren. */
export const CHILD_OUTGROWN_MIN = 5;

/**
 * Hinweise je Kind: neue Größe in Sicht (mit dem, was fehlt), Größe prüfen, Aussortieren, fehlende Wintersachen
 * vor der Kälte und beim Baby ein Blick auf die Anzieh-Hilfe, wenn es morgen draußen sehr kalt wird.
 * `tomorrowFelt` = gefühlte Höchsttemperatur morgen (nur mit Live-Wetter). Babys nur mit `baby` (Schalter des Servers).
 */
export function childNudges(doc: FamilyDoc, now: Date, opts: { tomorrowFelt?: number; baby?: boolean } = {}): Nudge[] {
  const today = isoDate(now);
  const out: Nudge[] = [];
  const saturday = nextWeekday(now, 6);
  const sunday = nextWeekday(now, 0);
  for (const child of activeChildren(doc)) {
    const stock = childStock(doc, child.id);
    const check = growthCheck(child, stock, today);
    const name = child.name;
    const target = { to: 'child' as const, param: child.id };
    const baby = isBabyAge(child, today);

    if (check.upcoming) {
      const { size, gaps, have } = check.upcoming;
      const id = `child-grow-${child.id}-${size}`;
      const top = gaps[0];
      out.push({
        id,
        kind: 'children',
        at: at(saturday, 10),
        title: variant(id, [t('{name} wächst bald in Größe {size}', { name, size }), t('Bald Größe {size} für {name}?', { name, size })]),
        body: top
          ? have
            ? tp(have, 'Für {size} hast du schon ein Teil. Am meisten fehlt noch: {gap}.', 'Für {size} hast du schon {count} Teile. Am meisten fehlt noch: {gap}.', { size, gap: gapLabel(top) })
            : t('Für {size} ist noch nichts da. Fang am besten mit {gap} an.', { size, gap: gapLabel(top) })
          : t('Für {size} ist schon alles da. Schön vorgesorgt!', { size }),
        target,
      });
    } else if (check.suggestSize) {
      const id = `child-size-${child.id}-${check.suggestSize}`;
      out.push({
        id,
        kind: 'children',
        at: at(saturday, 10),
        title: t('Passt {name} noch Größe {size}?', { name, size: child.size }),
        body: t('In dem Alter tragen viele schon {next}. Kurz anprobieren, dann zeige ich dir, was fehlt.', { next: check.suggestSize }),
        target,
      });
    }

    const outgrown = pieceCount(check.outgrown);
    if (outgrown >= CHILD_OUTGROWN_MIN) {
      out.push({
        id: `child-out-${child.id}-${child.size}`,
        kind: 'children',
        at: at(sunday, 11),
        title: t('Zeit zum Aussortieren'),
        body: tp(outgrown, 'Ein Teil ist {name} zu klein geworden. Weitergeben oder verkaufen?', '{count} Teile sind {name} zu klein geworden. Weitergeben, aufheben oder verkaufen?', { name }),
        target,
      });
    }

    // Kälte: wenn es morgen kalt wird oder die kalte Jahreszeit in den nächsten zwei Wochen beginnt.
    const coldSoon = (opts.tomorrowFelt != null && opts.tomorrowFelt < CHILD_COLD_DEGREES) || (childSeason(today) === 'warm' && childSeason(isoDate(plusDays(now, 14))) === 'cold');
    if (coldSoon) {
      const groups = baby ? COLD_GROUPS.slice(0, 2) : COLD_GROUPS;
      const missing = groups.find((kinds) => !stock.some((i) => i.size === child.size && kinds.includes(i.kind)));
      if (missing) {
        const item = childKindName(missing[0]);
        const when = opts.tomorrowFelt != null && opts.tomorrowFelt < CHILD_COLD_DEGREES ? at(now, 18) : at(saturday, 10);
        out.push({
          id: `child-cold-${child.id}-${child.size}-${missing[0]}-${today.slice(0, 4)}`,
          kind: 'children',
          at: when,
          title: t('Es wird kalt: Fehlt {name} noch etwas?', { name }),
          body: t('{item} in Größe {size} ist noch nicht eingetragen. Schon besorgt?', { size: child.size, item }),
          target,
        });
      }
    }

    // Baby: nur feste Regeln, keine Empfehlung in der Meldung selbst (die Anzieh-Hilfe fragt nach Besonderheiten).
    if (baby && opts.baby && opts.tomorrowFelt != null && opts.tomorrowFelt < 3) {
      const advice = babyAdvice(child, stock, { situation: 'outside', temp: opts.tomorrowFelt });
      const lack = advice.lines.find((l) => !l.item);
      out.push({
        id: `baby-cold-${child.id}-${isoDate(plusDays(now, 1))}`,
        kind: 'children',
        at: at(now, 18, 30),
        title: t('Morgen nur {temp} °C: so packst du {name} warm ein', { temp: Math.round(opts.tomorrowFelt), name }),
        body: lack
          ? t('Sieh dir die Anzieh-Hilfe für draußen an. In Größe {size} fehlt noch: {item}.', { size: child.size, item: childKindName(lack.kinds[0]) })
          : t('Sieh dir die Anzieh-Hilfe für draußen an. Alles Nötige ist im Schrank.'),
        target,
      });
    }
  }
  return out;
}

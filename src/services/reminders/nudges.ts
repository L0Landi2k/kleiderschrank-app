import { defaultOccasion } from '@/components/outfit/dates';
import { isoDate } from '@/domain/catalog';
import { pickDayOccasion } from '@/domain/calendarOccasion';
import { forWardrobe } from '@/domain/gender';
import {
  calendarNudge,
  planNudges,
  recapNudge,
  streakNudge,
  tasterNudge,
  trialEndNudge,
  tripNudges,
  weatherNudge,
  yearlyOfferNudge,
  type Nudge,
  type NudgeHistory,
} from '@/domain/nudges';
import { currentOccasions, resolveOccasion } from '@/domain/occasions';
import { yearlySwitchSaving } from '@/domain/offers';
import { laundryOn, wornOrPlanned } from '@/domain/laundry';
import { suggestOutfits } from '@/domain/outfitEngine';
import { anniversaryNudge, childNudges, newPieceNudge, rediscoverNudge, rediscoverPick, seasonNudge, weekStartNudge, weekStartSunday } from '@/domain/personalNudges';
import { formatEur, PLANS } from '@/domain/plans';
import { tasterTripId } from '@/domain/tasters';
import { wearableNow } from '@/domain/seasonSwap';
import type { DayWeather } from '@/domain/weather';
import type { Garment, OccasionId } from '@/domain/types';
import { feltTemperature, isWet, weatherAdvice, weatherFor } from '@/domain/weather';
import { locale } from '@/i18n';
import { calendarAvailable, calendarPermission, eventsBetween } from '@/services/calendar';
import { track } from '@/services/metrics';
import { loadSpecialOffer } from '@/services/purchases';
import { activeGarments } from '@/domain/rotation';
import { currentPlan, hasFeature, useAccount } from '@/store/account';
import { useFamilyStore } from '@/store/family';
import { useReminders } from '@/store/reminders';
import { useTrips } from '@/store/trips';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { useWeather } from '@/store/weather';

/**
 * Sammelt die Anlässe für weitere Hinweise aus den Speichern der App und wählt nach den Spielregeln aus
 * (`planNudges`). Abo-Hinweise (Reise, Termin, Wetter, Jahresabo) nur mit der jeweiligen Funktion.
 */

/** Zugestellte Hinweise aus „geplant“ ins Protokoll schieben (der Zeitpunkt ist vorbei). */
export function settleDelivered(now: number): NudgeHistory[] {
  const { nudgeScheduled, nudgeLog, set } = useReminders.getState();
  const delivered = nudgeScheduled.filter((n) => n.at <= now);
  const keepFrom = now - 60 * 86_400_000;
  const log = [...nudgeLog, ...delivered.map((n) => ({ ...n, opened: false }))].filter((h) => h.at >= keepFrom).slice(-60);
  // Kennzahlen: zugestellt je Art (Öffnungsquote in der Auswertung).
  for (const n of delivered) track('nudge_sent', n.kind);
  if (delivered.length || log.length !== nudgeLog.length) set({ nudgeLog: log, nudgeScheduled: nudgeScheduled.filter((n) => n.at > now) });
  return log;
}

/** Antippen eines Hinweises: als geöffnet merken (zählt gegen „ungeöffnet in Folge“). */
export function markNudgeOpened(id: string): void {
  const { nudgeScheduled, nudgeLog, set } = useReminders.getState();
  const known = nudgeLog.find((h) => h.id === id);
  const kindOf = known?.kind ?? nudgeScheduled.find((n) => n.id === id)?.kind;
  if (kindOf) track('nudge_open', kindOf);
  if (known) {
    set({ nudgeLog: nudgeLog.map((h) => (h.id === id ? { ...h, opened: true } : h)) });
    return;
  }
  const planned = nudgeScheduled.find((n) => n.id === id);
  if (planned) set({ nudgeLog: [...nudgeLog, { ...planned, at: Math.min(planned.at, Date.now()), opened: true }], nudgeScheduled: nudgeScheduled.filter((n) => n.id !== id) });
}

/** Hauptteile (Kleid bzw. Oberteil + Hose/Rock) eines Outfits als Namen für den Hinweistext. */
function mainNames(items: Garment[]): string[] {
  const dress = items.find((g) => g.category === 'dresses');
  const top = items.find((g) => g.category === 'tops');
  const bottom = items.find((g) => g.category === 'bottoms');
  const extra = items.find((g) => g.category === 'outerwear') ?? items.find((g) => g.category === 'shoes');
  const list = dress ? [dress, extra] : [top, bottom];
  return list.filter((g): g is Garment => !!g).map((g) => g.name.trim()).filter(Boolean);
}

/**
 * Der erste Vorschlag für morgen, so wie „Heute → Morgen“ ihn rechnet (gleicher Anlass, gleiches Wetter, erster Startwert),
 * damit der Hinweis genau die Teile nennt, die beim Antippen erscheinen. Fehler oder zu wenig Teile: kein Look.
 */
function tomorrowLook(now: Date, opts: { occasion?: OccasionId; weather?: DayWeather } = {}): string[] | undefined {
  try {
    const w = useWardrobe.getState();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const pool = wearableNow(forWardrobe(activeGarments(w.garments), w.profile.wardrobeType));
    const advice = opts.weather ? weatherAdvice(opts.weather) : undefined;
    const [first] = suggestOutfits(pool, w.prefs, {
      occasion: resolveOccasion(opts.occasion ?? defaultOccasion(tomorrow), w.customOccasions),
      seed: 1,
      today: isoDate(tomorrow),
      bagMode: w.profile.wardrobeType === 'men' ? 'optional' : 'preferred',
      lastSuggested: w.lastSuggested,
      count: 1,
      unavailableIds: new Set(laundryOn(pool, wornOrPlanned(w.wearLog, w.planned, isoDate(now)), isoDate(tomorrow), w.profile.laundryDays).keys()),
      weather: advice && opts.weather && { season: advice.season, outer: advice.outer, rain: advice.rain, temp: feltTemperature(opts.weather) },
    });
    if (!first) return undefined;
    const byId = new Map(pool.map((g) => [g.id, g]));
    const names = mainNames(first.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g));
    return names.length ? names : undefined;
  } catch {
    return undefined;
  }
}

/** Live-Wetter für heute und morgen am Wohnort (nur wenn frisch geladen). */
function homeWeather(now: Date): { today?: DayWeather; tomorrow?: DayWeather; city?: string; days: DayWeather[] } {
  const w = useWeather.getState();
  const key = w.city ? `${w.city.lat},${w.city.lon}` : '';
  if (!key || w.fetchedFor !== key) return { days: [] };
  const tomorrow = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  return { today: weatherFor(w.days, isoDate(now)), tomorrow: weatherFor(w.days, tomorrow), city: w.city?.name, days: w.days };
}

type CalendarEvents = Awaited<ReturnType<typeof eventsBetween>>;

async function calendarEvents(from: Date, days: number): Promise<CalendarEvents | null> {
  // Der Schalter in Tuckly zählt, nicht nur die Erlaubnis des Handys: ausgeschaltet heißt, der Kalender wird nicht gelesen.
  if (!useSettings.getState().loaded) await useSettings.getState().load();
  if (!useSettings.getState().calendarHints) return null;
  if (!calendarAvailable() || (await calendarPermission()) !== 'granted') return null;
  try {
    return await eventsBetween(from, new Date(from.getFullYear(), from.getMonth(), from.getDate() + days));
  } catch {
    return null;
  }
}

async function calendarCandidate(now: Date, weather: DayWeather | undefined): Promise<Nudge | null> {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const events = await calendarEvents(start, 1);
  if (!events) return null;
  const w = useWardrobe.getState();
  const pick = pickDayOccasion(events, start, currentOccasions(w.customOccasions, w.wearLog, w.planned, now), { wholeDayOnly: true });
  if (!pick) return null;
  const again = rediscoverPick(activeGarments(w.garments), isoDate(now), pick.occasion);
  return calendarNudge(pick, isoDate(start), now, {
    look: tomorrowLook(now, { occasion: pick.occasion, weather }),
    rediscover: again ? { name: again.garment.name.trim(), weeks: again.weeks } : undefined,
  });
}

/** Sonntags: Termine der kommenden Woche zählen bzw. den ersten Regentag nennen. */
async function weekStartCandidate(now: Date, days: readonly DayWeather[]): Promise<Nudge | null> {
  const planned = useWardrobe.getState().planned.map((p) => p.date);
  const sunday = weekStartSunday(now);
  const monday = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 1);
  const events = await calendarEvents(monday, 7);
  const { customOccasions, wearLog, planned: plans } = useWardrobe.getState();
  const custom = currentOccasions(customOccasions, wearLog, plans, now);
  const eventDays = new Set<string>();
  for (let i = 0; i < 7 && events; i++) {
    const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    if (pickDayOccasion(events, day, custom)) eventDays.add(isoDate(day));
  }
  const rain = days.find((d) => d.date >= isoDate(monday) && isWet(d));
  const rainDay = rain ? new Date(`${rain.date}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long' }) : undefined;
  return weekStartNudge(now, planned, { events: eventDays.size || undefined, rainDay });
}

async function yearlyCandidate(now: Date): Promise<Nudge | null> {
  const status = useAccount.getState().status;
  const user = status?.user;
  if (!user || user.billingPeriod !== 'month' || user.storeTrial || !user.paidSince || (user.plan !== 'plus' && user.plan !== 'premium')) return null;
  const seen = useWardrobe.getState().profile.yearlyOfferSeen ?? [];
  const special = await loadSpecialOffer('yearlySwitch', user.plan, 'year');
  if (!special) return null;
  const saving = yearlySwitchSaving(user.plan, PLANS[user.plan].priceMonthEur, special.discount?.price ?? (special.option ? (special.option.pricingPhases[0]?.price.amountMicros ?? 0) / 1e6 : undefined));
  // Ersparnis nur nennen, wenn der Store-Preis in Euro bekannt ist (sonst ohne Betrag).
  const euro = special.priceString.includes('€');
  return yearlyOfferNudge(user.paidSince, now, seen, { price: special.priceString, saving: euro && saving ? formatEur(saving) : null });
}

/** Alle Anlässe für die nächsten zwei Wochen, nach den Spielregeln ausgewählt. */
export async function plannedNudges(now: Date, history: readonly NudgeHistory[]): Promise<Nudge[]> {
  const wardrobe = useWardrobe.getState();
  const trips = useTrips.getState().trips;
  const status = useAccount.getState().status;
  const free = currentPlan(status)?.id === 'free';
  const candidates: (Nudge | null)[] = [streakNudge(wardrobe.wearLog, now), recapNudge(wardrobe.wearLog, now)];

  if (status?.user) candidates.push(trialEndNudge(status.user, now));
  // Reisen: mit Abo alle, mit der Kostprobe die eine.
  const tasterTrip = tasterTripId(wardrobe.profile.tasters, trips);
  const tripList = hasFeature('trip', status) ? trips : trips.filter((t) => t.id === tasterTrip);
  candidates.push(...tripNudges(tripList, now));
  const live = hasFeature('liveWeather', status) ? homeWeather(now) : { days: [] as DayWeather[] };
  if (live.today && live.tomorrow) {
    const swing = weatherNudge(live.today, live.tomorrow, now);
    // Den Look nur rechnen, wenn es überhaupt einen Wetterhinweis gibt.
    candidates.push(swing && weatherNudge(live.today, live.tomorrow, now, { city: live.city, look: tomorrowLook(now, { weather: live.tomorrow }) }));
  }
  if (hasFeature('moreSuggestions', status)) candidates.push(await calendarCandidate(now, live.tomorrow));
  candidates.push(await yearlyCandidate(now).catch(() => null));
  if (free) candidates.push(tasterNudge(wardrobe.profile.tasters, now));

  // Persönliches aus dem eigenen Schrank (ohne KI, ohne Server).
  const garments = activeGarments(wardrobe.garments);
  candidates.push(rediscoverNudge(garments, now), newPieceNudge(garments, now), anniversaryNudge(garments, now));
  candidates.push(seasonNudge(wardrobe.garments, now, wardrobe.profile.seasonPromptDone));
  if (hasFeature('weekPlan', status)) candidates.push(await weekStartCandidate(now, live.days).catch(() => null));

  // Kinder: nur, wenn es Kinderprofile gibt (Familie/Premium, Server meldet sie).
  const family = useFamilyStore.getState();
  if (family.info?.enabled && family.doc.children.some((c) => !c.deletedAt)) {
    const felt = live.tomorrow ? feltTemperature(live.tomorrow) : undefined;
    candidates.push(...childNudges(family.doc, now, { tomorrowFelt: felt, baby: !!family.info.baby }));
  }

  return planNudges(
    candidates.filter((c): c is Nudge => c != null),
    { now, history, disabled: useReminders.getState().nudgeOff },
  );
}


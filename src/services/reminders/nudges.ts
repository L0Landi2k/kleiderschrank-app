import { isoDate } from '@/domain/catalog';
import { pickDayOccasion } from '@/domain/calendarOccasion';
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
import { yearlySwitchSaving } from '@/domain/offers';
import { formatEur, PLANS } from '@/domain/plans';
import { tasterTripId } from '@/domain/tasters';
import { weatherFor } from '@/domain/weather';
import { calendarAvailable, calendarPermission, eventsBetween } from '@/services/calendar';
import { track } from '@/services/metrics';
import { loadSpecialOffer } from '@/services/purchases';
import { currentPlan, hasFeature, useAccount } from '@/store/account';
import { useReminders } from '@/store/reminders';
import { useTrips } from '@/store/trips';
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

async function calendarCandidate(now: Date): Promise<Nudge | null> {
  if (!calendarAvailable() || (await calendarPermission()) !== 'granted') return null;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  try {
    const events = await eventsBetween(start, end);
    return calendarNudge(pickDayOccasion(events, start, useWardrobe.getState().customOccasions), isoDate(start), now);
  } catch {
    return null;
  }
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
  if (hasFeature('liveWeather', status)) {
    const w = useWeather.getState();
    const key = w.city ? `${w.city.lat},${w.city.lon}` : '';
    if (key && w.fetchedFor === key) {
      const today = isoDate(now);
      const tomorrow = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      candidates.push(weatherNudge(weatherFor(w.days, today), weatherFor(w.days, tomorrow), now));
    }
  }
  if (hasFeature('moreSuggestions', status)) candidates.push(await calendarCandidate(now));
  candidates.push(await yearlyCandidate(now).catch(() => null));
  if (free) candidates.push(tasterNudge(wardrobe.profile.tasters, now));

  return planNudges(
    candidates.filter((c): c is Nudge => c != null),
    { now, history, disabled: useReminders.getState().nudgeOff },
  );
}


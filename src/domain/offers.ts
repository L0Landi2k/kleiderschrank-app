/**
 * Angebote rund ums Abo (reine Logik, App **und** Server): Geschenkmonate für Einladungen und Partner,
 * Wechsel aufs Jahresabo, Rückhol-Angebot. Was davon im Store gekauft wird, richtet Andreas in App Store
 * Connect, Play Console und RevenueCat ein (Kennungen unten, Schritte in `docs/store-release.md`).
 * Fehlt ein Angebot im Store, zeigt die App es einfach nicht an.
 */

import type { BillingPeriod, PlanId } from './plans';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Geschenkmonat (Einladung, Partner): so lange gilt Plus mit den kleinen Mengen der Probezeit. */
export const GIFT_DAYS = 30;

/** Anlässe für einen Geschenkmonat. */
export const GIFT_KINDS = ['invitee', 'inviter', 'partner'] as const;
export type GiftKind = (typeof GIFT_KINDS)[number];

/** Höchstens so viele Gratismonate bekommt eine Einladende über Einladungen (auf Lebenszeit). */
export const MAX_INVITER_MONTHS = 10;

/**
 * Kennungen der Store-Angebote. Google: Tag am Angebot (Play Console → Abo → Basisplan → Angebot → Tags);
 * Apple: Kennung des Werbeangebots (Promotional Offer) bzw. Win-back-Angebots am Produkt.
 */
export const STORE_OFFER_IDS = {
  /** Jahresabo statt Monatsabo, nach Monat 1 und 3: 49,99 € (Plus) bzw. 84,99 € (Premium) fürs erste Jahr. */
  yearlySwitch: 'jahreswechsel',
  /** Einladungs-Angebot für Eingeladene: 1 Monat Plus gratis (Google: Angebot am Monats-Basisplan; Apple: Angebotscode, Server `INVITE_OFFER_CODE_IOS`). */
  invite: 'einladung',
  /** Rückhol-Angebot für Ehemalige: 1 Monat Plus für 1,99 €. */
  winBack: 'rueckkehr',
  /** Kündigungs-Angebot im RevenueCat-Kundencenter: 2 Monate zum halben Preis (nur zur Einrichtung, die App fragt es nicht ab). */
  cancelOffer: 'halbpreis',
} as const;

/** Preise der Angebote in Euro (Anzeige, falls der Store keinen Preis liefert; maßgeblich ist der Store). */
export const OFFER_PRICES_EUR = {
  yearlySwitch: { plus: 49.99, premium: 84.99 } as Partial<Record<PlanId, number>>,
  winBack: 1.99,
} as const;

/** Monate, für die das Jahresabo-Angebot gilt (nach dem ersten bezahlten Monat). */
export const YEARLY_SWITCH_MONTHS = 11;

/**
 * Zeitfenster für das Jahresabo-Angebot, in Tagen seit der ersten Zahlung: kurz vor der zweiten Abbuchung
 * und kurz vor der vierten. Danach nur noch auf der Abo-Seite (nie mehr als zwei Hinweise).
 */
export const YEARLY_SWITCH_WINDOWS = [
  { stage: 1, from: 25, to: 29 },
  { stage: 3, from: 85, to: 89 },
] as const;
export type YearlySwitchStage = (typeof YEARLY_SWITCH_WINDOWS)[number]['stage'];

/** Steht das Jahresabo-Angebot an? Nur für bezahlte Monatsabos (nicht in der Probezeit, nicht Familie über Partner). */
export function yearlySwitchStage(
  input: { plan: PlanId; billingPeriod: BillingPeriod | null; storeTrial?: boolean; paidSince?: number | null; sharedFrom?: string },
  now: number,
  seen: readonly number[] = [],
): YearlySwitchStage | null {
  if (input.plan === 'free' || input.plan === 'family' || input.billingPeriod !== 'month' || input.storeTrial || input.sharedFrom || !input.paidSince) return null;
  const days = Math.floor((now - input.paidSince) / DAY_MS);
  const window = YEARLY_SWITCH_WINDOWS.find((w) => days >= w.from && days <= w.to);
  return window && !seen.includes(window.stage) ? window.stage : null;
}

/** Zeitpunkt, ab dem das nächste Jahresabo-Angebot ansteht (für die Benachrichtigung); null = keins mehr. */
export function nextYearlySwitchAt(paidSince: number, now: number, seen: readonly number[] = []): { stage: YearlySwitchStage; at: number } | null {
  for (const w of YEARLY_SWITCH_WINDOWS) {
    if (seen.includes(w.stage)) continue;
    const at = paidSince + w.from * DAY_MS;
    if (paidSince + (w.to + 1) * DAY_MS > now) return { stage: w.stage, at: Math.max(at, now) };
  }
  return null;
}

/** Ersparnis gegenüber 11 Monatszahlungen (Euro, auf Cent gerundet); null ohne Angebot. */
export function yearlySwitchSaving(plan: PlanId, monthEur: number | null, offerEur: number | undefined = OFFER_PRICES_EUR.yearlySwitch[plan]): number | null {
  if (monthEur == null || offerEur == null) return null;
  const saving = Math.round((monthEur * YEARLY_SWITCH_MONTHS - offerEur) * 100) / 100;
  return saving > 0 ? saving : null;
}

/** Rückhol-Angebot: frühestens so viele Tage nach dem Ende eines bezahlten Abos. */
export const WIN_BACK_AFTER_DAYS = 30;

/** Ehemalige Zahlerin, deren Abo lange genug vorbei ist (und die gerade kein Abo hat). */
export function winBackDue(input: { plan: PlanId; paidEndedAt?: number | null }, now: number): boolean {
  return input.plan === 'free' && !!input.paidEndedAt && now - input.paidEndedAt >= WIN_BACK_AFTER_DAYS * DAY_MS;
}

/** Ende eines Geschenkmonats ab `from` (verlängert einen laufenden). */
export function giftUntil(from: number, current: number | null | undefined): number {
  return Math.max(from, current ?? 0) + GIFT_DAYS * DAY_MS;
}

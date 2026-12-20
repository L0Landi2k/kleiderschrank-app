import { WIN_BACK_AFTER_DAYS } from './offers';
import type { PlanId } from './plans';

/**
 * Freiwillige E-Mail für Neuigkeiten und Rückhol-Angebote (App **und** Server, siehe server/src/marketing.ts).
 *
 * Konten sind anonym: Eine Adresse gibt es nur, wenn die Nutzerin sie im Profil selbst einträgt und der Werbung
 * ausdrücklich zustimmt (§ 7 UWG, Art. 6 Abs. 1 a DSGVO). Danach Double-Opt-in per Bestätigungslink; erst dann
 * schreibt Tuckly. Jede Mail hat einen Abmelde-Link (auch als List-Unsubscribe), Abmelden löscht die Adresse.
 */

/** Kennung des Einwilligungstexts (hochzählen, wenn sich der Umfang ändert; wird als Nachweis gespeichert). */
export const MARKETING_CONSENT_VERSION = 'mail-2026-12';

export const MARKETING_RULES = {
  /** Rückhol-Mail frühestens so viele Tage nach dem Ende eines bezahlten Abos (wie das Angebot in der App). */
  winBackAfterDays: WIN_BACK_AFTER_DAYS,
  /** „Lange nicht geöffnet“: so viele Tage ohne App-Start. */
  inactiveDays: 30,
  /** Zwischen zwei Mails mindestens so viele Tage. */
  gapDays: 60,
  /** Höchstens so viele Werbe-Mails je Adresse insgesamt (danach nur noch, wenn sie sich neu einträgt). */
  maxMails: 3,
  /** Unbestätigte Adressen werden nach so vielen Tagen gelöscht. */
  pendingDays: 7,
  /** Bestätigungsmails je Konto und Tag. */
  confirmPerDay: 3,
  emailMax: 254,
} as const;

const DAY = 86_400_000;

/** Schlichte Prüfung (eine @, Domain mit Punkt, keine Leer- und Steuerzeichen). */
export function isValidEmail(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const v = raw.trim();
  return v.length <= MARKETING_RULES.emailMax && /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i.test(v);
}

export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

/** „an•••@gmail.com“ für die Anzeige in der App. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return '•••';
  return `${name.slice(0, 2)}•••@${domain}`;
}

export type MarketingKind = 'winback' | 'inactive';

/**
 * Welche Mail fällig ist (oder keine): Rückkehr nach Abo-Ende geht vor „lange nicht geöffnet“.
 * Zahlende bekommen keine Werbe-Mail, Abstand und Höchstzahl gelten für beide Arten.
 */
export function marketingDue(
  input: { plan: PlanId; paidEndedAt?: number | null; lastSeenAt: number; lastMailAt?: number | null; mailsSent: number },
  now: number,
): MarketingKind | null {
  if (input.plan !== 'free') return null;
  if (input.mailsSent >= MARKETING_RULES.maxMails) return null;
  if (input.lastMailAt && now - input.lastMailAt < MARKETING_RULES.gapDays * DAY) return null;
  // Wer die App in den letzten Tagen geöffnet hat, sieht das Angebot dort; keine Mail hinterher.
  const away = now - input.lastSeenAt;
  if (away < 7 * DAY) return null;
  if (input.paidEndedAt && now - input.paidEndedAt >= MARKETING_RULES.winBackAfterDays * DAY && (!input.lastMailAt || input.lastMailAt < input.paidEndedAt)) return 'winback';
  if (away >= MARKETING_RULES.inactiveDays * DAY) return 'inactive';
  return null;
}

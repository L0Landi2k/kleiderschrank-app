/**
 * Freundinnen-Abstimmung „Welches Outfit?“ und Einladungsbonus – Regeln für App **und** Server.
 *
 * Eine Abstimmung hat 2–4 Outfits. Jedes Outfit besteht aus freigestellten Teil-Bildern und ihren
 * Positionen in der Collage (Prozent, gerechnet mit `layoutCollage`), damit die öffentliche Seite
 * genauso aussieht wie die Karte in der App – ohne Foto der Nutzerin, ohne Preise, ohne Namen.
 * Nach `POLL.ttlDays` Tagen löscht der Server Bilder und Stimmen.
 */

import { t, tp, locale } from '../i18n';

export const POLL = {
  minOptions: 2,
  maxOptions: 4,
  maxQuestion: 80,
  maxTitle: 40,
  ttlDays: 7,
  /** Nach Ablauf sieht die Erstellerin das Ergebnis (ohne Bilder) noch so lange in der App. */
  keepResultsDays: 30,
  /** Verschiedene Teil-Bilder je Abstimmung (gleiche Teile in mehreren Outfits zählen einmal). */
  maxImages: 20,
  maxSlotsPerOption: 8,
  /** Längste Bildseite beim Hochladen (Pixel). */
  imageMaxSide: 700,
  maxImageBytes: 900 * 1024,
  maxTotalBytes: 8 * 1024 * 1024,
  /** Gleichzeitig laufende Abstimmungen je Konto und neue je Tag. */
  maxActive: 5,
  maxPerDay: 10,
  /** Stimmen aus demselben Netz (gehashte IP) je Abstimmung – WG/Familie ja, Massenklicks nein. */
  votesPerIp: 8,
  /** Stimmen je IP-Adresse und Stunde über alle Abstimmungen. */
  votesPerIpHour: 60,
} as const;

export const DEFAULT_POLL_QUESTION = t('Welches Outfit soll ich anziehen?');

/** Buchstaben der Optionen (Anzeige in App und Seite). */
export const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export interface PollSlot {
  /** Index ins Bilder-Array der Abstimmung. */
  img: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PollOptionInput {
  title: string;
  /** Teil-IDs (nur für die Erstellerin: Ergebnis in der App zeigen, Gewinner anziehen). */
  garmentIds: string[];
  slots: PollSlot[];
}

export interface PollInput {
  question: string;
  options: PollOptionInput[];
  /** Anzahl hochgeladener Bilder. */
  imageCount: number;
}

/** Steuerzeichen und doppelte Leerzeichen entfernen, kürzen. */
export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const flat = value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  return [...flat].slice(0, max).join('').trim();
}

const clampPct = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(110, Math.max(-10, v)) * 100) / 100 : null);

const GARMENT_ID = /^[\w-]{1,64}$/;

export type PollInputError = 'options_count' | 'option_empty' | 'too_many_slots' | 'bad_slot' | 'images' | 'duplicate_options';

export const POLL_INPUT_MESSAGE: Record<PollInputError, string> = {
  options_count: t('Wähle {min} bis {max} Outfits.', { min: POLL.minOptions, max: POLL.maxOptions }),
  option_empty: t('Ein Outfit hat keine Teile.'),
  too_many_slots: t('Ein Outfit hat zu viele Teile.'),
  bad_slot: t('Ein Bild liegt außerhalb der Karte.'),
  images: t('Die Bilder passen nicht zu den Outfits.'),
  duplicate_options: t('Zwei Outfits sind gleich. Wähle verschiedene.'),
};

/**
 * Eingabe prüfen und bereinigen (Server vor dem Speichern, App vor dem Hochladen).
 * Jedes Bild muss von mindestens einem Outfit benutzt werden.
 */
export function validatePollInput(raw: unknown): { ok: true; value: PollInput } | { ok: false; error: PollInputError } {
  const body = (raw ?? {}) as { question?: unknown; options?: unknown; imageCount?: unknown };
  const imageCount = typeof body.imageCount === 'number' && Number.isInteger(body.imageCount) ? body.imageCount : -1;
  if (imageCount < 1 || imageCount > POLL.maxImages) return { ok: false, error: 'images' };
  if (!Array.isArray(body.options) || body.options.length < POLL.minOptions || body.options.length > POLL.maxOptions) return { ok: false, error: 'options_count' };
  const used = new Set<number>();
  const options: PollOptionInput[] = [];
  const keys = new Set<string>();
  for (const [i, o] of (body.options as unknown[]).entries()) {
    const opt = (o ?? {}) as { title?: unknown; garmentIds?: unknown; slots?: unknown };
    if (!Array.isArray(opt.slots) || opt.slots.length === 0) return { ok: false, error: 'option_empty' };
    if (opt.slots.length > POLL.maxSlotsPerOption) return { ok: false, error: 'too_many_slots' };
    const slots: PollSlot[] = [];
    for (const s of opt.slots as unknown[]) {
      const slot = (s ?? {}) as Record<string, unknown>;
      const img = slot.img;
      const left = clampPct(slot.left);
      const top = clampPct(slot.top);
      const width = clampPct(slot.width);
      const height = clampPct(slot.height);
      if (typeof img !== 'number' || !Number.isInteger(img) || img < 0 || img >= imageCount) return { ok: false, error: 'images' };
      if (left == null || top == null || width == null || height == null || width <= 0 || height <= 0) return { ok: false, error: 'bad_slot' };
      used.add(img);
      slots.push({ img, left, top, width, height });
    }
    const garmentIds = Array.isArray(opt.garmentIds) ? (opt.garmentIds as unknown[]).filter((g): g is string => typeof g === 'string' && GARMENT_ID.test(g)).slice(0, POLL.maxSlotsPerOption) : [];
    const key = slots
      .map((s) => s.img)
      .sort((a, b) => a - b)
      .join(',');
    if (keys.has(key)) return { ok: false, error: 'duplicate_options' };
    keys.add(key);
    options.push({ title: cleanText(opt.title, POLL.maxTitle), garmentIds, slots });
  }
  if (used.size !== imageCount) return { ok: false, error: 'images' };
  const titles = publicPollTitles(options.map((o) => o.title));
  return {
    ok: true,
    value: { question: cleanText(body.question, POLL.maxQuestion) || DEFAULT_POLL_QUESTION, options: options.map((o, i) => ({ ...o, title: titles[i] })), imageCount },
  };
}

/**
 * Titel, wie sie auf der Seite und in der App stehen: Leere werden zu „Outfit B“. Heißen zwei gleich
 * (Vorschläge heißen oft gleich), tragen alle „Outfit A/B/C…“ – sonst wäre „Outfit B“ neben zwei
 * „Blaues Kleid“ verwirrend.
 */
export function publicPollTitles(raw: readonly string[]): string[] {
  const letter = (i: number) => t('Outfit {letter}', { letter: OPTION_LETTERS[i] ?? i + 1 });
  const filled = raw.map((t, i) => cleanText(t, POLL.maxTitle) || letter(i));
  const keys = filled.map((t) => t.toLocaleLowerCase(locale()));
  return new Set(keys).size === keys.length ? filled : filled.map((_, i) => letter(i));
}

export interface PollResults {
  counts: number[];
  total: number;
  /** Ganze Prozent, Summe genau 100 (bei 0 Stimmen alle 0). */
  percents: number[];
  /** Optionen mit den meisten Stimmen (leer ohne Stimmen; mehrere bei Gleichstand). */
  leaders: number[];
}

/** Ergebnis aus den Stimmen je Option (Prozente nach größtem Rest, damit die Summe 100 ergibt). */
export function pollResults(rawCounts: readonly number[]): PollResults {
  const counts = rawCounts.map((c) => (Number.isFinite(c) && c > 0 ? Math.floor(c) : 0));
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return { counts, total, percents: counts.map(() => 0), leaders: [] };
  const exact = counts.map((c) => (c * 100) / total);
  const percents = exact.map(Math.floor);
  let rest = 100 - percents.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (rest <= 0) break;
    percents[i]++;
    rest--;
  }
  const max = Math.max(...counts);
  return { counts, total, percents, leaders: counts.flatMap((c, i) => (c === max ? [i] : [])) };
}

export const pollExpiresAt = (createdAt: number) => createdAt + POLL.ttlDays * 86_400_000;

/** „noch 6 Tage“, „noch 5 Std.“, „noch wenige Minuten“ oder „beendet“. */
export function pollTimeLeft(expiresAt: number, now = Date.now()): string {
  const ms = expiresAt - now;
  if (ms <= 0) return t('beendet');
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 48) return t('noch {days} Tage', { days: Math.floor(hours / 24) });
  if (hours >= 24) return t('noch 1 Tag');
  if (hours >= 1) return t('noch {hours} Std.', { hours });
  return t('noch wenige Minuten');
}

export const votesLabel = (n: number) => tp(n, '{count} Stimme', '{count} Stimmen');

// ── Einladungsbonus ──────────────────────────────────────────────────────────────

export const REFERRAL = {
  /** Bonus für beide: zusätzliche Anproben (einmalig). */
  bonusTryOns: 5,
  /** Erst gutgeschrieben, wenn die Eingeladene so viele eigene Teile im Schrank hat. */
  minGarments: 5,
  /** Code nur in den ersten Tagen nach Kontoanlage einlösbar. */
  redeemWindowDays: 30,
  /** Höchstens so viele Gutschriften für eine Einladende (Zähler auf Lebenszeit, auch wenn Eingeladene ihr Konto löschen). */
  maxCreditsPerInviter: 10,
  /** Gutschrift erst, wenn das Konto der Eingeladenen so alt ist (gegen schnell angelegte Wegwerf-Konten). */
  minAccountAgeHours: 24,
  codeLength: 6,
} as const;

/** Lesbares Alphabet ohne verwechselbare Zeichen (wie beim Wiederherstellungscode). */
export const REFERRAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeReferralCode(value: unknown): string {
  return typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
}

export const isReferralCodeShape = (code: string) =>
  code.length === REFERRAL.codeLength && [...code].every((c) => REFERRAL_ALPHABET.includes(c));

export type ReferralDenial = 'own_code' | 'already' | 'too_late' | 'no_device' | 'device_used' | 'same_device';

export const REFERRAL_DENIAL_MESSAGE: Record<ReferralDenial, string> = {
  own_code: t('Das ist dein eigener Code. Gib ihn einer Freundin.'),
  already: t('Du hast schon einen Einladungscode eingelöst.'),
  too_late: t('Einladungscodes lassen sich nur in den ersten {days} Tagen nach dem Start einlösen.', { days: REFERRAL.redeemWindowDays }),
  no_device: t('Bitte die App einmal schließen und neu öffnen, dann noch einmal versuchen.'),
  device_used: t('Auf diesem Handy wurde schon ein Einladungscode eingelöst.'),
  same_device: t('Einladungen gelten nur für ein anderes Handy.'),
};

/** Darf diese Nutzerin den Code einlösen? null = ja. Reihenfolge = was sie zuerst ändern kann. */
export function referralDenial(input: {
  inviterId: string;
  inviteeId: string;
  inviteeCreatedAt: number;
  alreadyRedeemed: boolean;
  inviteeDevice: string | null;
  inviterDevice: string | null;
  deviceUsed: boolean;
  now?: number;
}): ReferralDenial | null {
  const now = input.now ?? Date.now();
  if (input.inviterId === input.inviteeId) return 'own_code';
  if (input.alreadyRedeemed) return 'already';
  if (now - input.inviteeCreatedAt > REFERRAL.redeemWindowDays * 86_400_000) return 'too_late';
  if (!input.inviteeDevice) return 'no_device';
  if (input.inviterDevice && input.inviterDevice === input.inviteeDevice) return 'same_device';
  if (input.deviceUsed) return 'device_used';
  return null;
}

/** Ab wann darf frühestens gutgeschrieben werden (Kontoalter der Eingeladenen)? */
export const referralReadyAt = (inviteeCreatedAt: number) => inviteeCreatedAt + REFERRAL.minAccountAgeHours * 3_600_000;

/** Bonus fällig? (Eingeladene hat genug eigene Teile, ihr Konto ist alt genug, noch nicht gutgeschrieben.) */
export const referralDue = (input: { garments: number; credited: boolean; inviteeCreatedAt: number; now?: number }) =>
  !input.credited && input.garments >= REFERRAL.minGarments && (input.now ?? Date.now()) >= referralReadyAt(input.inviteeCreatedAt);

/** Text zum Weitergeben des eigenen Codes. */
export function referralShareText(code: string, appUrl?: string | null, giftMonth = false): string {
  const lines = [
    giftMonth
      ? t('Ich plane meine Outfits mit Tuckly. Mit meinem Code {code} bekommst du einen Monat Plus gratis.', { code })
      : t('Ich plane meine Outfits mit der App „Kleiderschrank“. Mit meinem Code {code} bekommen wir beide {bonus} Anproben extra.', { code, bonus: REFERRAL.bonusTryOns }),
    t('Einlösen im Profil unter „Einladungscode eingeben“.'),
  ];
  if (appUrl) lines.push(appUrl);
  return lines.join('\n');
}

/**
 * Text zum Teilen der Abstimmung. Der Einladungscode kommt nur dazu, wenn die Nutzerin das ausdrücklich
 * einschaltet (`withCode`); die App zeigt den Text vorher genau so an.
 */
export function pollShareText(input: { question: string; url: string; code?: string | null; withCode?: boolean }): string {
  const lines = [input.question, t('Tipp kurz auf deinen Favoriten (ohne App, ohne Anmeldung): {url}', { url: input.url })];
  if (input.withCode && input.code) lines.push('', t('Selbst ausprobieren? App „Kleiderschrank“, Code {code} = {bonus} Anproben extra.', { code: input.code, bonus: REFERRAL.bonusTryOns }));
  return lines.join('\n');
}

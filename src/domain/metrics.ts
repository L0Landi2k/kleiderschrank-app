/**
 * Nutzungsmessung (reine Logik, App **und** Server).
 *
 * Grundsatz: eigene, anonyme Zählung auf dem eigenen Server, keine Werbe-Tracker, keine Inhalte. Die App meldet nur
 * Schritte auf dem Weg zum Abo (Name + optional eine kurze Art, z. B. welcher Hinweis), der Server ordnet sie dem
 * anonymen Konto zu (erstes Mal je Konto) und zählt sie je Tag. Abschaltbar im Profil unter „Datenschutz“.
 * Auswertung: `/v1/admin/metrics` (server/src/metrics.ts), täglicher Bericht über den Workflow „Kennzahlen täglich“.
 */

/** Schritte, die die App meldet. Neue Namen hier eintragen, sonst verwirft der Server sie. */
export const APP_EVENTS = [
  // Einstieg
  'consent',
  'wardrobe_type',
  'tour_done',
  // Schrank füllen (Meilensteine, einmal je Installation)
  'items_1',
  'items_5',
  'items_15',
  'items_40',
  // Erster Nutzen
  'first_outfit',
  'first_wear',
  'quiz_done',
  'studio_open',
  'tryon',
  'shop_tryon',
  'trip',
  'chat',
  'recap_open',
  'gap_open',
  // Funktionen im Alltag (jedes Mal gezählt, für „wie oft je Nutzerin“)
  'garment_added',
  'garment_count',
  'outfit_saved',
  'wear_logged',
  'laundry',
  'occasion_custom',
  'plan_outfit',
  'trip_new',
  'trip_edit',
  'studio_back',
  'studio_tuck',
  'feedback_sent',
  // Reiter Planer und Schrank-Check (erster Aufbau je App-Start, Reiter bleiben im Speicher)
  'planner_open',
  'check_open',
  // Weg zum Abo
  'offer_seen',
  'plans_open',
  'purchase_start',
  'purchase_done',
  'purchase_cancel',
  'taster',
  // Bindung
  'nudge_sent',
  'nudge_open',
  'invite_share',
  'backup_on',
  // Freunde
  'friends_open',
  'friend_added',
  'ask_sent',
  'ask_answered',
] as const;
export type AppEvent = (typeof APP_EVENTS)[number];

/** Ereignisse, die nur der Server einträgt (RevenueCat-Webhook, Kostenschutz). */
export const SERVER_EVENTS = ['signup', 'trial_start', 'paid', 'renewal', 'cancel', 'expire', 'return', 'refund'] as const;
export type ServerEvent = (typeof SERVER_EVENTS)[number];

export interface MetricEvent {
  name: AppEvent;
  /** Kurze Unterart (Hinweis-Art, Angebots-Ort, Stufe); nie Text der Nutzerin. */
  kind?: string;
  /** Zeitpunkt in ms (die App sammelt offline und schickt später). */
  at?: number;
}

/** Höchstens so viele Ereignisse je Sendung. */
export const METRIC_BATCH_MAX = 50;
/** Ältere Ereignisse verwirft der Server (z. B. lange offline). */
export const METRIC_MAX_AGE_MS = 14 * 86_400_000;

const KIND_RE = /^[a-z0-9_-]{1,32}$/;

/** Kennung als Unterart: camelCase → snake_case, nur erlaubte Zeichen, höchstens 32 (z. B. `moreSuggestions` → `more_suggestions`). */
export function toMetricKind(raw: string): string {
  return raw
    .replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^_+/, '')
    .slice(0, 32);
}
const NAMES = new Set<string>(APP_EVENTS);

/** Ereignisse aus der App prüfen: nur bekannte Namen, kurze Art, plausible Zeit; Rest fällt still weg. */
export function sanitizeEvents(raw: unknown, now: number = Date.now()): MetricEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: MetricEvent[] = [];
  for (const e of raw.slice(0, METRIC_BATCH_MAX)) {
    if (!e || typeof e !== 'object') continue;
    const { name, kind, at } = e as Record<string, unknown>;
    if (typeof name !== 'string' || !NAMES.has(name)) continue;
    const when = typeof at === 'number' && Number.isFinite(at) && at <= now + 60_000 && at >= now - METRIC_MAX_AGE_MS ? Math.round(at) : now;
    out.push({ name: name as AppEvent, ...(typeof kind === 'string' && KIND_RE.test(kind) ? { kind } : {}), at: when });
  }
  return out;
}

/** Meilensteine „Teile angelegt“: welche ist mit `count` Teilen erreicht? */
export const ITEM_MILESTONES = [1, 5, 15, 40] as const;
export function itemMilestones(count: number): AppEvent[] {
  return ITEM_MILESTONES.filter((m) => count >= m).map((m) => `items_${m}` as AppEvent);
}

/** Tag (UTC) als JJJJ-MM-TT. */
export function dayKey(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/** Montag der Woche (UTC) als JJJJ-MM-TT, für Kohorten. */
export function weekKey(at: number): string {
  const d = new Date(at);
  const dow = (d.getUTCDay() + 6) % 7;
  return dayKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow));
}

/** Gruppe fürs Zählen: zahlend, in Probezeit (Store, Einstieg, Geschenk) oder kostenlos. */
export type PlanBucket = 'free' | 'trial' | 'paid';
export function planBucket(user: { plan: string; storeTrial?: boolean }): PlanBucket {
  if (user.plan === 'free') return 'free';
  return user.storeTrial ? 'trial' : 'paid';
}

/** Trichter (Reihenfolge der Auswertung): von der Installation bis zur Zahlung. */
export const FUNNEL: readonly { step: AppEvent | ServerEvent; label: string }[] = [
  { step: 'signup', label: 'Konto angelegt (Installation)' },
  { step: 'consent', label: 'Einwilligung bestätigt' },
  { step: 'wardrobe_type', label: 'Schranktyp gewählt' },
  { step: 'items_1', label: 'Erstes Teil' },
  { step: 'items_5', label: '5 Teile' },
  { step: 'first_outfit', label: 'Erstes Outfit gespeichert oder getragen' },
  { step: 'studio_open', label: 'Studio geöffnet' },
  { step: 'items_15', label: '15 Teile' },
  { step: 'offer_seen', label: 'Abo-Angebot gesehen' },
  { step: 'plans_open', label: 'Abo-Seite geöffnet' },
  { step: 'trial_start', label: 'Probezeit im Store gestartet' },
  { step: 'paid', label: 'Bezahlt' },
];

/** Umrechnung für die Anzeige in Euro (Kosten und Erlöse kommen in USD). */
export const EUR_PER_USD = 0.93;

/**
 * Schwellen für den täglichen Check (aus der Kostenrechnung vom 19.12.2026). Unter `min…` ist zu wenig los, um
 * etwas zu sagen: dann keine Warnung, nur „zu wenig Daten“.
 */
export const METRIC_THRESHOLDS = {
  /** Umwandlung Installation → Zahlung (Konten älter als 14 Tage). */
  conversionMin: 0.02,
  conversionMinAccounts: 50,
  /** KI-Kosten je aktiver Gratisnutzerin in 30 Tagen (EUR). */
  freeCostMaxEur: 0.4,
  freeCostMinUsers: 20,
  /** Kostenkonto-Treffer in 30 Tagen, Anteil an den Zahlenden. */
  creditHitsMaxShare: 0.05,
  creditHitsMinPaying: 10,
  /** Tagesaktive gegenüber dem Schnitt der 7 Tage davor. */
  dauDropMax: 0.3,
  dauDropMinUsers: 30,
  /** Kündigungen in 30 Tagen, Anteil an den Zahlenden. */
  churnMaxShare: 0.15,
  churnMinPaying: 20,
  /** Neue Konten, die nicht einmal ein Teil anlegen (Konten 2–30 Tage alt). */
  noItemMaxShare: 0.6,
  noItemMinAccounts: 30,
  /** Aktive Zahlende, die bei einem Kontingent bei 80 % oder mehr stehen (Mengen zu knapp?). */
  nearLimitPaidMaxShare: 0.25,
  nearLimitMinPaying: 10,
} as const;

/** Ab diesem Anteil am Limit zählt ein Konto als „nah am Limit“. */
export const NEAR_LIMIT_SHARE = 0.8;

/** KI-Arten, die ein Bild erzeugen (für „Bilder je Nutzerin“); Name → Anzeige im Bericht. */
export const IMAGE_KINDS: Record<string, string> = {
  'try-on': 'Anprobe-Fotos',
  'try-on-redo': 'Anprobe neu (kostenlos)',
  'garment-fit': 'Studio-Anpassungen',
  'shop-photo': 'Shop-Fotos',
  'garment-extract': 'Aus Gruppenfoto gelöst',
  avatar: 'Modell',
  'avatar-back': 'Modell von hinten',
};

/** Median einer Zahlenliste (leer = null). */
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Kennzahlen, die der Check braucht (Auszug aus dem Bericht). */
export interface MetricKpis {
  /** Konten älter als 14 Tage und davon je bezahlt. */
  maturedAccounts: number;
  maturedPaid: number;
  /** Aktive Gratisnutzerinnen (30 Tage) und ihre KI-Kosten in EUR. */
  freeActive30: number;
  freeCostEur30: number;
  paying: number;
  creditHits30: number;
  cancels30: number;
  dauLastDay: number;
  dauPrev7Avg: number;
  /** Konten 2–30 Tage alt und davon ohne erstes Teil. */
  youngAccounts: number;
  youngNoItem: number;
  /** Notbremse/Warnungen des Kostenschutzes in den letzten 24 Std. */
  brakeEvents24h: number;
  /** Aktive Zahlende (30 Tage) und davon bei einem Kontingent ≥ 80 %. Fehlt in alten Berichten. */
  paidActive30?: number;
  nearLimitPaid?: number;
}

export type AlertLevel = 'warn' | 'info';
export interface MetricAlert {
  id: string;
  level: AlertLevel;
  text: string;
}

const pct = (v: number) => `${Math.round(v * 1000) / 10} %`;

/** Auffälligkeiten nach den Schwellen; leer = alles im Rahmen. Texte bewusst deutsch (Bericht für das Team). */
export function evaluateKpis(k: MetricKpis, th = METRIC_THRESHOLDS): MetricAlert[] {
  const out: MetricAlert[] = [];
  if (k.brakeEvents24h > 0) out.push({ id: 'brake', level: 'warn', text: `Kostenschutz hat in den letzten 24 Std. ${k.brakeEvents24h}× Alarm geschlagen (Notbremse/Warnung). Workflow „Server: Kostenschutz“ ansehen.` });
  if (k.maturedAccounts >= th.conversionMinAccounts) {
    const conv = k.maturedPaid / k.maturedAccounts;
    if (conv < th.conversionMin) out.push({ id: 'conversion', level: 'warn', text: `Umwandlung zu zahlenden Kundinnen nur ${pct(conv)} (Ziel ≥ ${pct(th.conversionMin)}, ${k.maturedPaid} von ${k.maturedAccounts} Konten älter als 14 Tage).` });
  }
  if (k.freeActive30 >= th.freeCostMinUsers) {
    const per = k.freeCostEur30 / k.freeActive30;
    if (per > th.freeCostMaxEur) out.push({ id: 'free_cost', level: 'warn', text: `KI-Kosten je aktiver Gratisnutzerin ${per.toFixed(2)} € in 30 Tagen (Grenze ${th.freeCostMaxEur.toFixed(2)} €).` });
  }
  if (k.paying >= th.creditHitsMinPaying) {
    const share = k.creditHits30 / k.paying;
    if (share > th.creditHitsMaxShare) out.push({ id: 'credit_hits', level: 'warn', text: `${k.creditHits30} Konten sind an ihr Kostenkonto gestoßen (${pct(share)} der Zahlenden, Grenze ${pct(th.creditHitsMaxShare)}). Mengen oder creditShare prüfen.` });
  }
  if (k.paying >= th.churnMinPaying) {
    const share = k.cancels30 / k.paying;
    if (share > th.churnMaxShare) out.push({ id: 'churn', level: 'warn', text: `${k.cancels30} Kündigungen in 30 Tagen (${pct(share)} der Zahlenden, Grenze ${pct(th.churnMaxShare)}).` });
  }
  if (k.dauPrev7Avg >= th.dauDropMinUsers) {
    const drop = 1 - k.dauLastDay / k.dauPrev7Avg;
    if (drop > th.dauDropMax) out.push({ id: 'dau_drop', level: 'warn', text: `Tagesaktive gestern ${k.dauLastDay}, ${pct(drop)} unter dem Schnitt der Woche davor (${Math.round(k.dauPrev7Avg)}). Absturz oder Update-Problem?` });
  }
  if (k.youngAccounts >= th.noItemMinAccounts) {
    const share = k.youngNoItem / k.youngAccounts;
    if (share > th.noItemMaxShare) out.push({ id: 'no_item', level: 'warn', text: `${pct(share)} der neuen Konten legen kein einziges Teil an (Grenze ${pct(th.noItemMaxShare)}). Einstieg prüfen.` });
  }
  if ((k.paidActive30 ?? 0) >= th.nearLimitMinPaying) {
    const share = (k.nearLimitPaid ?? 0) / k.paidActive30!;
    if (share > th.nearLimitPaidMaxShare) out.push({ id: 'near_limit', level: 'info', text: `${k.nearLimitPaid} aktive Zahlende stehen bei einem Kontingent bei 80 % oder mehr (${pct(share)}, Grenze ${pct(th.nearLimitPaidMaxShare)}). Mengen oder Pakete prüfen, Tabelle „Nah am Limit“.` });
  }
  return out;
}

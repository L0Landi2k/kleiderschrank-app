/**
 * Abo-Stufen und Kontingente (reine Logik, ohne React/Expo).
 *
 * Einzige Quelle für Preise und Limits: Die App zeigt sie an, der Server
 * (`/server`) setzt sie durch. Änderungen hier wirken nach dem nächsten
 * Server-Deploy bzw. OTA-Update auf beiden Seiten.
 *
 * Grundidee: Die Nutzerin zahlt nach Schrankgröße. Die teuren KI-Kosten
 * entstehen einmal beim Aufnehmen eines Teils; laufende Kosten verursachen nur
 * Anproben, deshalb sind diese als Monatskontingent begrenzt. Nie Cent-Beträge
 * pro Aktion.
 */

export const PLAN_IDS = ['free', 'plus', 'premium'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type BillingPeriod = 'month' | 'year';

/** Kontingente einer Stufe. `lifetime` = einmalig statt pro Kalendermonat. */
export interface PlanLimits {
  /** Höchstzahl Teile, die gleichzeitig im Schrank sein dürfen. */
  maxItems: number;
  /** Neue Teile (Aufnahmen) – Schutz gegen Löschen-und-neu-Aufnehmen. */
  newItems: { count: number; lifetime: boolean };
  /** Erlaubte Neuaufnahmen pro Monat im Jahresabo (großzügiger, da vorab bezahlt). */
  newItemsYearly?: number;
  /** Shop-Fotos: `all` = für jedes Teil, sonst so viele Teile einmalig zum Ausprobieren. */
  shopPhotos: 'all' | number;
  tryOns: { count: number; lifetime: boolean };
  /** Persönliches Modell neu erzeugen. */
  avatars: { count: number; lifetime: boolean };
}

export interface Plan {
  id: PlanId;
  label: string;
  tagline: string;
  /** Preise in Euro inkl. MwSt.; null = kostenlos. Die Store-Preise sind maßgeblich. */
  priceMonthEur: number | null;
  priceYearEur: number | null;
  limits: PlanLimits;
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    label: 'Kostenlos',
    tagline: 'Zum Kennenlernen',
    priceMonthEur: null,
    priceYearEur: null,
    limits: {
      maxItems: 15,
      newItems: { count: 40, lifetime: true },
      shopPhotos: 3,
      tryOns: { count: 3, lifetime: true },
      avatars: { count: 2, lifetime: true },
    },
  },
  plus: {
    id: 'plus',
    label: 'Plus',
    tagline: 'Dein ganzer Kleiderschrank im Shop-Look',
    priceMonthEur: 5.99,
    priceYearEur: 49.99,
    limits: {
      maxItems: 120,
      newItems: { count: 75, lifetime: false },
      newItemsYearly: 300,
      shopPhotos: 'all',
      tryOns: { count: 40, lifetime: false },
      avatars: { count: 3, lifetime: false },
    },
  },
  premium: {
    id: 'premium',
    label: 'Premium',
    tagline: 'Für große Kleiderschränke und tägliche Anproben',
    priceMonthEur: 9.99,
    priceYearEur: 89.99,
    limits: {
      maxItems: 250,
      newItems: { count: 150, lifetime: false },
      newItemsYearly: 600,
      shopPhotos: 'all',
      tryOns: { count: 60, lifetime: false },
      avatars: { count: 5, lifetime: false },
    },
  },
};

/** Produkt-IDs in App Store / Play Store (und RevenueCat) → Stufe und Laufzeit. */
export const STORE_PRODUCTS: Record<string, { plan: PlanId; period: BillingPeriod }> = {
  plus_monthly: { plan: 'plus', period: 'month' },
  plus_yearly: { plan: 'plus', period: 'year' },
  premium_monthly: { plan: 'premium', period: 'month' },
  premium_yearly: { plan: 'premium', period: 'year' },
};

/** Stufe zu einer Store-Produkt-ID; Play-Store-IDs haben die Form „plus_monthly:base-plan“. */
export function productToPlan(productId: string | undefined | null): { plan: PlanId; period: BillingPeriod } | null {
  if (!productId) return null;
  return STORE_PRODUCTS[productId.split(':')[0]] ?? null;
}

/** Technische Obergrenzen je Teil (Wiederholungen, Pro-Nachbesserung, „neu erzeugen“). */
export const PER_ITEM_CAPS = {
  analyses: 3,
  shopPhotos: 6,
  checks: 6,
  /** Anpassungen ans Studio-Modell (neues persönliches Modell = neue Anpassung). */
  fits: 12,
} as const;

/**
 * Neupreis-Suchen je Konto und Monat (nur echte Suchen; Treffer aus dem gemeinsamen Zwischenspeicher
 * zählen nicht). Großzügig: Jede Marke + Art wird für alle Nutzer ohnehin nur einmal gesucht.
 */
export function priceLookupsPerMonth(plan: Plan): number {
  return Math.max(40, plan.limits.maxItems * 2);
}

/** Körperpunkte-Erkennung pro Modell-Erzeugung (Wiederholungen eingerechnet). */
export const BODY_ANCHORS_PER_AVATAR = 3;

/** Kontingent-Arten, die der Server zählt und die App anzeigt. */
export type QuotaKey = 'items' | 'newItems' | 'shopPhotos' | 'tryOns' | 'avatars';

export const QUOTA_LABEL: Record<QuotaKey, string> = {
  items: 'Teile im Schrank',
  newItems: 'Neue Teile',
  shopPhotos: 'Shop-Fotos',
  tryOns: 'Anproben',
  avatars: 'Persönliches Modell',
};

/** Ein Kontingent mit Verbrauch, wie es der Server an die App meldet. */
export interface QuotaStatus {
  key: QuotaKey;
  used: number;
  /** null = unbegrenzt. */
  limit: number | null;
  lifetime: boolean;
}

/** Monatsschlüssel (UTC) für Monatskontingente, z. B. „2026-11“. */
export function periodKey(at: number = Date.now()): string {
  const d = new Date(at);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Erster Tag des nächsten Monats (UTC) – dann füllen sich Monatskontingente auf. */
export function nextResetAt(at: number = Date.now()): number {
  const d = new Date(at);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** Erlaubte Neuaufnahmen im Zeitraum, abhängig von der Laufzeit. */
export function newItemsLimit(plan: Plan, period: BillingPeriod | null): number {
  return period === 'year' && plan.limits.newItemsYearly ? plan.limits.newItemsYearly : plan.limits.newItems.count;
}

/** „5,99 €“ */
export function formatEur(eur: number): string {
  return `${eur.toFixed(2).replace('.', ',')} €`;
}

/** Monatspreis beim Jahresabo, z. B. 49,99 € → „4,17 €“. */
export function yearlyPerMonth(plan: Plan): string | null {
  return plan.priceYearEur == null ? null : formatEur(Math.floor((plan.priceYearEur / 12) * 100) / 100);
}

/** Ersparnis des Jahresabos gegenüber 12 Monatszahlungen in Prozent (abgerundet). */
export function yearlySavingPercent(plan: Plan): number | null {
  if (plan.priceMonthEur == null || plan.priceYearEur == null) return null;
  return Math.floor((1 - plan.priceYearEur / (plan.priceMonthEur * 12)) * 100);
}

/**
 * Wirtschaftlichkeit einer Stufe (für interne Rechnungen und Tests):
 * Nettoerlös nach MwSt. und Store-Gebühr in US-Dollar sowie die KI-Kosten des
 * ersten Jahres bei voller Ausnutzung aller Limits.
 */
export interface PlanEconomicsInput {
  storeFee: number;
  vat: number;
  usdPerEur: number;
  itemUsd: number;
  /** Teil einmal ans Studio-Modell anpassen (jedes Teil, auch ohne Shop-Foto). */
  fitUsd: number;
  tryOnUsd: number;
  avatarUsd: number;
}

export const DEFAULT_ECONOMICS: PlanEconomicsInput = {
  storeFee: 0.15,
  vat: 0.19,
  usdPerEur: 1.08,
  itemUsd: 0.074,
  // Anpassen ans Modell: angezogenes Bild + Maskenbild (je ca. 3,5–4 Cent).
  fitUsd: 0.078,
  tryOnUsd: 0.04,
  avatarUsd: 0.15,
};

export function planEconomics(plan: Plan, e: PlanEconomicsInput = DEFAULT_ECONOMICS) {
  const net = (eur: number | null) => (eur == null ? 0 : (eur / (1 + e.vat)) * (1 - e.storeFee) * e.usdPerEur);
  const l = plan.limits;
  const tryOnsYear = l.tryOns.lifetime ? l.tryOns.count : l.tryOns.count * 12;
  const shopItems = l.shopPhotos === 'all' ? l.maxItems : l.shopPhotos;
  // Ohne Shop-Foto kostet ein Teil nur die Erkennung (ca. 2 Cent).
  const analysisUsd = 0.02;
  const worstFirstYearUsd = shopItems * e.itemUsd + (l.maxItems - shopItems) * analysisUsd + l.maxItems * e.fitUsd + tryOnsYear * e.tryOnUsd + e.avatarUsd;
  return {
    netMonthUsd: net(plan.priceMonthEur),
    netYearUsd: net(plan.priceYearEur),
    worstFirstYearUsd,
  };
}

/** Leistungen einer Stufe als kurze Zeilen für die Abo-Übersicht (als Nutzen formuliert). */
export function planFeatures(plan: Plan): string[] {
  const l = plan.limits;
  return [
    `Platz für ${l.maxItems} Teile`,
    l.shopPhotos === 'all' ? 'Jedes Teil als einheitliches Shop-Foto' : `${l.shopPhotos} Shop-Fotos zum Ausprobieren`,
    l.tryOns.lifetime ? `${l.tryOns.count} Anproben im Studio zum Ausprobieren` : `${l.tryOns.count} Anproben im Studio pro Monat`,
    'Outfit-Vorschläge und Tagebuch ohne Grenze',
  ];
}

/** Ab diesem Anteil gilt ein Kontingent als „fast voll“. */
export const NEAR_LIMIT_SHARE = 0.8;

export type LimitState = 'ok' | 'near' | 'full';

/** Füllstand eines Kontingents: „fast voll“ ab 80 %, „voll“ wenn nichts mehr hineinpasst. */
export function limitState(used: number, limit: number): LimitState {
  if (used >= limit) return 'full';
  if (used >= limit * NEAR_LIMIT_SHARE) return 'near';
  return 'ok';
}

/**
 * Empfohlene Stufe für eine Schrankgröße.
 *
 * Kostenlos wird nie empfohlen: 15 Teile reichen zum Kennenlernen, aber für keinen ganzen
 * Kleiderschrank – wer gerade anfängt, wächst also sicher darüber hinaus. Empfohlen wird die
 * kleinste bezahlte Stufe, bei der der Schrank noch nicht „fast voll“ ist (unter 80 %, siehe
 * `limitState`), damit Luft für neue Teile bleibt:
 *   bis 95 Teile → Plus (120), ab 96 Teilen → Premium (250).
 * Passt keine Stufe mit Luft, ist es die größte.
 */
export function recommendedPlan(itemCount: number): PlanId {
  const paid = PLAN_IDS.filter((id) => PLANS[id].priceMonthEur != null);
  return paid.find((id) => limitState(itemCount, PLANS[id].limits.maxItems) === 'ok') ?? paid[paid.length - 1];
}

/** Reihenfolge der Stufen (0 = kostenlos), z. B. um nie unter der aktuellen Stufe zu empfehlen. */
export function planRank(id: PlanId): number {
  return PLAN_IDS.indexOf(id);
}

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

import { t as tr, tp } from '../i18n';

export const PLAN_IDS = ['free', 'plus', 'premium', 'family'] as const;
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
  /** Persönliches Modell neu erzeugen (jeder Wechsel passt die Teile neu an, darum je Kalenderjahr bei Abos). */
  avatars: { count: number; lifetime: boolean; yearly?: boolean };
  /** Fragen an die Stylistin (Stil-Chat). */
  styleChat: { count: number; lifetime: boolean };
}

export interface Plan {
  id: PlanId;
  /** Früher: zeitlich begrenzte Testphase der Einstiegsstufe. Heute ungenutzt (dauerhaft kostenlos), bleibt für alte Daten. */
  trialDays?: number;
  label: string;
  tagline: string;
  /** Preise in Euro inkl. MwSt.; null = kostenlos. Die Store-Preise sind maßgeblich. */
  priceMonthEur: number | null;
  priceYearEur: number | null;
  limits: PlanLimits;
}

export const PLANS: Record<PlanId, Plan> = {
  // Dauerhaft kostenlos: Schrank, tägliches Outfit, Tagebuch. Kostet uns je Konto nur einmalig (Erkennung der Teile
  // und eine kleine Kostprobe von Shop-Foto und Anprobe); alles mit laufenden Kosten liegt im Abo (`PLAN_FEATURES`).
  free: {
    id: 'free',
    label: tr('Kostenlos'),
    tagline: tr('Dein Schrank und jeden Tag ein Outfit'),
    priceMonthEur: null,
    priceYearEur: null,
    limits: {
      maxItems: 40,
      // Auf Lebenszeit: 40 Plätze plus 10 zum Austauschen.
      newItems: { count: 50, lifetime: true },
      shopPhotos: 3,
      tryOns: { count: 2, lifetime: true },
      avatars: { count: 0, lifetime: true },
      styleChat: { count: 0, lifetime: true },
    },
  },
  plus: {
    id: 'plus',
    label: 'Plus',
    tagline: tr('Dein ganzer Kleiderschrank im Shop-Look'),
    priceMonthEur: 6.99,
    priceYearEur: 59.99,
    limits: {
      maxItems: 120,
      // Monatsabo: Das Budget je Monat trägt ca. 10 neue Teile in voller Qualität (Kostenkonto 50 %);
      // im Jahresabo ist das Budget sofort da, dort begrenzt nur die Schrankgröße (und das Kostenkonto).
      newItems: { count: 10, lifetime: false },
      newItemsYearly: 300,
      shopPhotos: 'all',
      tryOns: { count: 40, lifetime: false },
      avatars: { count: 1, lifetime: false, yearly: true },
      styleChat: { count: 40, lifetime: false },
    },
  },
  premium: {
    id: 'premium',
    label: 'Premium',
    tagline: tr('Für große Kleiderschränke und tägliche Anproben'),
    priceMonthEur: 10.99,
    priceYearEur: 99.99,
    limits: {
      maxItems: 250,
      newItems: { count: 20, lifetime: false },
      newItemsYearly: 600,
      shopPhotos: 'all',
      tryOns: { count: 60, lifetime: false },
      avatars: { count: 2, lifetime: false, yearly: true },
      styleChat: { count: 120, lifetime: false },
    },
  },
  // Familie: zwei Erwachsene im selben Haushalt (jede Person mit diesen Mengen, bezahlt wird einmal) und Kinderprofile.
  // Das Kostenkonto ist für beide gemeinsam (ein Erlös, ein Guthaben), darum liegen die Mengen je Person bei Plus.
  family: {
    id: 'family',
    label: tr('Familie'),
    tagline: tr('Für zwei Erwachsene und eure Kinder'),
    priceMonthEur: 12.99,
    priceYearEur: 109.99,
    limits: {
      maxItems: 120,
      newItems: { count: 10, lifetime: false },
      newItemsYearly: 300,
      shopPhotos: 'all',
      tryOns: { count: 30, lifetime: false },
      avatars: { count: 1, lifetime: false, yearly: true },
      styleChat: { count: 30, lifetime: false },
    },
  },
};

/**
 * Kinderprofile (Regeln in `children.ts`): Premium hat eines (Alleinerziehende), Familie eines und bis zu drei weitere
 * gegen Aufpreis. Beträge sind Einstellungen: Der Store-Preis des jeweiligen Produkts ist maßgeblich.
 */
export const FAMILY = {
  maxChildren: 4,
  /** Aufpreis je weiterem Kind in Euro. */
  extraChildEur: { month: 4, year: 34 },
  /** Teile je Kind (Aussortiertes zählt nicht). */
  itemsPerChild: 150,
} as const;

/** Kinderprofile, die eine Stufe enthält (`paidChildren` = gebuchte Zahl bei Familie). */
export function childProfilesFor(plan: PlanId, paidChildren = 1): number {
  if (plan === 'premium') return 1;
  if (plan === 'family') return Math.min(FAMILY.maxChildren, Math.max(1, Math.round(paidChildren) || 1));
  return 0;
}

/** Preis von Familie mit `children` Kindern. */
export function familyPriceEur(children: number, period: BillingPeriod): number {
  const base = period === 'month' ? PLANS.family.priceMonthEur! : PLANS.family.priceYearEur!;
  const extra = Math.min(FAMILY.maxChildren, Math.max(1, children)) - 1;
  return Math.round((base + extra * FAMILY.extraChildEur[period]) * 100) / 100;
}

/**
 * Funktionen, die ein Abo brauchen. Die kostenlose Stufe hat keine davon; App (Sperren, Abo-Angebot) und
 * Server (KI-Aufrufe, Sicherung) fragen dieselbe Liste ab.
 */
export const PLAN_FEATURES = [
  'studio',
  'liveWeather',
  'moreSuggestions',
  'trip',
  'weekPlan',
  'styleChat',
  'shopTryOn',
  'value',
  'backup',
  'groupPhoto',
  'mailImport',
  'partner',
] as const;
export type PlanFeature = (typeof PLAN_FEATURES)[number];

/** Hat die Stufe diese Funktion? Alle bezahlten Stufen haben alle, die kostenlose keine. */
export function planHas(plan: PlanId, _feature: PlanFeature): boolean {
  return plan !== 'free';
}

/** Kurzer Name der Funktion für Sperr-Hinweise („… gibt es mit Plus“). */
export function featureLabel(feature: PlanFeature): string {
  switch (feature) {
    case 'studio':
      return tr('Das Studio mit Anprobe');
    case 'liveWeather':
      return tr('Outfits nach dem Wetter von heute');
    case 'moreSuggestions':
      return tr('Weitere Vorschläge für jeden Tag');
    case 'trip':
      return tr('Koffer packen');
    case 'weekPlan':
      return tr('Der Wochenplan');
    case 'styleChat':
      return tr('Die Stilberatung');
    case 'shopTryOn':
      return tr('Die Shop-Anprobe');
    case 'value':
      return tr('Der Wert deiner Teile');
    case 'backup':
      return tr('Die Cloud-Sicherung');
    case 'groupPhoto':
      return tr('Mehrere Teile aus einem Foto');
    case 'mailImport':
      return tr('Teile aus Bestellmails');
    case 'partner':
      return tr('Partner verknüpfen');
  }
}

/** Länge der Gratis-Probezeit von Plus im Store (einmal je Store-Konto, von Apple/Google verwaltet). */
export const STORE_TRIAL_DAYS = 14;

/**
 * Kontingente während der Gratis-Probezeit im Store: genug, um alles zu erleben, aber mit kleinem Budget
 * (ca. 2,40 $). Der Rest des Schranks bekommt Shop-Foto und Studio nach der ersten Zahlung.
 */
export const STORE_TRIAL_LIMITS = {
  shopPhotos: 12,
  /** Teile, die ans Studio-Modell angepasst werden (Vorder- und Rückansicht zählen einzeln). */
  fits: 24,
  tryOns: { count: 10, lifetime: true },
  avatars: { count: 1, lifetime: true },
  styleChat: { count: 10, lifetime: true },
} as const;

/** Gültige Kontingente eines Kontos: in der Store-Probezeit die kleineren Probe-Werte. */
export function limitsFor(plan: PlanId, storeTrial = false): PlanLimits {
  const l = PLANS[plan].limits;
  if (!storeTrial || plan === 'free') return l;
  return { ...l, shopPhotos: STORE_TRIAL_LIMITS.shopPhotos, tryOns: STORE_TRIAL_LIMITS.tryOns, avatars: STORE_TRIAL_LIMITS.avatars, styleChat: STORE_TRIAL_LIMITS.styleChat };
}

/** Stand der Testphase. */
export interface TrialStatus {
  endsAt: number;
  /** Angefangene Tage bis zum Ende (0 = vorbei). */
  daysLeft: number;
  expired: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Testphase ab ihrem Start; null für Stufen ohne Testphase. */
export function trialStatus(plan: Plan, startedAt: number, now: number = Date.now()): TrialStatus | null {
  if (!plan.trialDays) return null;
  const endsAt = startedAt + plan.trialDays * DAY_MS;
  const left = endsAt - now;
  return { endsAt, daysLeft: left > 0 ? Math.ceil(left / DAY_MS) : 0, expired: left <= 0 };
}

/** „noch 3 Tage“, „noch 1 Tag“, „endet heute“ bzw. „vorbei“. */
export function trialLeftLabel(t: TrialStatus): string {
  if (t.expired) return tr('vorbei');
  if (t.endsAt - Date.now() < DAY_MS) return tr('endet heute');
  return tp(t.daysLeft, 'noch 1 Tag', 'noch {count} Tage');
}

/** Produkt-IDs in App Store / Play Store (und RevenueCat) → Stufe und Laufzeit. */
export const STORE_PRODUCTS: Record<string, { plan: PlanId; period: BillingPeriod; children?: number }> = {
  plus_monthly: { plan: 'plus', period: 'month' },
  plus_yearly: { plan: 'plus', period: 'year' },
  premium_monthly: { plan: 'premium', period: 'month' },
  premium_yearly: { plan: 'premium', period: 'year' },
  // Familie: ein Produkt je Kinderzahl (Stores kennen keine Mengen bei Abos).
  family_monthly: { plan: 'family', period: 'month', children: 1 },
  family_yearly: { plan: 'family', period: 'year', children: 1 },
  family2_monthly: { plan: 'family', period: 'month', children: 2 },
  family2_yearly: { plan: 'family', period: 'year', children: 2 },
  family3_monthly: { plan: 'family', period: 'month', children: 3 },
  family3_yearly: { plan: 'family', period: 'year', children: 3 },
  family4_monthly: { plan: 'family', period: 'month', children: 4 },
  family4_yearly: { plan: 'family', period: 'year', children: 4 },
};

/** Stufe zu einer Store-Produkt-ID; Play-Store-IDs haben die Form „plus_monthly:base-plan“. */
export function productToPlan(productId: string | undefined | null): { plan: PlanId; period: BillingPeriod; children?: number } | null {
  if (!productId) return null;
  return STORE_PRODUCTS[productId.split(':')[0]] ?? null;
}

/** Store-Produkt-ID zu Stufe und Laufzeit (ohne Play-Basisplan), z. B. „plus_yearly“. */
export function storeProductId(plan: PlanId, period: BillingPeriod, children = 1): string | null {
  return Object.keys(STORE_PRODUCTS).find((id) => STORE_PRODUCTS[id].plan === plan && STORE_PRODUCTS[id].period === period && (STORE_PRODUCTS[id].children ?? 1) === children) ?? null;
}

/** Aus den Store-Angeboten das passende heraussuchen (unabhängig davon, wie die Angebote in RevenueCat gruppiert sind). */
export function findStoreOffer<T extends { productId: string }>(offers: readonly T[], plan: PlanId, period: BillingPeriod, children = 1): T | null {
  return offers.find((o) => {
    const p = productToPlan(o.productId);
    return p?.plan === plan && p.period === period && (p.children ?? 1) === children;
  }) ?? null;
}

/** Technische Obergrenzen je Teil (Wiederholungen, Pro-Nachbesserung, „neu erzeugen“). */
export const PER_ITEM_CAPS = {
  analyses: 3,
  shopPhotos: 6,
  checks: 6,
  /** Anpassungen ans Studio-Modell samt Prüfung und einmaliger Korrektur (neues persönliches Modell = neue Anpassung; Vorder- und Rückansicht). */
  fits: 30,
  /** Herauslösen aus einem Gruppenfoto (mehrere Teile auf einem Bild). */
  extracts: 2,
} as const;

/** Shop-Anprobe: Prüfungen von Shop-Screenshots je Anprobe im Kontingent (ohne Anziehen, z. B. nur Urteil). */
export const SHOP_CHECKS_PER_TRY_ON = 1;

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
export type QuotaKey = 'items' | 'newItems' | 'shopPhotos' | 'tryOns' | 'avatars' | 'styleChat';

export const QUOTA_LABEL: Record<QuotaKey, string> = {
  items: tr('Teile im Schrank'),
  newItems: tr('Neue Teile'),
  shopPhotos: tr('Shop-Fotos'),
  tryOns: tr('Anproben'),
  avatars: tr('Persönliches Modell'),
  styleChat: tr('Stil-Fragen'),
};

/** Ein Kontingent mit Verbrauch, wie es der Server an die App meldet. */
export interface QuotaStatus {
  key: QuotaKey;
  used: number;
  /** null = unbegrenzt. */
  limit: number | null;
  lifetime: boolean;
  /** Zählt je Kalenderjahr statt je Monat. */
  yearly?: boolean;
}

/** Zeitraum-Schlüssel eines Kontingents: „lifetime“, Jahr („Y2026“) oder Monat („2026-11“). */
export function quotaPeriod(limit: { lifetime: boolean; yearly?: boolean }, at: number = Date.now()): string {
  return limit.lifetime ? 'lifetime' : limit.yearly ? `Y${new Date(at).getUTCFullYear()}` : periodKey(at);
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
  /** Eine Frage an die Stylistin (Mittel aus erster Frage mit Cache-Aufbau und Folgefragen). */
  chatUsd: number;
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
  // Sonnet 5.5, Aufwand „low“: erste Frage ca. 2 Cent (Cache-Aufbau), Folgefragen 0,5–1 Cent.
  chatUsd: 0.012,
};

export function planEconomics(plan: Plan, e: PlanEconomicsInput = DEFAULT_ECONOMICS) {
  const net = (eur: number | null) => (eur == null ? 0 : (eur / (1 + e.vat)) * (1 - e.storeFee) * e.usdPerEur);
  const l = plan.limits;
  const tryOnsYear = l.tryOns.lifetime ? l.tryOns.count : l.tryOns.count * 12;
  const shopItems = l.shopPhotos === 'all' ? l.maxItems : l.shopPhotos;
  // Ohne Shop-Foto kostet ein Teil nur die Erkennung (ca. 2 Cent). Einmalige Neuaufnahmen (kostenlose Stufe) zählen
  // alle, auch die zum Austauschen; ans Studio-Modell angepasst wird nur mit Studio (Abo).
  const analysisUsd = 0.02;
  const analysed = l.newItems.lifetime ? Math.max(l.maxItems, l.newItems.count) : l.maxItems;
  const fitted = planHas(plan.id, 'studio') ? l.maxItems : 0;
  const avatarUsd = l.avatars.count > 0 ? e.avatarUsd : 0;
  const worstFirstYearUsd = shopItems * e.itemUsd + (analysed - shopItems) * analysisUsd + fitted * e.fitUsd + tryOnsYear * e.tryOnUsd + avatarUsd;
  // Stil-Chat bei voller Ausnutzung, getrennt ausgewiesen (siehe Test „Stil-Chat“ in plans.test.ts).
  const chatYearUsd = (l.styleChat.lifetime ? l.styleChat.count : l.styleChat.count * 12) * e.chatUsd;
  return {
    netMonthUsd: net(plan.priceMonthEur),
    netYearUsd: net(plan.priceYearEur),
    worstFirstYearUsd,
    chatYearUsd,
  };
}

/** Leistungen einer Stufe als kurze Zeilen für die Abo-Übersicht (als Nutzen formuliert). */
export function planFeatures(plan: Plan): string[] {
  const l = plan.limits;
  if (plan.id === 'free') {
    return [
      tr('Platz für {maxItems} Teile', { maxItems: l.maxItems }),
      tr('Jeden Tag ein Outfit-Vorschlag'),
      tr('Tagebuch, Serie und Monatsrückblick'),
      tr('{shopPhotos} Shop-Fotos und {tryOns} Anproben zum Ausprobieren', { shopPhotos: l.shopPhotos, tryOns: l.tryOns.count }),
    ];
  }
  return [
    ...(plan.id === 'family'
      ? [
          tr('Für zwei Erwachsene: Dein Partner oder deine Partnerin nutzt alles mit, ohne eigenes Abo'),
          tr('Ein Kinderprofil mit Größen, Mitwachsen und Packliste; weitere Kinder gegen Aufpreis'),
          tr('Je Erwachsenem: Platz für {maxItems} Teile', { maxItems: l.maxItems }),
        ]
      : [tr('Platz für {maxItems} Teile', { maxItems: l.maxItems })]),
    l.shopPhotos === 'all' ? tr('Jedes Teil als einheitliches Shop-Foto') : tr('{shopPhotos} Shop-Fotos zum Ausprobieren', { shopPhotos: l.shopPhotos }),
    l.tryOns.lifetime ? tr('{tryOns} Anproben im Studio zum Ausprobieren', { tryOns: l.tryOns.count }) : tr('{tryOns} Anproben im Studio pro Monat', { tryOns: l.tryOns.count }),
    tr('Stilberatung im Chat: {questions} Fragen pro Monat', { questions: l.styleChat.count }),
    tr('Alle Vorschläge, passend zum Wetter von heute'),
    tr('Koffer packen, Wochenplan und Shop-Anprobe'),
    tr('Wert deiner Teile und Cloud-Sicherung'),
    ...(plan.id === 'premium' ? [tr('Ein Kinderprofil mit Größen, Mitwachsen und Packliste')] : []),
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
 * Die kostenlose Stufe wird nie empfohlen: 40 Teile reichen zum Kennenlernen, aber für keinen ganzen
 * Kleiderschrank – wer gerade anfängt, wächst also sicher darüber hinaus. Empfohlen wird die
 * kleinste bezahlte Stufe, bei der der Schrank noch nicht „fast voll“ ist (unter 80 %, siehe
 * `limitState`), damit Luft für neue Teile bleibt:
 *   bis 95 Teile → Plus (120), ab 96 Teilen → Premium (250).
 * Passt keine Stufe mit Luft, ist es die größte.
 */
export function recommendedPlan(itemCount: number): PlanId {
  // Familie wird nie nach Schrankgröße empfohlen (sie ist für Haushalte mit Kindern, nicht für größere Schränke).
  const paid = PLAN_IDS.filter((id) => PLANS[id].priceMonthEur != null && id !== 'family');
  return paid.find((id) => limitState(itemCount, PLANS[id].limits.maxItems) === 'ok') ?? paid[paid.length - 1];
}

/** Reihenfolge der Stufen (0 = kostenlos), z. B. um nie unter der aktuellen Stufe zu empfehlen. */
export function planRank(id: PlanId): number {
  return PLAN_IDS.indexOf(id);
}

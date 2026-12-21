import { Linking, NativeModules, Platform } from 'react-native';

import { STORE_OFFER_IDS } from '@/domain/offers';
import { productToPlan, storeProductId, type BillingPeriod, type PlanId } from '@/domain/plans';
import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { reportError } from '@/services/crash';
import { track } from '@/services/metrics/bus';

/**
 * Abo-Kauf über RevenueCat (App Store / Google Play). RevenueCat kennt die Nutzerin nur unter der
 * anonymen Konto-ID des Servers (u_…); den Abo-Stand setzt der Server per Webhook
 * (server/src/billing.ts), die App fragt danach nur /v1/me ab.
 *
 * Aus, solange kein SDK-Schlüssel gesetzt ist (EXPO_PUBLIC_REVENUECAT_ANDROID_KEY „goog_…“ bzw.
 * EXPO_PUBLIC_REVENUECAT_IOS_KEY „appl_…“; öffentliche Schlüssel, dürfen ins Bundle), ohne Backend,
 * in Expo Go und in älteren APKs ohne natives Modul. Paket nie oben importieren.
 */

type PurchasesLib = typeof import('react-native-purchases');
type PurchasesPackage = import('react-native-purchases').PurchasesPackage;
type SubscriptionOption = import('react-native-purchases').SubscriptionOption;
type PurchasesStoreProductDiscount = import('react-native-purchases').PurchasesStoreProductDiscount;
type PurchasesWinBackOffer = import('react-native-purchases').PurchasesWinBackOffer;
type PurchasesUiLib = typeof import('react-native-purchases-ui');

const API_KEY: string =
  Platform.OS === 'ios' ? (process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '') : (process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '');

let cached: PurchasesLib | null | undefined;
function lib(): PurchasesLib | null {
  if (cached !== undefined) return cached;
  try {
    cached =
      API_KEY && isBackendMode() && NativeModules.RNPurchases
        ? // eslint-disable-next-line @typescript-eslint/no-require-imports
          (require('react-native-purchases') as PurchasesLib)
        : null;
  } catch {
    cached = null;
  }
  return cached;
}

/** Kann in dieser App gekauft werden? (Sonst zeigt die Abo-Seite „Bald verfügbar“.) */
export function purchasesAvailable(): boolean {
  return lib() != null;
}

let configuredFor: string | null = null;

/** Mit der Konto-ID verbinden; bei einem Kontowechsel (Wiederherstellung) neu anmelden. */
export async function connectPurchases(accountId: string | null | undefined): Promise<void> {
  const rc = lib();
  if (!rc || !accountId || configuredFor === accountId) return;
  try {
    if (configuredFor == null) {
      rc.default.configure({ apiKey: API_KEY, appUserID: accountId });
      if (__DEV__) void rc.default.setLogLevel(rc.LOG_LEVEL.WARN);
    } else {
      await rc.default.logIn(accountId);
    }
    configuredFor = accountId;
  } catch (e) {
    reportError(e, 'purchases.connect');
  }
}

export interface StoreOffer {
  productId: string;
  plan: PlanId;
  period: BillingPeriod;
  /** Preis wie im Store, in der Landeswährung (z. B. „59,99 €“). Maßgeblich gegenüber den Preisen in plans.ts. */
  priceString: string;
  /** Gratis-Probezeit dieses Angebots in Tagen (nur wenn der Store sie diesem Store-Konto noch anbietet). */
  freeTrialDays?: number;
  /** Nur Familie: enthaltene Kinderprofile. */
  children?: number;
  pkg: PurchasesPackage;
}

/** Tage der Gratis-Probezeit aus dem Einführungsangebot des Stores (Preis 0); sonst undefined. */
function freeTrialDays(intro: { price: number; periodUnit: string; periodNumberOfUnits: number; cycles: number } | null | undefined): number | undefined {
  if (!intro || intro.price !== 0) return undefined;
  const perUnit = intro.periodUnit === 'DAY' ? 1 : intro.periodUnit === 'WEEK' ? 7 : intro.periodUnit === 'MONTH' ? 30 : intro.periodUnit === 'YEAR' ? 365 : 0;
  const days = perUnit * intro.periodNumberOfUnits * Math.max(1, intro.cycles);
  return days > 0 ? days : undefined;
}

/** Alle Abo-Angebote aus RevenueCat (über alle Angebotsgruppen hinweg). */
export async function loadStoreOffers(): Promise<StoreOffer[]> {
  const rc = lib();
  if (!rc || !configuredFor) return [];
  const offerings = await rc.default.getOfferings();
  const seen = new Set<string>();
  const offers: StoreOffer[] = [];
  for (const offering of Object.values(offerings.all)) {
    for (const pkg of offering.availablePackages) {
      const productId = pkg.product.identifier;
      if (seen.has(productId)) continue;
      seen.add(productId);
      const product = productToPlan(productId);
      if (product) offers.push({ productId, plan: product.plan, period: product.period, children: product.children, priceString: pkg.product.priceString, freeTrialDays: freeTrialDays(pkg.product.introPrice), pkg });
    }
  }
  return offers;
}

export type PurchaseOutcome = { status: 'ok' } | { status: 'cancelled' } | { status: 'error'; message: string };

/**
 * Kauft ein Abo. `current` = laufendes Abo, damit Google Play einen Wechsel (Plus ↔ Premium,
 * monatlich ↔ jährlich) als Umstellung statt als zweites Abo behandelt.
 */
export async function purchase(offer: StoreOffer, current?: { plan: PlanId; period: BillingPeriod | null; children?: number } | null): Promise<PurchaseOutcome> {
  return trackedPurchase(offer.productId, () => purchaseRaw(offer, current));
}

/** Kennzahlen: Kauf begonnen und Ausgang (abgeschlossen, abgebrochen, Fehler). */
async function trackedPurchase(kind: string, run: () => Promise<PurchaseOutcome>): Promise<PurchaseOutcome> {
  track('purchase_start', kind);
  const result = await run();
  if (result.status === 'ok') track('purchase_done', kind);
  else track('purchase_cancel', result.status === 'cancelled' ? kind : 'error');
  return result;
}

async function purchaseRaw(offer: StoreOffer, current?: { plan: PlanId; period: BillingPeriod | null; children?: number } | null): Promise<PurchaseOutcome> {
  const rc = lib();
  if (!rc) return { status: 'error', message: t('Käufe sind in dieser Version noch nicht möglich.') };
  try {
    const old = Platform.OS === 'android' ? await ownedSubscriptionToReplace(rc, offer.productId, current) : null;
    const change = old ? { oldProductIdentifier: old } : null;
    await rc.default.purchasePackage(offer.pkg, null, change);
    return { status: 'ok' };
  } catch (e) {
    if ((e as { userCancelled?: boolean } | null)?.userCancelled) return { status: 'cancelled' };
    reportError(e, 'purchases.buy');
    const message = e instanceof Error && e.message ? e.message : t('Der Kauf hat nicht geklappt. Bitte später noch einmal versuchen.');
    return { status: 'error', message };
  }
}

/**
 * Welches Abo dieses Store-Kontos ein Kauf ersetzt (nur Google Play). Maßgeblich ist, was der Store wirklich führt:
 * Eine Stufe vom Server ohne Store-Abo (Einstiegs-Probezeit, Geschenkmonat, eingelöster Code, Familie vom Partner)
 * darf nie als altes Produkt übergeben werden, sonst lehnt Google den Kauf ab („arguments … invalid“).
 */
async function ownedSubscriptionToReplace(
  rc: PurchasesLib,
  newProductId: string,
  current?: { plan: PlanId; period: BillingPeriod | null; children?: number } | null,
): Promise<string | null> {
  const owned = (await rc.default.getCustomerInfo()).activeSubscriptions
    .map((id) => id.split(':')[0])
    .filter((id) => productToPlan(id) && id !== newProductId.split(':')[0]);
  if (!owned.length) return null;
  // Bei mehreren das nehmen, das zur Stufe vom Server passt.
  const expected = current && current.plan !== 'free' && current.period ? storeProductId(current.plan, current.period, current.plan === 'family' ? (current.children ?? 1) : 1) : null;
  return (expected && owned.includes(expected) ? expected : owned[0]) ?? null;
}

/** Frühere Käufe dieses Store-Kontos wieder diesem Konto zuordnen. Liefert true, wenn ein Abo aktiv ist. */
export async function restorePurchases(): Promise<boolean> {
  const rc = lib();
  if (!rc) return false;
  const info = await rc.default.restorePurchases();
  return info.activeSubscriptions.length > 0;
}

/** Link zur Abo-Verwaltung im Store (Kündigen, Zahlungsart). */
export async function manageSubscriptionUrl(): Promise<string | null> {
  const rc = lib();
  if (rc && configuredFor) {
    try {
      const info = await rc.default.getCustomerInfo();
      if (info.managementURL) return info.managementURL;
    } catch {
      // Rückfall unten
    }
  }
  return Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions';
}

// ── Sonder-Angebote (Jahresabo-Wechsel, Einladung, Rückholung) ─────────────────────────────────────────────────

export type SpecialOfferKind = 'yearlySwitch' | 'invite' | 'winBack';

/**
 * Ein Angebot, das der Store dieser Kundin gerade macht. Google liefert nur Angebote, für die sie berechtigt ist
 * (`subscriptionOptions` mit dem Tag aus `STORE_OFFER_IDS`); Apple über Werbe- bzw. Win-back-Angebote mit dieser
 * Kennung. Fehlt es im Store, gibt es kein Angebot und die App zeigt nichts.
 */
export interface SpecialOffer {
  kind: SpecialOfferKind;
  offer: StoreOffer;
  /** Preis des Angebots wie im Store („49,99 €“, „0,00 €“). */
  priceString: string;
  /** Regulärer Preis danach. */
  fullPriceString: string;
  option?: SubscriptionOption;
  discount?: PurchasesStoreProductDiscount;
  winBack?: PurchasesWinBackOffer;
}

/**
 * Apple verlangt Angebots-Kennungen, die in der ganzen App eindeutig sind. Darum heißen sie am zweiten Abo
 * `<kennung>_<stufe>` (z. B. `jahreswechsel_premium`); beides gilt als dasselbe Angebot.
 */
function matchesOfferId(id: string | null | undefined, tag: string): boolean {
  return !!id && (id === tag || id.startsWith(`${tag}_`));
}

const TAG: Record<SpecialOfferKind, string> = { yearlySwitch: STORE_OFFER_IDS.yearlySwitch, invite: STORE_OFFER_IDS.invite, winBack: STORE_OFFER_IDS.winBack };

/** Angebot für Stufe und Laufzeit suchen (z. B. Jahresabo-Wechsel: `plus`, `year`). */
export async function loadSpecialOffer(kind: SpecialOfferKind, plan: PlanId, period: BillingPeriod): Promise<SpecialOffer | null> {
  const rc = lib();
  if (!rc || !configuredFor) return null;
  try {
    const offer = (await loadStoreOffers()).find((o) => o.plan === plan && o.period === period && (o.children ?? 1) === 1);
    if (!offer) return null;
    const product = offer.pkg.product;
    const tag = TAG[kind];
    if (Platform.OS === 'android') {
      const option = product.subscriptionOptions?.find((o) => !o.isBasePlan && (o.tags.includes(tag) || o.id.endsWith(`:${tag}`)));
      const phase = option?.pricingPhases[0];
      if (!option || !phase) return null;
      return { kind, offer, option, priceString: phase.price.formatted, fullPriceString: option.fullPricePhase?.price.formatted ?? product.priceString };
    }
    if (kind === 'winBack') {
      const offers = await rc.default.getEligibleWinBackOffersForPackage(offer.pkg).catch(() => undefined);
      const winBack = offers?.find((o) => matchesOfferId(o.identifier, tag));
      return winBack ? { kind, offer, winBack, priceString: winBack.priceString, fullPriceString: product.priceString } : null;
    }
    const discount = product.discounts?.find((d) => matchesOfferId(d.identifier, tag));
    return discount ? { kind, offer, discount, priceString: discount.priceString, fullPriceString: product.priceString } : null;
  } catch (e) {
    reportError(e, 'purchases.special');
    return null;
  }
}

/** Sonder-Angebot kaufen. `current` = laufendes Abo (Google stellt dann um statt ein zweites Abo anzulegen). */
export async function purchaseSpecial(special: SpecialOffer, current?: { plan: PlanId; period: BillingPeriod | null } | null): Promise<PurchaseOutcome> {
  return trackedPurchase(`special_${special.kind}`, () => purchaseSpecialRaw(special, current));
}

async function purchaseSpecialRaw(special: SpecialOffer, current?: { plan: PlanId; period: BillingPeriod | null } | null): Promise<PurchaseOutcome> {
  const rc = lib();
  if (!rc) return { status: 'error', message: t('Käufe sind in dieser Version noch nicht möglich.') };
  try {
    if (special.option) {
      const old = current && current.plan !== 'free' && current.period ? storeProductId(current.plan, current.period) : null;
      await rc.default.purchaseSubscriptionOption(special.option, old ? { oldProductIdentifier: old } : null);
    } else if (special.winBack) {
      await rc.default.purchasePackageWithWinBackOffer(special.offer.pkg, special.winBack);
    } else if (special.discount) {
      const promo = await rc.default.getPromotionalOffer(special.offer.pkg.product, special.discount);
      if (!promo) return { status: 'error', message: t('Dieses Angebot gilt für dein Store-Konto gerade nicht.') };
      await rc.default.purchaseDiscountedPackage(special.offer.pkg, promo);
    } else {
      return { status: 'error', message: t('Dieses Angebot gilt für dein Store-Konto gerade nicht.') };
    }
    return { status: 'ok' };
  } catch (e) {
    if ((e as { userCancelled?: boolean } | null)?.userCancelled) return { status: 'cancelled' };
    reportError(e, 'purchases.special.buy');
    const message = e instanceof Error && e.message ? e.message : t('Der Kauf hat nicht geklappt. Bitte später noch einmal versuchen.');
    return { status: 'error', message };
  }
}

/**
 * Einladungs-Angebot im App Store: eigener Angebotscode (vom Server). Öffnet die Einlöse-Seite mit vorausgefülltem
 * Code bzw. das Einlöse-Fenster. Liefert false, wenn das hier nicht geht (Android nutzt `loadSpecialOffer('invite', …)`).
 */
export async function redeemAppStoreCode(code: string | null | undefined, appleAppId: string | null | undefined): Promise<boolean> {
  const rc = lib();
  if (Platform.OS !== 'ios' || !rc || !code) return false;
  try {
    if (appleAppId) {
      await Linking.openURL(`https://apps.apple.com/redeem?ctx=offercodes&id=${encodeURIComponent(appleAppId)}&code=${encodeURIComponent(code)}`);
    } else {
      await rc.default.presentCodeRedemptionSheet();
    }
    return true;
  } catch (e) {
    reportError(e, 'purchases.redeem');
    return false;
  }
}

// ── Kundencenter (Kündigen mit Grund und Angebot) ─────────────────────────────────────────────────────────────

let cachedUi: PurchasesUiLib | null | undefined;
function uiLib(): PurchasesUiLib | null {
  if (cachedUi !== undefined) return cachedUi;
  try {
    cachedUi =
      lib() && NativeModules.RNCustomerCenter
        ? // eslint-disable-next-line @typescript-eslint/no-require-imports
          (require('react-native-purchases-ui') as PurchasesUiLib)
        : null;
  } catch {
    cachedUi = null;
  }
  return cachedUi;
}

/**
 * RevenueCat-Kundencenter: Abo verwalten und kündigen. Beim Kündigen fragt es nach dem Grund und zeigt das im
 * RevenueCat-Dashboard eingerichtete Angebot (z. B. „Zu teuer“ → 2 Monate zum halben Preis). Gibt es das Modul
 * nicht (ältere App, Web), öffnet `manageSubscriptionUrl()` die Abo-Seite im Store.
 */
export function customerCenterAvailable(): boolean {
  return uiLib() != null && !!configuredFor;
}

export async function openCustomerCenter(): Promise<boolean> {
  const ui = uiLib();
  if (!ui || !configuredFor) return false;
  try {
    await ui.default.presentCustomerCenter();
    return true;
  } catch (e) {
    reportError(e, 'purchases.customerCenter');
    return false;
  }
}

// ── Zusatzkäufe (Anproben-Paket, Modell-Wechsel, Abo verschenken) ───────────────────────────────────────────────

type PurchasesStoreProduct = import('react-native-purchases').PurchasesStoreProduct;

export interface ExtraOffer {
  productId: string;
  /** Preis wie im Store, in der Landeswährung. */
  priceString: string;
  product: PurchasesStoreProduct;
}

/**
 * Einmalkäufe aus dem Store (verbrauchbar). Gebucht wird auf dem Server per Webhook (server/src/extras.ts);
 * nach dem Kauf fragt die App /v1/me bzw. /v1/extras neu ab. Fehlt ein Produkt im Store, fehlt es hier.
 */
export async function loadExtraOffers(productIds: readonly string[]): Promise<ExtraOffer[]> {
  const rc = lib();
  if (!rc || !configuredFor || !productIds.length) return [];
  try {
    const products = await rc.default.getProducts([...productIds], rc.PRODUCT_CATEGORY.NON_SUBSCRIPTION);
    return products.map((product) => ({ productId: product.identifier, priceString: product.priceString, product }));
  } catch (e) {
    reportError(e, 'purchases.extras');
    return [];
  }
}

export async function purchaseExtra(offer: ExtraOffer): Promise<PurchaseOutcome> {
  const rc = lib();
  if (!rc) return { status: 'error', message: t('Käufe sind in dieser Version noch nicht möglich.') };
  try {
    await rc.default.purchaseStoreProduct(offer.product);
    return { status: 'ok' };
  } catch (e) {
    if ((e as { userCancelled?: boolean } | null)?.userCancelled) return { status: 'cancelled' };
    reportError(e, 'purchases.extras.buy');
    const message = e instanceof Error && e.message ? e.message : t('Der Kauf hat nicht geklappt. Bitte später noch einmal versuchen.');
    return { status: 'error', message };
  }
}

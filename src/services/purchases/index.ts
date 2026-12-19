import { NativeModules, Platform } from 'react-native';

import { productToPlan, storeProductId, type BillingPeriod, type PlanId } from '@/domain/plans';
import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { reportError } from '@/services/crash';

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
  const rc = lib();
  if (!rc) return { status: 'error', message: t('Käufe sind in dieser Version noch nicht möglich.') };
  try {
    const old = current && current.plan !== 'free' && current.period ? storeProductId(current.plan, current.period, current.plan === 'family' ? (current.children ?? 1) : 1) : null;
    const change = Platform.OS === 'android' && old ? { oldProductIdentifier: old } : null;
    await rc.default.purchasePackage(offer.pkg, null, change);
    return { status: 'ok' };
  } catch (e) {
    if ((e as { userCancelled?: boolean } | null)?.userCancelled) return { status: 'cancelled' };
    reportError(e, 'purchases.buy');
    const message = e instanceof Error && e.message ? e.message : t('Der Kauf hat nicht geklappt. Bitte später noch einmal versuchen.');
    return { status: 'error', message };
  }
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

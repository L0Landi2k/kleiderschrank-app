import type { BillingPeriod, PlanId } from '@/domain/plans';

/** Web (Testplattform): kein Kauf, Abo-Seite zeigt „Bald verfügbar“. */
export function purchasesAvailable(): boolean {
  return false;
}
export async function connectPurchases(_accountId: string | null | undefined): Promise<void> {}

export interface StoreOffer {
  productId: string;
  plan: PlanId;
  period: BillingPeriod;
  priceString: string;
  pkg: unknown;
}
export async function loadStoreOffers(): Promise<StoreOffer[]> {
  return [];
}
export type PurchaseOutcome = { status: 'ok' } | { status: 'cancelled' } | { status: 'error'; message: string };
export async function purchase(_offer: StoreOffer, _current?: { plan: PlanId; period: BillingPeriod | null } | null): Promise<PurchaseOutcome> {
  return { status: 'cancelled' };
}
export async function restorePurchases(): Promise<boolean> {
  return false;
}
export async function manageSubscriptionUrl(): Promise<string | null> {
  return null;
}

export type SpecialOfferKind = 'yearlySwitch' | 'invite' | 'winBack';
export interface SpecialOffer {
  kind: SpecialOfferKind;
  offer: StoreOffer;
  priceString: string;
  fullPriceString: string;
}
export async function loadSpecialOffer(_kind: SpecialOfferKind, _plan: PlanId, _period: BillingPeriod): Promise<SpecialOffer | null> {
  return null;
}
export async function purchaseSpecial(_special: SpecialOffer, _current?: { plan: PlanId; period: BillingPeriod | null } | null): Promise<PurchaseOutcome> {
  return { status: 'cancelled' };
}
export async function redeemAppStoreCode(_code: string | null | undefined, _appleAppId: string | null | undefined): Promise<boolean> {
  return false;
}
export function customerCenterAvailable(): boolean {
  return false;
}
export async function openCustomerCenter(): Promise<boolean> {
  return false;
}

export interface ExtraOffer {
  productId: string;
  priceString: string;
  product: unknown;
}
export async function loadExtraOffers(_productIds: readonly string[]): Promise<ExtraOffer[]> {
  return [];
}
export async function purchaseExtra(_offer: ExtraOffer): Promise<PurchaseOutcome> {
  return { status: 'cancelled' };
}

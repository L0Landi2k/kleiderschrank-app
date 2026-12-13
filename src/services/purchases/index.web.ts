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

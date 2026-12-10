import { useEffect } from 'react';
import { create } from 'zustand';

import type { ClaimReason, MarketDenial, OrderAction, OrderStatus } from '@/domain/market';
import type { ListingTraits } from '@/domain/marketMatch';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { apiFetch, BackendError, errorFrom, isBackendMode } from '@/services/backend/api';
import { shrinkForUpload } from '@/services/studio/shrink';

/**
 * Marktplatz-Anbindung (Server: server/src/market.ts). Der Server entscheidet, ob der Marktplatz
 * für dieses Konto an ist (MARKET_ENABLED oder Testerliste). Ist er aus oder läuft die App ohne
 * Backend, zeigt die App keinen Einstieg.
 */

export interface MarketStatus {
  enabled: boolean;
  canTrade?: boolean;
  denial?: MarketDenial | null;
  paymentsReady?: boolean;
  seller?: { payoutsEnabled: boolean; completedSales: number; lostClaims: number };
}

export interface MarketTraits extends Omit<ListingTraits, 'id'> {
  condition?: string;
  conditionNotes?: string;
  fit?: string;
  material?: string;
  runsSize?: RunsSize;
  wornFit?: WornFit;
}

export const RUNS_SIZE = ['small', 'true', 'large'] as const;
export type RunsSize = (typeof RUNS_SIZE)[number];
export const RUNS_SIZE_LABEL: Record<RunsSize, string> = { small: t('Fällt klein aus'), true: t('Normal'), large: t('Fällt groß aus') };
export const WORN_FIT = ['tight', 'regular', 'loose'] as const;
export type WornFit = (typeof WORN_FIT)[number];
export const WORN_FIT_LABEL: Record<WornFit, string> = { tight: t('Eng getragen'), regular: t('Normal getragen'), loose: t('Locker getragen') };

export interface Listing {
  id: string;
  sellerId: string;
  garmentId: string | null;
  createdAt: number;
  status: 'draft' | 'active' | 'reserved' | 'sold' | 'removed';
  title: string;
  description: string;
  priceCents: number;
  shippingCents: number;
  traits: MarketTraits;
  photoCount: number;
  hasCover: boolean;
}

export interface SellerProfile {
  memberSince: number | null;
  verified: boolean;
  completedSales: number;
  claimRate: number;
  ratings: number;
  avgStars: number | null;
}

export interface Order {
  id: string;
  listingId: string;
  role: 'buyer' | 'seller';
  createdAt: number;
  status: OrderStatus;
  statusAt: number;
  deadline: number | null;
  priceCents: number;
  shippingCents: number;
  discountPercent: number;
  feeCents: number;
  payoutCents: number;
  tracking: string | null;
  returnTracking: string | null;
  refundedCents: number;
}

export interface Claim {
  reason: ClaimReason;
  text: string;
  photo_count: number;
  seller_note: string | null;
  decision: 'open' | 'valid' | 'rejected';
}

export interface Message {
  at: number;
  mine: boolean;
  text: string;
}

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!isBackendMode()) throw new BackendError(t('Der Marktplatz braucht die Verbindung zum Server.'));
  const res = await apiFetch(path, init);
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

const post = <T>(path: string, body?: unknown) =>
  json<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });

// ── Status (Schalter) ───────────────────────────────────────────────────────────

interface MarketState {
  status: MarketStatus | null;
  loading: boolean;
}

export const useMarket = create<MarketState>(() => ({ status: null, loading: false }));

/** Status holen; ohne Backend oder bei Fehler gilt der Marktplatz als aus. */
export async function refreshMarketStatus(): Promise<MarketStatus> {
  if (!isBackendMode()) {
    const off = { enabled: false };
    useMarket.setState({ status: off });
    return off;
  }
  useMarket.setState({ loading: true });
  try {
    const status = await json<MarketStatus>('/v1/market/status');
    useMarket.setState({ status });
    return status;
  } catch {
    const off = { enabled: false };
    useMarket.setState((s) => ({ status: s.status ?? off }));
    return useMarket.getState().status ?? off;
  } finally {
    useMarket.setState({ loading: false });
  }
}

/** Ist der Marktplatz für dieses Konto an? Holt den Status beim ersten Aufruf. */
export function useMarketEnabled(): boolean {
  const status = useMarket((s) => s.status);
  useEffect(() => {
    if (status === null && !useMarket.getState().loading) void refreshMarketStatus();
  }, [status]);
  return !!status?.enabled;
}

// ── Inserate ────────────────────────────────────────────────────────────────────

export const fetchFeed = (category?: string) =>
  json<{ listings: Listing[] }>(`/v1/market/listings${category ? `?category=${encodeURIComponent(category)}` : ''}`).then((r) => r.listings);

export const fetchListing = (id: string) => json<{ listing: Listing; seller: SellerProfile }>(`/v1/market/listings/${encodeURIComponent(id)}`);

export const fetchMine = () => json<{ listings: Listing[]; orders: Order[] }>('/v1/market/me');

export const removeListing = (id: string) => json<{ ok: boolean }>(`/v1/market/listings/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Merkmale eines Teils fürs Inserat (stammen aus der Erkennung beim Einscannen). */
export function traitsOf(g: Garment, extra: { runsSize?: RunsSize; wornFit?: WornFit } = {}): MarketTraits {
  return {
    category: g.category,
    subcategory: g.subcategory,
    name: g.name,
    colors: g.colors,
    pattern: g.pattern,
    styleTags: g.styleTags,
    formality: g.formality,
    occasions: g.occasions,
    gender: g.gender,
    size: g.size,
    brand: g.brand,
    brandTier: g.brandTier,
    condition: g.condition,
    conditionNotes: g.conditionNotes,
    fit: g.fit,
    material: g.material,
    ...extra,
  };
}

async function uploadPhoto(path: string, uri: string): Promise<void> {
  const { base64, mime } = await shrinkForUpload(uri, 1600);
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const res = await apiFetch(path, { method: 'PUT', headers: { 'content-type': mime }, body: bytes });
  if (!res.ok) throw await errorFrom(res);
}

/**
 * Inserat anlegen, Fotos hochladen, veröffentlichen. Foto 0 = Shop-Foto (freigestelltes Teil),
 * danach die echten Fotos (Pflicht: mindestens 3).
 */
export async function publishGarment(input: {
  garment: Garment;
  title: string;
  description: string;
  priceCents: number;
  shippingCents: number;
  runsSize?: RunsSize;
  wornFit?: WornFit;
  photos: string[];
  onProgress?: (text: string) => void;
}): Promise<Listing> {
  input.onProgress?.(t('Inserat wird angelegt …'));
  const { listing } = await post<{ listing: Listing }>('/v1/market/listings', {
    garmentId: input.garment.id,
    title: input.title,
    description: input.description,
    priceCents: input.priceCents,
    shippingCents: input.shippingCents,
    traits: traitsOf(input.garment, { runsSize: input.runsSize, wornFit: input.wornFit }),
  });
  try {
    input.onProgress?.(t('Shop-Foto wird hochgeladen …'));
    await uploadPhoto(`/v1/market/listings/${listing.id}/photos/0`, input.garment.imageUri);
    for (let i = 0; i < input.photos.length; i++) {
      input.onProgress?.(t('Foto {n} von {total} wird hochgeladen …', { n: i + 1, total: input.photos.length }));
      await uploadPhoto(`/v1/market/listings/${listing.id}/photos/${i + 1}`, input.photos[i]);
    }
    input.onProgress?.(t('Wird veröffentlicht …'));
    return (await post<{ listing: Listing }>(`/v1/market/listings/${listing.id}/publish`)).listing;
  } catch (e) {
    // Halbfertigen Entwurf nicht liegen lassen.
    await removeListing(listing.id).catch(() => undefined);
    throw e;
  }
}

const photoCache = new Map<string, Promise<string>>();

/** Foto eines Inserats als Data-URI (der Server verlangt die Anmeldung, deshalb kein direkter Bild-Link). */
export function listingPhoto(id: string, n: number): Promise<string> {
  const key = `${id}/${n}`;
  let p = photoCache.get(key);
  if (!p) {
    p = (async () => {
      const res = await apiFetch(`/v1/market/listings/${encodeURIComponent(id)}/photos/${n}`);
      if (!res.ok) throw await errorFrom(res);
      const type = res.headers.get('content-type') ?? 'image/jpeg';
      const bytes = new Uint8Array(await res.arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `data:${type};base64,${btoa(s)}`;
    })();
    p.catch(() => photoCache.delete(key));
    photoCache.set(key, p);
  }
  return p;
}

// ── Kauf und Bestellungen ───────────────────────────────────────────────────────

export const buyListing = (id: string) => post<{ orderId: string; checkoutUrl: string }>(`/v1/market/listings/${encodeURIComponent(id)}/buy`);

export const fetchOrder = (id: string) => json<{ order: Order; listing: Listing; claim: Claim | null }>(`/v1/market/orders/${encodeURIComponent(id)}`);

export const orderAction = (id: string, action: OrderAction, body: Record<string, unknown> = {}) =>
  post<{ order: Order }>(`/v1/market/orders/${encodeURIComponent(id)}/${action}`, body).then((r) => r.order);

export const uploadClaimPhoto = (orderId: string, n: number, uri: string) => uploadPhoto(`/v1/market/orders/${encodeURIComponent(orderId)}/claim_photos/${n}`, uri);

export const fetchMessages = (orderId: string) => json<{ messages: Message[] }>(`/v1/market/orders/${encodeURIComponent(orderId)}/messages`).then((r) => r.messages);

export const sendMessage = (orderId: string, text: string) =>
  post<{ messages: Message[] }>(`/v1/market/orders/${encodeURIComponent(orderId)}/messages`, { text }).then((r) => r.messages);

export const rateOrder = (orderId: string, stars: number, text = '') => post<{ ok: boolean }>(`/v1/market/orders/${encodeURIComponent(orderId)}/rating`, { stars, text });

export const sellerOnboardUrl = () => post<{ url: string }>('/v1/market/seller/onboard').then((r) => r.url);

export const refreshSeller = () => post<{ payoutsEnabled: boolean }>('/v1/market/seller/refresh');

export function errorText(e: unknown): string {
  return e instanceof BackendError || e instanceof Error ? e.message : t('Etwas ist schiefgelaufen. Bitte erneut versuchen.');
}

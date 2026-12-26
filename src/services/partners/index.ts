import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { offerGender, safeHttps, type PartnerOffer } from '@/domain/partners';
import type { WardrobeType } from '@/domain/types';
import type { GapId } from '@/domain/wardrobeGaps';
import { deviceLocales } from '@/i18n/detect';
import { apiFetch, BACKEND_URL, errorFrom, isBackendMode } from '@/services/backend/api';

/**
 * Angebote der Shop-Partner zu „Was dir fehlt“ (Server: server/src/partners.ts, Regeln: src/domain/partners.ts).
 * Solange die Funktion aus ist oder kein Partner etwas Passendes hat, bleibt die Liste leer und die App zeigt nichts davon.
 * Gesendet werden nur die Kennungen der Basics, das Land und Damen/Herren – nichts aus dem Schrank.
 */

export type OffersByGap = Partial<Record<GapId, PartnerOffer[]>>;

const TTL_MS = 30 * 60_000;
const cache = new Map<string, { at: number; offers: OffersByGap }>();

/** Land für Preise und Versand: Region des Geräts, sonst Deutschland. */
export function shopCountry(locales: readonly string[] = deviceLocales()): string {
  for (const l of locales) {
    const region = l.split(/[-_]/).slice(1).find((p) => /^[a-z]{2}$/i.test(p));
    if (region) return region.toUpperCase();
  }
  return 'DE';
}

async function loadOffers(gaps: readonly GapId[], type: WardrobeType | undefined): Promise<OffersByGap> {
  const gender = offerGender(type);
  const path = `/v1/partners/offers?gaps=${[...gaps].sort().join(',')}&country=${shopCountry()}${gender ? `&gender=${gender}` : ''}`;
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.offers;
  const res = await apiFetch(path);
  if (!res.ok) return {};
  const { offers } = (await res.json()) as { offers?: OffersByGap };
  cache.set(path, { at: Date.now(), offers: offers ?? {} });
  return offers ?? {};
}

/** Angebote zu den Basics; leer, solange nichts da ist (nie ein Ladezustand oder Fehler für die Nutzerin). */
export function usePartnerOffers(gaps: readonly GapId[], type: WardrobeType | undefined): OffersByGap {
  const [offers, setOffers] = useState<OffersByGap>({});
  const key = gaps.join(',');
  useEffect(() => {
    if (!isBackendMode() || !key) return;
    let alive = true;
    loadOffers(key.split(',') as GapId[], type)
      .then((o) => alive && setOffers(o))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, type]);
  return offers;
}

export const offerImageUrl = (offer: PartnerOffer) => `${BACKEND_URL}${offer.image}`;

/** Angebot im Shop öffnen; der Server nennt den Link und zählt den Klick (ohne Konto). */
export async function openOffer(offer: PartnerOffer): Promise<void> {
  const res = await apiFetch('/v1/partners/click', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: offer.id }) });
  if (!res.ok) throw await errorFrom(res);
  const url = safeHttps(((await res.json()) as { url?: unknown }).url);
  if (url) await Linking.openURL(url);
}

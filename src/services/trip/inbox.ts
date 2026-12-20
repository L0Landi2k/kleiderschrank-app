import { useEffect, useState } from 'react';

import { isoDate } from '@/domain/catalog';
import { sanitizeTripDraft, type TripDraft } from '@/domain/tripShare';
import { deleteTripInboxItem, fetchTripInbox, isBackendMode, isSignedOut } from '@/services/backend/api';
import { useFeature } from '@/store/account';

export interface MailTrip {
  id: string;
  draft: TripDraft;
}

/**
 * Reisen aus weitergeleiteten Buchungsmails (Booking.com, Airbnb, Flug …): beim Öffnen von „Koffer packen“
 * abholen. Nur mit Backend und Abo (der Server nimmt sonst gar keine an).
 */
export function useMailTrips(): { trips: MailTrip[]; dismiss: (id: string) => void } {
  const trip = useFeature('trip');
  const [trips, setTrips] = useState<MailTrip[]>([]);
  useEffect(() => {
    if (!trip || !isBackendMode() || isSignedOut()) return;
    let alive = true;
    fetchTripInbox()
      .then(({ items }) => {
        if (!alive) return;
        const today = isoDate();
        setTrips(
          items.flatMap((i) => {
            const draft = sanitizeTripDraft(i.draft, today);
            return draft?.places.length ? [{ id: i.id, draft }] : [];
          }),
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [trip]);
  const dismiss = (id: string) => {
    setTrips((list) => list.filter((x) => x.id !== id));
    void deleteTripInboxItem(id).catch(() => undefined);
  };
  return { trips, dismiss };
}

import { router } from 'expo-router';

import { isoDate } from '@/domain/catalog';
import { sortTrips } from '@/domain/trip';
import { useTrips } from '@/store/trips';

/**
 * Öffnet „Koffer packen“: ohne Reisen gleich das Anlegen, mit genau einer kommenden die Reise selbst,
 * sonst die Liste.
 */
export function openTripPlanner() {
  const trips = useTrips.getState().trips;
  const next = sortTrips(trips, isoDate()).upcoming[0];
  router.push((next && trips.length === 1 ? `/trip/${next.id}` : trips.length ? '/trip' : '/trip/new') as never);
}

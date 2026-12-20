import { useEffect } from 'react';

import { isoDate } from '@/domain/catalog';
import { tasterAllowsNewTrip, tasterState, tasterTripId, type TasterKind, type TasterState } from '@/domain/tasters';
import { track } from '@/services/metrics';
import { useIsFree } from '@/store/account';
import { useTrips } from '@/store/trips';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Kostprobe einer Abo-Funktion (nur kostenlose Stufe, je einmal, ohne KI-Kosten). `state` ist „off“, wenn die
 * Kostprobe hier nicht gilt (Abo, Prototyp ohne Backend). Die Reise der Kostprobe wird gemerkt, sobald es sie gibt.
 */
export function useTaster(kind: TasterKind): { state: TasterState | 'off'; start: () => void; allowsNewTrip: boolean } {
  const free = useIsFree();
  const log = useWardrobe((s) => s.profile.tasters);
  const setProfile = useWardrobe((s) => s.setProfile);
  const trips = useTrips((s) => s.trips);
  const today = isoDate();
  const tripId = kind === 'trip' ? tasterTripId(log, trips) : undefined;
  const remember = kind === 'trip' && !!log?.trip && !log.trip.tripId && !!tripId;
  useEffect(() => {
    if (remember && tripId) {
      const current = useWardrobe.getState().profile.tasters;
      if (current?.trip && !current.trip.tripId) setProfile({ tasters: { ...current, trip: { ...current.trip, tripId } } });
    }
  }, [remember, tripId, setProfile]);
  if (!free) return { state: 'off', start: () => undefined, allowsNewTrip: false };
  return {
    state: tasterState(kind, log, today, trips),
    allowsNewTrip: kind === 'trip' && tasterAllowsNewTrip(log, trips),
    start: () => {
      const current = useWardrobe.getState().profile.tasters ?? {};
      if (current[kind]) return;
      setProfile({ tasters: { ...current, [kind]: { date: isoDate() } } });
      track('taster', kind);
    },
  };
}

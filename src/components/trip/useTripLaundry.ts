import { isoDate } from '@/domain/catalog';
import { laundryOn, wornOrPlanned, type LaundryInfo } from '@/domain/laundry';
import type { Trip } from '@/domain/types';
import { useWardrobe } from '@/store/wardrobe';

/** Teile, die am Abreisetag voraussichtlich noch in der Wäsche sind. Ab der Abreise leer: Dann ist gepackt. */
export function useTripLaundry(trip: Trip): ReadonlyMap<string, LaundryInfo> {
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const planned = useWardrobe((s) => s.planned);
  const laundryDays = useWardrobe((s) => s.profile.laundryDays);
  const today = isoDate();
  if (trip.start < today) return new Map();
  return laundryOn(garments, wornOrPlanned(wearLog, planned, today), trip.start, laundryDays);
}

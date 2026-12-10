import { useLocalSearchParams } from 'expo-router';

import { TripScreen } from '@/components/trip/TripScreen';

export default function TripRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TripScreen id={Array.isArray(id) ? id[0] : id} />;
}

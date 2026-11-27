import { useLocalSearchParams } from 'expo-router';

import { GarmentDetail } from '@/components/wardrobe/GarmentDetail';

export default function GarmentRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GarmentDetail id={Array.isArray(id) ? id[0] : id} />;
}

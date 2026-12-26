import { useLocalSearchParams } from 'expo-router';

import { OccasionEditor } from '@/components/outfit/OccasionEditor';

export default function OccasionRoute() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  return <OccasionEditor id={Array.isArray(id) ? id[0] : id} fromToday={from === 'today'} />;
}

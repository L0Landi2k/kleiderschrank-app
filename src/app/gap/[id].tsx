import { useLocalSearchParams } from 'expo-router';

import { GapScreen } from '@/components/gaps/GapScreen';

export default function GapRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GapScreen id={Array.isArray(id) ? id[0] : id} />;
}

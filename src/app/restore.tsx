import { useLocalSearchParams } from 'expo-router';

import { RestoreScreen } from '@/components/backup/RestoreScreen';

export default function RestoreRoute() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  return <RestoreScreen fromAccount={from === 'account'} />;
}

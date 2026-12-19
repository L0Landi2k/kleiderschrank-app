import { FeatureGate } from '@/components/account/FeatureGate';
import { TripListScreen } from '@/components/trip/TripListScreen';
import { t } from '@/i18n';

export default function TripListRoute() {
  return (
    <FeatureGate feature="trip" title={t('Koffer packen')} icon="briefcase-outline" back taster="trip">
      <TripListScreen />
    </FeatureGate>
  );
}

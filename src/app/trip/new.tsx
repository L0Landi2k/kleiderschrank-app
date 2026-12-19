import { FeatureGate } from '@/components/account/FeatureGate';
import { TripCreateScreen } from '@/components/trip/TripCreateScreen';
import { t } from '@/i18n';

export default function TripCreateRoute() {
  return (
    <FeatureGate feature="trip" title={t('Koffer packen')} icon="briefcase-outline" back taster="trip" newTrip>
      <TripCreateScreen />
    </FeatureGate>
  );
}

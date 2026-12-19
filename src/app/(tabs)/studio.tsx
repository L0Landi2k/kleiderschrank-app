import { FeatureGate } from '@/components/account/FeatureGate';
import { StudioScreen } from '@/components/studio/StudioScreen';
import { t } from '@/i18n';

export default function StudioRoute() {
  return (
    <FeatureGate feature="studio" title={t('Studio')} icon="body-outline">
      <StudioScreen />
    </FeatureGate>
  );
}

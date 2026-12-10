import { TrialGate } from '@/components/account/Trial';
import { StudioScreen } from '@/components/studio/StudioScreen';
import { t } from '@/i18n';

export default function StudioRoute() {
  return (
    <TrialGate title={t('Studio')} what={t('Das Studio mit Anprobe')}>
      <StudioScreen />
    </TrialGate>
  );
}

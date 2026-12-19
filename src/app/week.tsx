import { FeatureGate } from '@/components/account/FeatureGate';
import { WeekPlanScreen } from '@/components/week/WeekPlanScreen';
import { t } from '@/i18n';

export default function WeekRoute() {
  return (
    <FeatureGate feature="weekPlan" title={t('Wochenplan')} icon="calendar-outline" back taster="weekPlan">
      <WeekPlanScreen />
    </FeatureGate>
  );
}

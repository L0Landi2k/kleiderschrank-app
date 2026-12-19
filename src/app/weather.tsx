import { FeatureGate } from '@/components/account/FeatureGate';
import { WeatherSetup } from '@/components/outfit/WeatherSetup';
import { t } from '@/i18n';

export default function WeatherRoute() {
  return (
    <FeatureGate feature="liveWeather" title={t('Wetter')} icon="partly-sunny-outline" back>
      <WeatherSetup />
    </FeatureGate>
  );
}

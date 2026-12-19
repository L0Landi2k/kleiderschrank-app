import { FeatureGate } from '@/components/account/FeatureGate';
import { ShopScreen } from '@/components/shop/ShopScreen';
import { t } from '@/i18n';

export default function ShopRoute() {
  return (
    <FeatureGate feature="shopTryOn" title={t('Shop-Anprobe')} icon="bag-handle-outline" back>
      <ShopScreen />
    </FeatureGate>
  );
}

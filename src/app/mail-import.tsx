import { FeatureGate } from '@/components/account/FeatureGate';
import { MailImportScreen } from '@/components/mail/MailImportScreen';
import { t } from '@/i18n';

export default function MailImportRoute() {
  return (
    <FeatureGate feature="mailImport" title={t('Bestellmails')} icon="mail-outline" back>
      <MailImportScreen />
    </FeatureGate>
  );
}

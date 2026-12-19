import { FeatureGate } from '@/components/account/FeatureGate';
import { ChatScreen } from '@/components/chat/ChatScreen';
import { t } from '@/i18n';

export default function ChatRoute() {
  return (
    <FeatureGate feature="styleChat" title={t('Stylistin')} icon="chatbubble-ellipses-outline" back>
      <ChatScreen />
    </FeatureGate>
  );
}

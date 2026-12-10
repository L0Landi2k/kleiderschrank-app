import { TrialGate } from '@/components/account/Trial';
import { ChatScreen } from '@/components/chat/ChatScreen';
import { t } from '@/i18n';

export default function ChatRoute() {
  return (
    <TrialGate title={t('Stylistin')} what={t('Die Stilberatung')}>
      <ChatScreen />
    </TrialGate>
  );
}

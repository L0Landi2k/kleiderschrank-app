import { TrialGate } from '@/components/account/Trial';
import { ChatScreen } from '@/components/chat/ChatScreen';

export default function ChatRoute() {
  return (
    <TrialGate title="Stylistin" what="Die Stilberatung">
      <ChatScreen />
    </TrialGate>
  );
}

import { TrialGate } from '@/components/account/Trial';
import { StudioScreen } from '@/components/studio/StudioScreen';

export default function StudioRoute() {
  return (
    <TrialGate title="Studio" what="Das Studio mit Anprobe">
      <StudioScreen />
    </TrialGate>
  );
}

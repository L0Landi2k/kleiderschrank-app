import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button, EmptyState, Header, Notice, Screen, TextLink } from '@/components/ui';
import { trialLeftLabel } from '@/domain/plans';
import { useTrial } from '@/store/account';
import { colors, spacing } from '@/theme';

/** Ab hier erinnert ein Hinweis an das Ende der Testphase. */
const REMIND_DAYS = 3;

/** Soll der Testphase-Hinweis gerade erscheinen (letzte Tage oder vorbei)? */
export function useTrialNoticeVisible(): boolean {
  const trial = useTrial();
  return !!trial && (trial.expired || trial.daysLeft <= REMIND_DAYS);
}

/** Hinweis zur Testphase: in den letzten Tagen „endet in …“, danach „vorbei“. */
export function TrialNotice() {
  const router = useRouter();
  const trial = useTrial();
  if (!trial || (!trial.expired && trial.daysLeft > REMIND_DAYS)) return null;
  const when =
    trialLeftLabel(trial) === 'endet heute'
      ? 'endet heute'
      : `endet am ${new Date(trial.endsAt).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}`;
  const text = trial.expired
    ? 'Deine Testphase ist vorbei. Deine Teile bleiben erhalten, mit einem Abo geht es weiter.'
    : `Deine Testphase ${when}. Mit einem Abo geht alles nahtlos weiter.`;
  return (
    <View testID="trial-notice">
      <Notice
        icon={trial.expired ? 'lock-closed-outline' : 'hourglass-outline'}
        text={text}
        action={
          <TextLink
            testID="trial-notice-plans"
            accessibilityLabel="Abo ansehen"
            label="Abo ansehen"
            color={colors.warningText}
            onPress={() => router.push('/plans' as never)}
          />
        }
      />
    </View>
  );
}

/** Ersetzt Heute und Studio, wenn die Testphase vorbei ist. Der Schrank bleibt sichtbar. */
export function TrialEnded({ what }: { what: string }) {
  const router = useRouter();
  return (
    <View style={{ flex: 1, justifyContent: 'center' }} testID="trial-ended">
      <EmptyState
        icon="lock-closed-outline"
        title="Deine Testphase ist vorbei"
        text={`${what} gibt es mit Plus oder Premium. Alles, was du aufgebaut hast, bleibt erhalten und ist sofort wieder da.`}
        action={
          <View style={{ gap: spacing.sm, alignItems: 'center' }}>
            <Button testID="trial-ended-plans" icon="sparkles-outline" label="Abo ansehen" onPress={() => router.push('/plans' as never)} />
            <TextLink testID="trial-ended-wardrobe" accessibilityLabel="Zum Kleiderschrank" label="Zum Kleiderschrank" onPress={() => router.navigate('/' as never)} />
          </View>
        }
      />
    </View>
  );
}

/** Ganzer Bildschirm hinter der Testphase: nach ihrem Ende statt des Inhalts der Hinweis. */
export function TrialGate({ title, what, children }: { title: string; what: string; children: ReactNode }) {
  const trial = useTrial();
  if (!trial?.expired) return children;
  return (
    <Screen>
      <Header title={title} />
      <TrialEnded what={what} />
    </Screen>
  );
}

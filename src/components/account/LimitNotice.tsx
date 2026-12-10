import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { SignedOutNotice } from '@/components/backup/SignedOutNotice';
import { Notice, TextLink } from '@/components/ui';
import { limitState } from '@/domain/plans';
import { t } from '@/i18n';
import { useBackup } from '@/store/backup';
import { colors } from '@/theme';

import { TrialNotice, useTrialNoticeVisible } from './Trial';
import { useItemUsage } from './usage';

/**
 * Hinweis, wenn die Testphase endet bzw. vorbei ist oder der Schrank fast oder ganz voll ist (nur mit Backend; im Prototyp gibt es
 * keine Limits). Liest die Stores selbst und braucht keine Props.
 */
export function LimitNotice() {
  const router = useRouter();
  const usage = useItemUsage();
  // Testphase endet bald oder ist vorbei: das ist wichtiger als der Füllstand.
  const trialNotice = useTrialNoticeVisible();
  const signedOut = useBackup((s) => s.signedOut);
  // Abgemeldet: Füllstand und Testphase gehören zum umgezogenen Konto – stattdessen der Hinweis dazu.
  if (signedOut) return <SignedOutNotice />;
  if (trialNotice) return <TrialNotice />;
  if (!usage || usage.limit == null) return null;
  const state = limitState(usage.used, usage.limit);
  if (state === 'ok') return null;
  const text =
    state === 'near'
      ? t('Dein Schrank ist fast voll: {used} von {limit} Teilen.', { used: usage.used, limit: usage.limit })
      : t('Dein Schrank ist voll ({limit} Teile). Mit dem nächsten Abo passen mehr hinein.', { limit: usage.limit });
  return (
    <View testID="limit-notice">
      <Notice
        icon={state === 'full' ? 'file-tray-full-outline' : 'file-tray-stacked-outline'}
        text={text}
        action={
          <TextLink
            testID="limit-notice-plans"
            accessibilityLabel={t('Abo ansehen, mehr Platz im Schrank')}
            label={t('Mehr Platz')}
            color={colors.warningText}
            onPress={() => router.push('/plans' as never)}
          />
        }
      />
    </View>
  );
}

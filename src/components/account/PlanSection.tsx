import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, Button, Txt } from '@/components/ui';
import { PLANS, trialLeftLabel } from '@/domain/plans';
import { locale, t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { useAccount, useTrial } from '@/store/account';
import { useBackup } from '@/store/backup';
import { spacing } from '@/theme';

import { OfflineLine, QuotaBar } from './QuotaBar';
import { RedeemCode } from './RedeemCode';
import { useItemUsage } from './usage';

/**
 * Abo im Profil, kompakt: aktuelle Stufe, Platz im Schrank und der Weg zur Abo-Seite.
 * Vergleich, Preise und Kauf liegen auf `/plans`.
 */
const trialEndDate = (at: number) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });

export function PlanSection() {
  const router = useRouter();
  const status = useAccount((s) => s.status);
  const error = useAccount((s) => s.error);
  const backend = isBackendMode();
  const items = useItemUsage();
  const trial = useTrial();
  // Abgemeldet: Abo und Testphase gehören zum Konto auf dem anderen Handy – hier nichts Veraltetes zeigen.
  const signedOut = useBackup((s) => s.signedOut);

  if (backend && signedOut) {
    return (
      <View style={{ gap: spacing.md }}>
        <Txt variant="small" muted testID="plan-signed-out">
          {t('Dein Abo gehört zum Konto auf dem anderen Handy. Unter „Sicherung“ kannst du es wiederherstellen oder hier neu beginnen.')}
        </Txt>
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.head}>
        <Txt variant="headline" testID="plan-current" style={{ flexShrink: 1 }}>
          {backend ? `${PLANS[status?.user.plan ?? 'free'].label}${trial ? ` · ${trialLeftLabel(trial)}` : status?.user.storeTrial ? ` · ${t('Probezeit')}` : ''}` : t('Abo-Stufen')}
        </Txt>
        {backend ? null : <Badge label={t('Vorschau')} tone="highlight" />}
      </View>
      {backend ? (
        <>
          {trial ? (
            <Txt variant="small" muted testID="plan-trial-note">
              {trial.expired
                ? t('Deine Teile bleiben erhalten. Vorschläge, Studio und neue Teile gibt es jetzt mit Plus oder Premium.')
                : t('Bis {date} alles kostenlos ausprobieren, danach weiter mit einem Abo.', { date: new Date(trial.endsAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })}
            </Txt>
          ) : status?.user.storeTrial && status.user.planExpiresAt ? (
            <Txt variant="small" muted testID="plan-store-trial-note">
              {status.user.introTrial
                ? t('Du testest Plus bis {date}, ganz ohne Abo. Danach nutzt du Tuckly kostenlos weiter, deine Teile bleiben.', { date: trialEndDate(status.user.planExpiresAt) })
                : t('Deine Gratis-Probezeit läuft bis {date}. Danach beginnt dein Abo.', { date: trialEndDate(status.user.planExpiresAt) })}
            </Txt>
          ) : status?.user.plan === 'free' || !status ? (
            <Txt variant="small" muted testID="plan-free-note">
              {t('Dein Schrank und jeden Tag ein Outfit, dauerhaft kostenlos. Mit Plus kommen Studio, Vorschläge nach dem Wetter, Koffer packen und Platz für deinen ganzen Schrank dazu.')}
            </Txt>
          ) : null}
          {items ? <QuotaBar quota={items} /> : null}
          {error ? <OfflineLine /> : null}
        </>
      ) : (
        <Txt variant="small" muted testID="plan-preview-note">
          {t('So sehen die Abos aus, wenn die App in den Stores ist. Bis dahin nutzt du alles ohne Limits.')}
        </Txt>
      )}
      <Button testID="open-plans" variant="secondary" small icon="sparkles-outline" label={t('Abo ansehen')} onPress={() => router.push('/plans' as never)} />
      {backend ? <RedeemCode /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});

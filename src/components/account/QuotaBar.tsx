import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { QUOTA_LABEL, limitState, type QuotaStatus } from '@/domain/plans';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/** Verbrauch eines Kontingents als Balken: dunkel, ab 80 % camel, voll rot. */
export function QuotaBar({ quota }: { quota: QuotaStatus }) {
  const limit = quota.limit ?? 1;
  const share = Math.min(1, quota.used / Math.max(1, limit));
  const state = limitState(quota.used, limit);
  const fill = state === 'full' ? colors.dislike : state === 'near' ? colors.highlight : colors.accent;
  return (
    <View style={{ gap: spacing.xs }} testID={`quota-${quota.key}`} accessibilityLabel={t('{label}: {used} von {limit}', { label: QUOTA_LABEL[quota.key], used: quota.used, limit })}>
      <View style={styles.row}>
        <Txt variant="small">{QUOTA_LABEL[quota.key]}</Txt>
        <Txt variant="small" muted>
          {quota.lifetime || quota.key === 'items'
            ? t('{used} von {limit}', { used: quota.used, limit })
            : quota.yearly
              ? t('{used} von {limit} im Jahr', { used: quota.used, limit })
              : t('{used} von {limit} im Monat', { used: quota.used, limit })}
        </Txt>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: fill }]} />
      </View>
    </View>
  );
}

/** Konto-Stand konnte nicht geladen werden: ruhiger Hinweis statt technischer Fehlermeldung. */
export function OfflineLine() {
  return (
    <Txt variant="caption" testID="account-offline">
      {t('Dein Abo-Stand lässt sich gerade nicht abrufen. Angezeigt wird der zuletzt bekannte Stand.')}
    </Txt>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});

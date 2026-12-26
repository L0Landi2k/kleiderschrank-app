import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Txt } from '@/components/ui';
import { storeUpdateFor, storeUpdateSnoozed, storeUpdateUrl } from '@/domain/storeRelease';
import { t } from '@/i18n';
import { nativeBuild } from '@/services/backend/device';
import { useAccount } from '@/store/account';
import { useStoreUpdate } from '@/store/storeUpdate';
import { colors, radius, shadow, spacing } from '@/theme';

/**
 * Hinweis „Neue Version verfügbar“ mit Knopf zum Store. Nur wenn dort wirklich eine neuere Fassung liegt
 * (`AccountStatus.releases`); stille Updates meldet `UpdateBanner`.
 */
export function StoreUpdateBanner() {
  const insets = useSafeAreaInsets();
  const status = useAccount((s) => s.status);
  const { snoozed, hydrated, snooze } = useStoreUpdate();
  const [now] = useState(() => Date.now());
  const update = storeUpdateFor(Platform.OS, nativeBuild(), status?.releases, (status?.user.testerUntil ?? 0) > now);
  if (!update || !hydrated || storeUpdateSnoozed(snoozed, update.build, now)) return null;
  return (
    <View style={[styles.banner, { top: insets.top + spacing.sm }]} testID="store-update-banner" accessibilityRole="alert">
      <Txt variant="small" style={styles.text}>
        {t('Neue Version verfügbar')}
      </Txt>
      <Button testID="store-update-open" small variant="outline" label={t('Zum Store')} onPress={() => void Linking.openURL(storeUpdateUrl(update)).catch(() => undefined)} />
      <IconButton testID="store-update-later" icon="close" color={colors.onAccent} label={t('Später')} onPress={() => snooze(update.build)} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    ...shadow.lg,
  },
  text: { flex: 1, fontWeight: '600', color: colors.onAccent },
});

import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TextLink, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { useFeature } from '@/store/account';
import { useBackup } from '@/store/backup';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { BackupOptIn } from './BackupOptIn';

/** Ab so vielen eigenen Teilen bietet der Schrank einmal die Sicherung an. */
export const BACKUP_OFFER_MIN = 5;

/** Einmaliges, wegklickbares Angebot im Schrank. Ohne Backend unsichtbar. */
export function BackupOffer() {
  const own = useWardrobe((s) => s.garments.filter((g) => !g.demo).length);
  const show = useBackup((s) => s.hydrated && !s.enabled && !s.offerDismissed && !s.signedOut && !s.restore);
  const [open, setOpen] = useState(false);
  const backupIncluded = useFeature('backup');
  // Die Sicherung gehört zum Abo: kostenlos kein Angebot (im Profil steht der Hinweis dazu).
  if (!isBackendMode() || !backupIncluded || (!show && !open) || own < BACKUP_OFFER_MIN) return null;
  return (
    <View style={styles.box} testID="backup-offer">
      <Ionicons name="cloud-upload-outline" size={18} color={colors.highlight} />
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Txt variant="small">{t('Deinen Schrank sichern? Dann ist er auch nach einem Handywechsel wieder da.')}</Txt>
        <View style={{ flexDirection: 'row' }}>
          <TextLink testID="backup-offer-open" label={t('Einschalten')} color={colors.highlight} onPress={() => setOpen(true)} />
        </View>
      </View>
      <Pressable
        testID="backup-offer-dismiss"
        accessibilityRole="button"
        accessibilityLabel={t('Angebot ausblenden')}
        hitSlop={14}
        onPress={() => useBackup.getState().set({ offerDismissed: true })}
        style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}>
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
      <BackupOptIn visible={open} mode="on" onClose={() => setOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.highlightBg,
  },
  close: { padding: spacing.xs },
});

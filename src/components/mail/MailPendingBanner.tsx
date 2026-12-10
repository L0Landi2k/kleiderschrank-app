import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { t, tp } from '@/i18n';
import { useMail } from '@/services/mail/import';
import { hasQuickImportStatus, useQuickImport } from '@/services/quickImport';
import { colors, GUTTER, radius, spacing } from '@/theme';

/**
 * Schmaler Hinweis im Schrank: Teile aus einer weitergeleiteten Bestellung warten auf Auswahl.
 * Solange der Schnell-Import läuft bzw. sein Ergebnis zeigt, bleibt der Hinweis weg (nur eine Meldung zur Zeit).
 */
export function MailPendingBanner() {
  const router = useRouter();
  const count = useMail((s) => s.items.length);
  const importing = useQuickImport(hasQuickImportStatus);
  if (!count || importing) return null;
  const text = tp(count, '1 bestelltes Teil wartet', '{count} bestellte Teile warten');
  return (
    <Pressable
      testID="mail-pending-banner"
      accessibilityRole="button"
      accessibilityLabel={t('{text}. Ansehen', { text })}
      onPress={() => router.push('/mail-import' as never)}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
      <Ionicons name="mail-unread-outline" size={20} color={colors.highlight} />
      <View style={styles.text}>
        <Txt variant="small" style={styles.title}>
          {text}
        </Txt>
      </View>
      <Txt variant="label" style={{ color: colors.highlight }}>
        {t('Ansehen')}
      </Txt>
      <Ionicons name="chevron-forward" size={16} color={colors.highlight} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: GUTTER,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.highlightBg,
  },
  text: { flex: 1 },
  title: { fontWeight: '600', color: colors.text },
});

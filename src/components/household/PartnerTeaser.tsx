import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { t, tp } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/** Statusband auf „Heute“: Der Partner hat ein Outfit vorgeschlagen. Gleiche Fläche wie Reise und Serie. */
export function PartnerTeaser({ name, count }: { name: string; count: number }) {
  const title = tp(count, '{name} hat dir ein Outfit vorgeschlagen', '{name} hat dir {count} Outfits vorgeschlagen', { name });
  return (
    <Pressable
      testID="partner-teaser"
      accessibilityRole="button"
      accessibilityLabel={t('{title}. Ansehen', { title })}
      onPress={() => router.push('/household' as never)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.icon}>
        <Ionicons name="heart-outline" size={18} color={colors.highlight} />
      </View>
      <View style={styles.text}>
        <Txt variant="small" numberOfLines={1} style={styles.title}>
          {title}
        </Txt>
        <Txt variant="caption" numberOfLines={1}>
          {t('Ansehen und speichern')}
        </Txt>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  icon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  text: { flex: 1, gap: 1 },
  title: { fontWeight: '600' },
});

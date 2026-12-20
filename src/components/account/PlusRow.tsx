import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Txt } from '@/components/ui';
import type { PlanFeature } from '@/domain/plans';
import { t } from '@/i18n';
import { colors, radius, sizes, spacing } from '@/theme';

import { useTrackSeen } from '@/services/metrics';

import { useOpenPlans } from './FeatureGate';

/**
 * Ruhige Zeile an der Stelle einer Abo-Funktion (z. B. statt des Werts eines Teils): sagt, was es mit Plus gäbe,
 * und führt zur Abo-Seite. Bewusst unaufdringlich – eine Zeile, kein Banner.
 */
export function PlusRow({ feature, text, testID, style }: { feature: PlanFeature; text: string; testID?: string; style?: StyleProp<ViewStyle> }) {
  const openPlans = useOpenPlans();
  useTrackSeen('offer_seen', `row_${feature}`);
  return (
    <Pressable
      testID={testID ?? `plus-row-${feature}`}
      accessibilityRole="button"
      accessibilityLabel={t('{text} Abo ansehen', { text })}
      onPress={() => openPlans(feature)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }, style]}>
      <Ionicons name="sparkles-outline" size={18} color={colors.highlight} />
      <Txt variant="small" style={{ flex: 1 }}>
        {text}
      </Txt>
      <View style={styles.tag}>
        <Txt variant="caption" style={{ color: colors.highlight, fontWeight: '600' }}>
          Plus
        </Txt>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: sizes.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  tag: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.highlight },
});

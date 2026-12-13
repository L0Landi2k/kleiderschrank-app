import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Txt } from '@/components/ui';
import { aiReportMailto, type AiImageKind } from '@/domain/legal';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/**
 * Kennzeichnung „KI-generiert“ auf KI-Bildern (Anprobe, Shop-Foto, persönliches Modell).
 * Antippen öffnet eine Meldung per Mail (Richtlinie der Stores für generative KI, DSA).
 */
export function AiBadge({ kind, style, testID }: { kind: AiImageKind; style?: StyleProp<ViewStyle>; testID?: string }) {
  const report = () => {
    const url = aiReportMailto(kind, t('Meldung KI-Bild'), t('Was stimmt mit dem Bild nicht? (Gerne einen Screenshot anhängen.)'));
    void Linking.openURL(url).catch(() => undefined);
  };
  return (
    <Pressable
      testID={testID ?? 'ai-badge'}
      accessibilityRole="button"
      accessibilityLabel={t('KI-generiertes Bild. Antippen, um es zu melden.')}
      onPress={report}
      hitSlop={12}
      style={({ pressed }) => [styles.pill, pressed && { opacity: 0.7 }, style]}>
      <Ionicons name="sparkles" size={10} color={colors.textMuted} />
      <Txt variant="caption" style={styles.text}>
        {t('KI-generiert')}
      </Txt>
      <Ionicons name="flag-outline" size={10} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.overlayLight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  text: { fontSize: 10, lineHeight: 13, color: colors.textMuted },
});

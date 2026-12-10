import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Txt } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, sizes, spacing } from '@/theme';

/** Einstieg auf „Heute“: sieht aus wie ein Eingabefeld und öffnet den Stil-Chat. */
export function ChatEntry({ style }: { style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  return (
    <Pressable
      testID="chat-open"
      accessibilityRole="button"
      accessibilityLabel={t('Deine Stylistin fragen')}
      onPress={() => router.push('/chat' as never)}
      style={({ pressed }) => [styles.pill, pressed && { backgroundColor: colors.surfacePressed }, style]}>
      <View style={styles.mark}>
        <Ionicons name="sparkles" size={14} color={colors.highlight} />
      </View>
      <Txt muted style={{ flex: 1 }} numberOfLines={1}>
        {t('Frag deine Stylistin …')}
      </Txt>
      <Ionicons name="arrow-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.control,
    paddingLeft: spacing.sm,
    paddingRight: spacing.lg,
    borderRadius: radius.pill,
    // Weiß mit feiner Linie wie ein Suchfeld – hebt sich von den beigen Karten darüber ab.
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  mark: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.highlightBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

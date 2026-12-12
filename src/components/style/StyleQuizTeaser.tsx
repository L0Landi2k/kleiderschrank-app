import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

/** Ab so vielen Trage-Einträgen kennt Tuckly den Stil auch ohne Quiz; der Hinweis entfällt. */
const QUIZ_TEASER_MAX_WEARS = 5;

/** Hinweis auf das Stil-Quiz unter „Heute“: nur für neue Nutzerinnen, bis gemacht oder weggeklickt. */
export function useStyleQuizDue(): boolean {
  const hydrated = useWardrobe((s) => s.hydrated);
  const done = useWardrobe((s) => !!s.profile.styleQuiz || !!s.profile.styleQuizDismissed);
  const wears = useWardrobe((s) => s.wearLog.length);
  return hydrated && !done && wears < QUIZ_TEASER_MAX_WEARS;
}

/** Schmale Karte wie der Rückblick-Hinweis: „Stil-Quiz, eine Minute“. */
export function StyleQuizTeaser() {
  const setProfile = useWardrobe((s) => s.setProfile);
  const title = t('Stil-Quiz, eine Minute');
  return (
    <View style={styles.box} testID="style-quiz-teaser">
      <Pressable
        testID="style-quiz-teaser-open"
        accessibilityRole="button"
        accessibilityLabel={t('{title}. Quiz starten', { title })}
        onPress={() => router.push('/style-quiz' as never)}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.7 }]}>
        <View style={styles.icon}>
          <Ionicons name="sparkles-outline" size={18} color={colors.highlight} />
        </View>
        <View style={styles.text}>
          <Txt variant="small" numberOfLines={1} style={styles.title}>
            {title}
          </Txt>
          <View style={styles.cta}>
            <Txt variant="caption" style={styles.ctaText} numberOfLines={1}>
              {t('Vorschläge, die sofort zu dir passen')}
            </Txt>
            <Ionicons name="arrow-forward" size={12} color={colors.highlight} />
          </View>
        </View>
      </Pressable>
      <IconButton
        testID="style-quiz-teaser-dismiss"
        icon="close"
        size={18}
        color={colors.textMuted}
        label={t('Hinweis ausblenden')}
        onPress={() => setProfile({ styleQuizDismissed: true })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.highlightBg,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  icon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  text: { flex: 1, gap: 1 },
  title: { fontWeight: '600' },
  cta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  ctaText: { color: colors.highlight, fontWeight: '600', flexShrink: 1 },
});

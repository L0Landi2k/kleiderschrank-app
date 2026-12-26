import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ToneCard } from '@/components/tone';
import { capitalize } from '@/components/text';
import { Button, Txt } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import { styleOverview } from '@/domain/styleProfile';
import { locale, t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing, tones } from '@/theme';

const DOT = 34;
const COLORS_SHOWN = 5;

const openQuiz = () => router.push('/style-quiz' as never);

/** „Mein Stil“ groß oben im Profil: gelernte Stil-Wörter und Farben, Einstieg ins Quiz. Vor dem Quiz die Einladung dazu. */
export function StyleCard() {
  const prefs = useWardrobe((s) => s.prefs);
  const garments = useWardrobe((s) => s.garments);
  const quizDone = !!useWardrobe((s) => s.profile.styleQuiz);
  const o = styleOverview(prefs, garments, Date.now());
  const known = quizDone || o.words.length > 0;

  return (
    <ToneCard tone="style" testID="profile-style">
      <View style={styles.text}>
        <Txt variant="small" style={styles.eyebrow}>
          {t('Mein Stil')}
        </Txt>
        <Txt variant="headline" testID="profile-style-words">
          {o.words.length ? capitalize(o.words.map((w) => w.toLocaleLowerCase(locale())).join(', ')) : known ? t('Noch am Kennenlernen') : t('Was steht dir, was magst du?')}
        </Txt>
      </View>
      {o.colors.length ? (
        <View style={styles.dots} accessible accessibilityLabel={t('Deine Farben: {colors}', { colors: o.colors.slice(0, COLORS_SHOWN).map((c) => COLOR_INFO[c].label).join(', ') })}>
          {o.colors.slice(0, COLORS_SHOWN).map((c, i) => (
            <View key={c} style={[styles.dot, i > 0 && styles.dotNext, { backgroundColor: COLOR_INFO[c].hex }]} />
          ))}
        </View>
      ) : null}
      {quizDone ? (
        <View style={styles.actions}>
          <Button testID="profile-open-style" label={t('Stil ansehen')} onPress={() => router.push('/style' as never)} style={styles.action} />
          <Button testID="profile-quiz" variant="outline" label={t('Quiz auffrischen')} onPress={openQuiz} style={[styles.action, styles.white]} />
        </View>
      ) : (
        <View style={styles.stack}>
          <Button testID="profile-quiz" label={t('Stil-Quiz starten, 1 Minute')} onPress={openQuiz} />
          {known ? <Button testID="profile-open-style" variant="outline" label={t('Stil ansehen')} onPress={() => router.push('/style' as never)} style={styles.white} /> : null}
        </View>
      )}
    </ToneCard>
  );
}

const styles = StyleSheet.create({
  text: { gap: spacing.xs },
  eyebrow: { fontWeight: '600', color: tones.style.ink },
  dots: { flexDirection: 'row' },
  dot: { width: DOT, height: DOT, borderRadius: radius.pill, borderWidth: 2, borderColor: tones.style.bg },
  dotNext: { marginLeft: -spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm },
  stack: { gap: spacing.sm },
  action: { flex: 1, paddingHorizontal: spacing.sm },
  white: { backgroundColor: colors.bg, borderColor: colors.bg },
});

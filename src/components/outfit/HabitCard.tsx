import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { WEEKDAYS_SHORT_MON } from '@/components/outfit/dates';
import { Txt } from '@/components/ui';
import { streakMessage, type Streak } from '@/domain/habit';
import { t, tp } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/**
 * Trage-Serie mit Wochenübersicht. Auf „Heute“ der tägliche Anstoß („trag ein, was du anhast“),
 * im Tagebuch die Kopfzeile der Auswertung.
 */
export function HabitCard({
  streak,
  onPress,
  testID = 'habit-card',
  compact = false,
}: {
  streak: Streak;
  onPress?: () => void;
  testID?: string;
  /** Kompakte Zeile für „Heute“: Flamme, Titel und Wochenpunkte nebeneinander, Botschaft als eine Zeile. */
  compact?: boolean;
}) {
  const active = streak.current > 0;
  const title = active ? tp(streak.current, '1 Tag in Folge', '{count} Tage in Folge') : t('Starte deine Serie');
  if (compact) {
    return (
      <Pressable
        testID={testID}
        accessibilityRole={onPress ? 'button' : 'summary'}
        accessibilityLabel={
          onPress
            ? t('{title}. {message} Tagebuch öffnen.', { title, message: streakMessage(streak) })
            : t('{title}. {message}', { title, message: streakMessage(streak) })
        }
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.compact, pressed && { backgroundColor: colors.surfacePressed }]}>
        <View style={[styles.flameSmall, active && styles.flameActive]}>
          <Ionicons name={active ? 'flame' : 'flame-outline'} size={18} color={active ? colors.highlight : colors.textMuted} />
        </View>
        <View style={styles.compactText}>
          <View style={styles.compactHead}>
            <Txt variant="small" testID="habit-title" numberOfLines={1} style={styles.compactTitle}>
              {title}
            </Txt>
            <View style={styles.weekInline}>
              {streak.week.map((d) => (
                <View
                  key={d.date}
                  style={[styles.dotSmall, d.logged && styles.dotLogged, d.today && !d.logged && styles.dotToday, d.future && styles.dotFuture]}
                />
              ))}
            </View>
          </View>
          <Txt variant="caption" numberOfLines={1}>
            {firstSentence(streakMessage(streak))}
          </Txt>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'summary'}
      accessibilityLabel={
        onPress
          ? t('{title}. {message} Tagebuch öffnen.', { title, message: streakMessage(streak) })
          : t('{title}. {message}', { title, message: streakMessage(streak) })
      }
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.head}>
        <View style={[styles.flame, active && styles.flameActive]}>
          <Ionicons name={active ? 'flame' : 'flame-outline'} size={20} color={active ? colors.highlight : colors.textMuted} />
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Txt variant="title" testID="habit-title" numberOfLines={1} style={{ flexShrink: 1 }}>
              {title}
            </Txt>
            {streak.longest > streak.current ? <Txt variant="caption">{t('Rekord: {longest}', { longest: streak.longest })}</Txt> : null}
          </View>
          <Txt variant="small" muted>
            {streakMessage(streak)}
          </Txt>
        </View>
      </View>
      <View style={styles.week}>
        {streak.week.map((d, i) => (
          <View key={d.date} style={styles.day}>
            <View style={[styles.dot, d.logged && styles.dotLogged, d.today && !d.logged && styles.dotToday]}>
              {d.logged ? <Ionicons name="checkmark" size={13} color={colors.onAccent} /> : null}
            </View>
            <Txt variant="caption" style={[styles.dayLabel, d.today && styles.dayToday, d.future && { color: colors.textFaint }]}>
              {WEEKDAYS_SHORT_MON[i]}
            </Txt>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

/** Kompakt nur der erste Satz der Botschaft (vollständig im Screenreader-Label). */
function firstSentence(text: string): string {
  const end = text.indexOf('. ');
  return end > 0 ? text.slice(0, end + 1) : text;
}

const DOT = 22;
const DOT_SMALL = 10;

const styles = StyleSheet.create({
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  compactText: { flex: 1, gap: 1 },
  // Schmale Bildschirme: Punkte rutschen unter den Titel, statt ihn abzuschneiden.
  compactHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: spacing.xxs },
  compactTitle: { fontWeight: '600', flexShrink: 1 },
  weekInline: { flexDirection: 'row', gap: 5 },
  flameSmall: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  card: { gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  flame: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  flameActive: { backgroundColor: colors.highlightBg },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  week: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  day: { alignItems: 'center', gap: spacing.xxs },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
  },
  dotSmall: {
    width: DOT_SMALL,
    height: DOT_SMALL,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
  },
  dotFuture: { borderColor: colors.border },
  dotLogged: { backgroundColor: colors.accent, borderColor: colors.accent },
  dotToday: { borderColor: colors.text, borderWidth: 1.5 },
  dayLabel: { fontSize: 11, lineHeight: 14 },
  dayToday: { color: colors.text, fontWeight: '700' },
});

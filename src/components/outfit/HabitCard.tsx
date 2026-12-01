import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { WEEKDAYS_SHORT_MON } from '@/components/outfit/dates';
import { Txt } from '@/components/ui';
import { streakMessage, type Streak } from '@/domain/habit';
import { colors, radius, spacing } from '@/theme';

/**
 * Trage-Serie mit Wochenübersicht. Auf „Heute“ der tägliche Anstoß („trag ein, was du anhast“),
 * im Tagebuch die Kopfzeile der Auswertung.
 */
export function HabitCard({ streak, onPress, testID = 'habit-card' }: { streak: Streak; onPress?: () => void; testID?: string }) {
  const active = streak.current > 0;
  const title = active ? (streak.current === 1 ? '1 Tag in Folge' : `${streak.current} Tage in Folge`) : 'Starte deine Serie';
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'summary'}
      accessibilityLabel={`${title}. ${streakMessage(streak)}${onPress ? ' Tagebuch öffnen.' : ''}`}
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
            {streak.longest > streak.current ? <Txt variant="caption">Rekord: {streak.longest}</Txt> : null}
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

const DOT = 22;

const styles = StyleSheet.create({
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
  dotLogged: { backgroundColor: colors.accent, borderColor: colors.accent },
  dotToday: { borderColor: colors.text, borderWidth: 1.5 },
  dayLabel: { fontSize: 11, lineHeight: 14 },
  dayToday: { color: colors.text, fontWeight: '700' },
});

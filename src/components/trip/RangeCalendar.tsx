import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { MONTHS_DE, WEEKDAYS_SHORT_MON, formatLongDate, parseIsoDate } from '@/components/outfit/dates';
import { IconButton, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

export interface DateRange {
  start?: string;
  end?: string;
}

/**
 * Zeitraum wählen ohne Zusatzbibliothek: Monatsraster, erster Tipp = Anreise, zweiter = Abreise.
 * Ein Tipp vor die Anreise (oder nach fertiger Auswahl) beginnt neu. Vergangene Tage sind gesperrt.
 */
export function RangeCalendar({ value, onChange, today }: { value: DateRange; onChange: (range: DateRange) => void; today: string }) {
  const first = parseIsoDate(value.start ?? today);
  const [month, setMonth] = useState({ y: first.getFullYear(), m: first.getMonth() });
  const now = parseIsoDate(today);
  const atFirstMonth = month.y === now.getFullYear() && month.m === now.getMonth();

  const prefix = `${month.y}-${String(month.m + 1).padStart(2, '0')}`;
  const firstWeekday = (new Date(month.y, month.m, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${prefix}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);

  const shift = (delta: number) =>
    setMonth(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  const tap = (date: string) => {
    const { start, end } = value;
    if (!start || end || date < start) onChange({ start: date, end: undefined });
    else onChange({ start, end: date });
  };

  const { start, end } = value;
  return (
    <View testID="range-calendar">
      <View style={styles.monthBar}>
        <IconButton testID="range-prev" icon="chevron-back" size={18} label={t('Vorheriger Monat')} onPress={() => shift(-1)} disabled={atFirstMonth} />
        <Txt variant="label" testID="range-month">
          {MONTHS_DE[month.m]} {month.y}
        </Txt>
        <IconButton testID="range-next" icon="chevron-forward" size={18} label={t('Nächster Monat')} onPress={() => shift(1)} />
      </View>
      <View style={styles.grid}>
        {WEEKDAYS_SHORT_MON.map((d) => (
          <View key={d} style={styles.weekday}>
            <Txt variant="caption" style={styles.weekdayText}>
              {d}
            </Txt>
          </View>
        ))}
        {cells.map((date, i) => {
          if (!date) return <View key={`e${i}`} style={styles.cell} />;
          const past = date < today;
          const isStart = date === start;
          const isEnd = date === end;
          const inRange = !!start && !!end && date > start && date < end;
          const edge = isStart || isEnd;
          // Band zwischen Anreise und Abreise: an den Rändern nur zur Hälfte.
          const band = !!start && !!end && start !== end && (inRange || edge);
          const col = i % 7;
          return (
            <Pressable
              key={date}
              testID={`range-day-${date}`}
              accessibilityRole="button"
              accessibilityLabel={`${formatLongDate(parseIsoDate(date))}${isStart ? t(', Anreise') : isEnd ? t(', Abreise') : ''}`}
              accessibilityState={{ disabled: past, selected: edge || inRange }}
              disabled={past}
              onPress={() => tap(date)}
              style={styles.cell}>
              {band ? (
                <View
                  style={[
                    styles.band,
                    isStart && styles.bandStart,
                    isEnd && styles.bandEnd,
                    col === 0 && !isStart && styles.bandRowStart,
                    col === 6 && !isEnd && styles.bandRowEnd,
                  ]}
                />
              ) : null}
              <View style={[styles.day, edge && styles.dayEdge]}>
                <Txt
                  variant="small"
                  style={[past && styles.pastText, date === today && styles.todayText, edge && { color: colors.onAccent }]}>
                  {Number(date.slice(8))}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const CELL = 44;

const styles = StyleSheet.create({
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, alignItems: 'center', paddingBottom: spacing.xs },
  weekdayText: { color: colors.textFaint },
  cell: { width: `${100 / 7}%`, height: CELL + spacing.xs, alignItems: 'center', justifyContent: 'center' },
  band: { position: 'absolute', top: spacing.xxs, bottom: spacing.xxs, left: 0, right: 0, backgroundColor: colors.highlightBg },
  bandStart: { left: '50%' },
  bandEnd: { right: '50%' },
  bandRowStart: { borderTopLeftRadius: radius.pill, borderBottomLeftRadius: radius.pill },
  bandRowEnd: { borderTopRightRadius: radius.pill, borderBottomRightRadius: radius.pill },
  day: { width: CELL - 2, height: CELL - 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  dayEdge: { backgroundColor: colors.accent },
  pastText: { color: colors.textFaint },
  todayText: { fontWeight: '700', textDecorationLine: 'underline' },
});

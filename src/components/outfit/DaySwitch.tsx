import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

export type DayView = 'today' | 'tomorrow';

/** Schalter „Heute | Morgen“ im Kopf von „Heute“ (abends, zum Planen des nächsten Tages). */
export function DaySwitch({ value, onChange }: { value: DayView; onChange: (v: DayView) => void }) {
  const options: { key: DayView; label: string }[] = [
    { key: 'today', label: t('Heute') },
    { key: 'tomorrow', label: t('Morgen') },
  ];
  return (
    <View style={styles.wrap} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            testID={`day-switch-${o.key}`}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.key)}
            style={[styles.option, on && styles.on]}>
            <Txt variant="small" style={{ fontWeight: '600', color: on ? colors.onAccent : colors.text }}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', padding: spacing.xxs, borderRadius: radius.pill, backgroundColor: colors.surface },
  option: { minHeight: 40, minWidth: 64, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  on: { backgroundColor: colors.accent },
});

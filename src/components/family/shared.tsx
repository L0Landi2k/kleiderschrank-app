import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { type IconName, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, sizes, spacing } from '@/theme';

/** Heutiges Datum (Ortszeit) als YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : t('Das hat nicht geklappt. Bitte später erneut versuchen.'));

/** Runder Anfangsbuchstabe eines Kindes. */
export function Initial({ name, small }: { name: string; small?: boolean }) {
  return (
    <View style={[styles.initial, small && styles.initialSmall]}>
      <Txt variant={small ? 'button' : 'headline'} style={{ color: colors.highlight }}>
        {name.slice(0, 1).toUpperCase()}
      </Txt>
    </View>
  );
}

/** Plus/Minus für eine Stückzahl. */
export function Stepper({ value, min = 1, max, onChange, testID, label }: { value: number; min?: number; max: number; onChange: (n: number) => void; testID: string; label: string }) {
  const Btn = ({ icon, to, id, what }: { icon: IconName; to: number; id: string; what: string }) => {
    const off = to < min || to > max;
    return (
      <Pressable
        testID={`${testID}-${id}`}
        accessibilityRole="button"
        accessibilityLabel={what}
        accessibilityState={{ disabled: off }}
        disabled={off}
        hitSlop={6}
        onPress={() => onChange(to)}
        style={({ pressed }) => [styles.stepBtn, pressed && { backgroundColor: colors.surfacePressed }, off && { opacity: 0.35 }]}>
        <Ionicons name={icon} size={18} color={colors.text} />
      </Pressable>
    );
  };
  return (
    <View style={styles.stepper} accessibilityLabel={label}>
      <Btn icon="remove" to={value - 1} id="minus" what={t('Weniger')} />
      <Txt variant="button" style={styles.stepValue} testID={`${testID}-value`}>
        {value}
      </Txt>
      <Btn icon="add" to={value + 1} id="plus" what={t('Mehr')} />
    </View>
  );
}

const styles = StyleSheet.create({
  initial: { width: sizes.mark, height: sizes.mark, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.highlightBg },
  initialSmall: { width: sizes.iconCircle + spacing.sm, height: sizes.iconCircle + spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stepBtn: { width: sizes.icon, height: sizes.icon, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  stepValue: { minWidth: 28, textAlign: 'center' },
});

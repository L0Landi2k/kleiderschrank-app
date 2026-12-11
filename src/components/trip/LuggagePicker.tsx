import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Chip, ToggleRow, Txt } from '@/components/ui';
import {
  LUGGAGE_SIZES,
  luggageHint,
  luggageLabel,
  OTHER_SHARE_VALUE,
  OTHER_SHARES,
  otherShareLabel,
  type LuggageSize,
  type TripLuggage,
} from '@/domain/packing';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/** Symbol wächst mit dem Gepäck, damit man den Unterschied sofort sieht. */
const ICON: Record<LuggageSize, { name: 'bag-handle-outline' | 'briefcase-outline'; size: number }> = {
  backpack: { name: 'bag-handle-outline', size: 20 },
  carry_on: { name: 'briefcase-outline', size: 22 },
  medium: { name: 'briefcase-outline', size: 26 },
  large: { name: 'briefcase-outline', size: 30 },
};

/**
 * Gepäck wählen: Größe (Rucksack bis großer Koffer), Platz für Kosmetik & Co. und ob geflogen wird.
 * Wird beim Anlegen einer Reise und auf der Reise selbst („Gepäck ändern“) genutzt.
 */
export function LuggagePicker({
  value,
  onChange,
  testPrefix = 'luggage',
}: {
  value: TripLuggage;
  onChange: (l: TripLuggage) => void;
  testPrefix?: string;
}) {
  return (
    <View style={styles.wrap}>
      <View style={styles.grid} accessibilityRole="radiogroup">
        {LUGGAGE_SIZES.map((size) => {
          const on = value.size === size;
          const icon = ICON[size];
          return (
            <Pressable
              key={size}
              testID={`${testPrefix}-size-${size}`}
              accessibilityRole="radio"
              accessibilityLabel={`${luggageLabel(size)}, ${luggageHint(size)}`}
              accessibilityState={{ checked: on }}
              onPress={() => onChange({ ...value, size })}
              style={({ pressed }) => [styles.tile, on && styles.tileOn, pressed && !on && styles.tilePressed]}>
              <View style={styles.iconBox}>
                <Ionicons name={icon.name} size={icon.size} color={on ? colors.onAccent : colors.text} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt variant="button" numberOfLines={1} style={on ? styles.onText : undefined}>
                  {luggageLabel(size)}
                </Txt>
                <Txt variant="caption" numberOfLines={1} style={on ? styles.onMuted : undefined}>
                  {luggageHint(size)}
                </Txt>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.block}>
        <Txt variant="small">{t('Wie viel Platz brauchen Kosmetik, Technik & Co.?')}</Txt>
        <View style={styles.chips}>
          {OTHER_SHARES.map((share) => (
            <Chip
              key={share}
              testID={`${testPrefix}-other-${share}`}
              label={`${otherShareLabel(share)} · ${Math.round(OTHER_SHARE_VALUE[share] * 100)} %`}
              selected={value.other === share}
              onPress={() => onChange({ ...value, other: share })}
            />
          ))}
        </View>
      </View>

      <ToggleRow
        testID={`${testPrefix}-flight`}
        label={t('Ich fliege')}
        hint={t('Dann kommen Flüssigkeiten-Regel und Bordkarte auf die Checkliste.')}
        value={value.flight}
        onChange={(flight) => onChange({ ...value, flight })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  tileOn: { backgroundColor: colors.accent },
  tilePressed: { backgroundColor: colors.surfacePressed },
  iconBox: { width: 32, alignItems: 'center' },
  onText: { color: colors.onAccent },
  onMuted: { color: colors.onAccent, opacity: 0.75 },
  block: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt, type IconName } from '@/components/ui';
import { WARDROBE_TYPE_INFO } from '@/domain/catalog';
import { WARDROBE_TYPES, type WardrobeType } from '@/domain/types';
import { colors, spacing } from '@/theme';

/** Auswahl des Schranktyps: Damen, Herren oder Individuell. */
export function WardrobeTypeChooser({
  value,
  onChange,
  testIDPrefix = 'wardrobe-type',
}: {
  value: WardrobeType | undefined;
  onChange: (type: WardrobeType) => void;
  testIDPrefix?: string;
}) {
  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {WARDROBE_TYPES.map((type) => {
        const info = WARDROBE_TYPE_INFO[type];
        const selected = type === value;
        return (
          <Pressable
            key={type}
            testID={`${testIDPrefix}-${type}`}
            accessibilityRole="radio"
            accessibilityLabel={`${info.label}: ${info.hint}`}
            accessibilityState={{ selected }}
            onPress={() => onChange(type)}
            style={[styles.option, selected && styles.optionSelected]}>
            <Ionicons name={info.icon as IconName} size={22} color={colors.text} />
            <View style={styles.text}>
              <Txt variant="body" style={styles.label}>
                {info.label}
              </Txt>
              <Txt variant="small" muted>
                {info.hint}
              </Txt>
            </View>
            <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? colors.text : colors.textFaint} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  option: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionSelected: { borderWidth: 1, borderColor: colors.text },
  text: { flex: 1, gap: 2 },
  label: { fontWeight: '600' },
});

import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { Chip, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, sizes, spacing, type as typo } from '@/theme';

/** Feldbeschriftung in Versalien. */
export function FieldLabel({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <View style={styles.labelRow}>
      <Txt variant="label">{children}</Txt>
      {hint ? <Txt variant="caption">{hint}</Txt> : null}
    </View>
  );
}

/** Formularblock mit Beschriftung. */
export function Field({ label, hint, children, style }: { label: string; hint?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.field, style]}>
      <FieldLabel hint={hint}>{label}</FieldLabel>
      {children}
    </View>
  );
}

/** Schlichtes Textfeld mit Unterstrich, wie in Shop-Apps. */
export function TextField({
  value,
  onChangeText,
  testID,
  accessibilityLabel,
  right,
  style,
  multiline,
  ...rest
}: TextInputProps & { testID?: string; accessibilityLabel: string; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.inputWrap, multiline && styles.inputWrapMulti, style]}>
      <TextInput
        {...rest}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        value={value}
        onChangeText={onChangeText}
        multiline={multiline}
        placeholderTextColor={colors.textFaint}
        style={[styles.input, multiline && styles.inputMulti]}
      />
      {right}
    </View>
  );
}

/** Suchfeld mit Lupe und Löschen-Knopf. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  testID,
  autoFocus,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  testID?: string;
  autoFocus?: boolean;
}) {
  return (
    <View style={styles.search}>
      <Ionicons name="search-outline" size={18} color={colors.text} />
      <TextInput
        testID={testID}
        autoFocus={autoFocus}
        accessibilityLabel={t('Kleiderschrank durchsuchen')}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        style={styles.searchInput}
      />
      {value ? (
        <Pressable
          testID={testID ? `${testID}-clear` : undefined}
          accessibilityRole="button"
          accessibilityLabel={t('Suche löschen')}
          hitSlop={10}
          onPress={() => onChangeText('')}>
          <Ionicons name="close-circle" size={18} color={colors.textFaint} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Einfach- oder Mehrfachauswahl als Chips. */
export function ChipGroup<T extends string>({
  options,
  selected,
  onToggle,
  testIDPrefix,
}: {
  options: readonly { value: T; label: string }[];
  selected: readonly T[];
  onToggle: (value: T) => void;
  testIDPrefix: string;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Chip
          key={o.value}
          testID={`${testIDPrefix}-${o.value}`}
          label={o.label}
          selected={selected.includes(o.value)}
          onPress={() => onToggle(o.value)}
        />
      ))}
    </View>
  );
}

/** Segmentierte Auswahl (z. B. Formalität, Vorher/Nachher). */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  testIDPrefix,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testIDPrefix: string;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            testID={`${testIDPrefix}-${o.value}`}
            accessibilityRole="button"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && styles.segmentActive]}>
            <Txt variant="small" numberOfLines={1} style={{ color: active ? colors.onAccent : colors.text, fontWeight: '600' }}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  field: { gap: spacing.sm },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderStrong,
  },
  inputWrapMulti: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md },
  input: { ...typo.body, flex: 1, minHeight: 44, paddingVertical: spacing.sm, outlineStyle: 'none' } as never,
  inputMulti: { minHeight: 88, textAlignVertical: 'top' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: sizes.icon,
    paddingHorizontal: spacing.md + 2,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  searchInput: { ...typo.body, flex: 1, minHeight: sizes.icon, paddingVertical: 0, outlineStyle: 'none' } as never,
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  segmented: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs, borderRadius: radius.pill },
  segmentActive: { backgroundColor: colors.accent },
});

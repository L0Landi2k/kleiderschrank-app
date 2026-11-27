import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, ColorDot, Txt } from '@/components/ui';
import { COLOR_INFO, OCCASION_INFO } from '@/domain/catalog';
import { OCCASIONS, type ColorName } from '@/domain/types';
import { colors, radius, spacing } from '@/theme';

import { SORT_OPTIONS, type WardrobeFilter } from './useWardrobeFilter';

/** Leiste „Filter | Sortieren“ mit aufklappbarem Bereich. */
export function FilterBar({
  filter,
  activeCount,
  open,
  onToggle,
  resultCount,
  total,
}: {
  filter: WardrobeFilter;
  activeCount: number;
  open: boolean;
  onToggle: () => void;
  resultCount: number;
  total: number;
}) {
  const sortLabel = SORT_OPTIONS.find((s) => s.value === filter.sort)?.label ?? '';
  return (
    <View style={styles.bar}>
      <Txt variant="caption" testID="result-count">
        {resultCount === total ? (total === 1 ? '1 Teil' : `${total} Teile`) : `${resultCount} von ${total}`}
      </Txt>
      <Pressable
        testID="filter-toggle"
        accessibilityRole="button"
        accessibilityLabel={open ? 'Filter schließen' : 'Filter und Sortierung öffnen'}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        hitSlop={8}
        style={styles.toggle}>
        <Txt variant="label">{activeCount ? `Filter (${activeCount})` : 'Filter'}</Txt>
        <Txt variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
          · {sortLabel}
        </Txt>
        <Ionicons name={open ? 'chevron-up' : 'options-outline'} size={16} color={colors.text} />
      </Pressable>
    </View>
  );
}

export function FilterPanel({
  filter,
  update,
  colorsPresent,
  activeCount,
  reset,
}: {
  filter: WardrobeFilter;
  update: (patch: Partial<WardrobeFilter>) => void;
  colorsPresent: ColorName[];
  activeCount: number;
  reset: () => void;
}) {
  return (
    <View style={styles.panel} testID="filter-panel">
      <Group label="Sortieren">
        {SORT_OPTIONS.map((s) => (
          <Chip key={s.value} testID={`sort-${s.value}`} label={s.label} selected={filter.sort === s.value} onPress={() => update({ sort: s.value })} />
        ))}
      </Group>

      {colorsPresent.length ? (
        <Group label="Farbe">
          {colorsPresent.map((name) => {
            const selected = filter.color === name;
            return (
              <Pressable
                key={name}
                testID={`filter-color-${name}`}
                accessibilityRole="button"
                accessibilityLabel={`Farbe ${COLOR_INFO[name].label}`}
                accessibilityState={{ selected }}
                onPress={() => update({ color: selected ? null : name })}
                style={[styles.colorChip, selected && styles.colorChipActive]}>
                <ColorDot hex={COLOR_INFO[name].hex} size={14} />
                <Txt variant="small">{COLOR_INFO[name].label}</Txt>
              </Pressable>
            );
          })}
        </Group>
      ) : null}

      <Group label="Anlass">
        {OCCASIONS.map((o) => (
          <Chip
            key={o}
            testID={`filter-occasion-${o}`}
            label={OCCASION_INFO[o].label}
            selected={filter.occasion === o}
            onPress={() => update({ occasion: filter.occasion === o ? null : o })}
          />
        ))}
      </Group>

      <View style={styles.footer}>
        <Chip
          testID="filter-favorites"
          icon={filter.favorites ? 'heart' : 'heart-outline'}
          label="Nur Favoriten"
          selected={filter.favorites}
          onPress={() => update({ favorites: !filter.favorites })}
        />
        {activeCount ? (
          <Pressable testID="filter-reset" accessibilityRole="button" accessibilityLabel="Filter zurücksetzen" hitSlop={10} onPress={reset}>
            <Txt variant="label" style={styles.reset}>
              Zurücksetzen
            </Txt>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <Txt variant="label" muted>
        {label}
      </Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, flexShrink: 1 },
  panel: {
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  row: { gap: spacing.sm, paddingRight: spacing.lg },
  colorChip: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
  },
  colorChipActive: { borderColor: colors.text, backgroundColor: colors.surface },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reset: { textDecorationLine: 'underline' },
});

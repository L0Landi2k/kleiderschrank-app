import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, ColorDot, TextLink, Txt } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import type { ColorName } from '@/domain/types';
import { useOccasions } from '@/store/wardrobe';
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
        hitSlop={4}
        style={({ pressed }) => [styles.toggle, (open || activeCount > 0) && styles.toggleActive, pressed && { opacity: 0.75 }]}>
        <Ionicons name={open ? 'close' : 'options-outline'} size={16} color={open || activeCount ? colors.onAccent : colors.text} />
        <Txt variant="small" style={[styles.toggleText, (open || activeCount > 0) && { color: colors.onAccent }]}>
          {activeCount ? `Filter · ${activeCount}` : 'Filter'}
        </Txt>
        <Txt variant="caption" numberOfLines={1} style={[{ flexShrink: 1 }, (open || activeCount > 0) && { color: colors.textFaint }]}>
          {sortLabel}
        </Txt>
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
  const occasions = useOccasions();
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
              <Chip
                key={name}
                testID={`filter-color-${name}`}
                label={COLOR_INFO[name].label}
                selected={selected}
                leading={<ColorDot hex={COLOR_INFO[name].hex} size={14} />}
                onPress={() => update({ color: selected ? null : name })}
              />
            );
          })}
        </Group>
      ) : null}

      <Group label="Anlass">
        {occasions.map((o) => (
          <Chip
            key={o.id}
            testID={`filter-occasion-${o.id}`}
            label={o.label}
            selected={filter.occasion === o.id}
            onPress={() => update({ occasion: filter.occasion === o.id ? null : o.id })}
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
          <TextLink testID="filter-reset" accessibilityLabel="Filter zurücksetzen" label="Zurücksetzen" onPress={reset} />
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
    minHeight: 52,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    flexShrink: 1,
  },
  toggleActive: { backgroundColor: colors.accent },
  toggleText: { fontWeight: '600' },
  panel: {
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  row: { gap: spacing.sm, paddingRight: spacing.lg },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});

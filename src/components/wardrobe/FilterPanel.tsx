import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, ColorDot, TextLink, Txt } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import type { ColorName } from '@/domain/types';
import { t } from '@/i18n';
import { useOccasions } from '@/store/wardrobe';
import { colors, radius, sizes, spacing } from '@/theme';

import { SORT_OPTIONS, type WardrobeFilter } from './useWardrobeFilter';

/** Runder Filter-Knopf neben der Suche; die Zahl zeigt aktive Filter. Öffnet Filter und Sortierung. */
export function FilterButton({ activeCount, open, onToggle }: { activeCount: number; open: boolean; onToggle: () => void }) {
  const dark = open || activeCount > 0;
  return (
    <Pressable
      testID="filter-toggle"
      accessibilityRole="button"
      accessibilityLabel={open ? t('Filter schließen') : activeCount ? t('Filter und Sortierung öffnen, {activeCount} aktiv', { activeCount }) : t('Filter und Sortierung öffnen')}
      accessibilityState={{ expanded: open }}
      onPress={onToggle}
      style={({ pressed }) => [styles.toggle, dark && styles.toggleActive, pressed && { opacity: 0.75 }]}>
      <Ionicons name={open ? 'close' : 'options-outline'} size={20} color={dark ? colors.onAccent : colors.text} />
      {activeCount && !open ? (
        <View style={styles.count} pointerEvents="none">
          <Txt variant="caption" style={styles.countText}>
            {activeCount}
          </Txt>
        </View>
      ) : null}
    </Pressable>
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
      <Group label={t('Sortieren')}>
        {SORT_OPTIONS.map((s) => (
          <Chip key={s.value} testID={`sort-${s.value}`} label={s.label} selected={filter.sort === s.value} onPress={() => update({ sort: s.value })} />
        ))}
      </Group>

      {colorsPresent.length ? (
        <Group label={t('Farbe')}>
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

      <Group label={t('Anlass')}>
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
          label={t('Nur Favoriten')}
          selected={filter.favorites}
          onPress={() => update({ favorites: !filter.favorites })}
        />
        {activeCount ? (
          <TextLink testID="filter-reset" accessibilityLabel={t('Filter zurücksetzen')} label={t('Zurücksetzen')} onPress={reset} />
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
  toggle: {
    width: sizes.icon,
    height: sizes.icon,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  toggleActive: { backgroundColor: colors.accent },
  count: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.highlight,
    borderWidth: 1.5,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { color: colors.onAccent, fontSize: 10, lineHeight: 12, fontWeight: '700' },
  panel: {
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  row: { gap: spacing.sm, paddingRight: spacing.lg },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});

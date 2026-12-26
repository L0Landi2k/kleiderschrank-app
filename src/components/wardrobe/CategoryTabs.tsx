import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { categoryLabel } from '@/domain/catalog';
import { visibleCategories } from '@/domain/gender';
import { CATEGORIES, type Category } from '@/domain/types';
import { t as tr } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing, tones } from '@/theme';

/** Shop-Reiter: „Alle“ + Kategorien, mit Anzahl. */
export function CategoryTabs({
  value,
  counts,
  onChange,
}: {
  value: Category | 'all';
  counts: Record<Category | 'all', number>;
  onChange: (value: Category | 'all') => void;
}) {
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const tabs: { key: Category | 'all'; label: string }[] = [
    { key: 'all', label: tr('Alle') },
    ...visibleCategories(CATEGORIES, wardrobeType, counts).map((c) => ({ key: c, label: categoryLabel(c, wardrobeType) })),
  ];
  return (
    <View style={styles.bar}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.content}>
        {tabs.map((t) => {
          const active = t.key === value;
          return (
            <Pressable
              key={t.key}
              testID={`category-tab-${t.key}`}
              accessibilityRole="tab"
              accessibilityLabel={tr('{label}, {count} Teile', { label: t.label, count: counts[t.key] })}
              accessibilityState={{ selected: active }}
              onPress={() => onChange(t.key)}
              style={[styles.tab, active && styles.tabActive]}>
              <Txt variant="button" style={active && styles.textActive} numberOfLines={1}>
                {t.label}
              </Txt>
              <Txt variant="caption" style={[styles.count, active && styles.textActive]}>
                {counts[t.key]}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingTop: spacing.xs },
  content: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  tab: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  tabActive: { backgroundColor: tones.closet.bg },
  textActive: { color: tones.closet.ink },
  count: { color: colors.textMuted },
});

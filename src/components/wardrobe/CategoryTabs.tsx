import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { categoryLabel } from '@/domain/catalog';
import { visibleCategories } from '@/domain/gender';
import { CATEGORIES, type Category } from '@/domain/types';
import { t as tr } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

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
              <Txt variant="label" style={{ color: active ? colors.text : colors.textMuted }} numberOfLines={1}>
                {t.label}
              </Txt>
              <Txt variant="caption" style={[styles.count, active && { color: colors.text }]}>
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
  bar: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  content: { paddingHorizontal: spacing.lg, gap: spacing.xl },
  tab: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: colors.text },
  count: { fontSize: 11, lineHeight: 14, color: colors.textFaint },
});

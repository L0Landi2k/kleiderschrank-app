import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { capitalize } from '@/components/text';
import { t } from '@/i18n';
import { colors, GUTTER, radius, shadow, spacing, tones } from '@/theme';

export type WardrobeView = 'items' | 'outfits' | 'check';

/** Umschalter im Schrank: Teile | Outfits | Check. Die Zahl zeigt Teile, die auf eine Entscheidung warten. */
export function ViewSwitch({ value, onChange, checkCount }: { value: WardrobeView; onChange: (view: WardrobeView) => void; checkCount: number }) {
  const options: { value: WardrobeView; label: string }[] = [
    { value: 'items', label: capitalize(t('Teile')) },
    { value: 'outfits', label: t('Outfits') },
    { value: 'check', label: t('Check') },
  ];
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        const badge = o.value === 'check' && !active && checkCount > 0;
        return (
          <Pressable
            key={o.value}
            testID={`wardrobe-view-${o.value}`}
            accessibilityRole="tab"
            accessibilityLabel={badge ? t('{label}, {count} Teile', { label: o.label, count: checkCount }) : o.label}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.option, active && styles.optionActive]}>
            <Txt variant="button" numberOfLines={1} style={!active && styles.inactive}>
              {o.label}
            </Txt>
            {badge ? (
              <View style={styles.badge}>
                <Txt variant="caption" style={styles.badgeText}>
                  {checkCount > 99 ? '99+' : checkCount}
                </Txt>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', marginHorizontal: GUTTER, marginBottom: spacing.sm, padding: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.surface },
  option: { flex: 1, minHeight: 44, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  optionActive: { backgroundColor: colors.bg, ...shadow.sm },
  inactive: { color: colors.textMuted },
  badge: { minWidth: 20, height: 20, paddingHorizontal: spacing.xs, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: tones.closet.ink },
  badgeText: { color: colors.onAccent, fontWeight: '700' },
});

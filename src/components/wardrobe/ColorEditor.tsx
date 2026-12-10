import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ColorDot, Txt } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import { COLOR_NAMES, type ColorName, type GarmentColor } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

const MAX_COLORS = 3;

/**
 * Bis zu drei Farben. Antippen eines Swatches öffnet die Palette aller
 * Farbfamilien; der erste Eintrag ist die Hauptfarbe.
 */
export function ColorEditor({ value, onChange }: { value: GarmentColor[]; onChange: (next: GarmentColor[]) => void }) {
  // Index des bearbeiteten Swatches; value.length = neue Farbe hinzufügen.
  const [editing, setEditing] = useState<number | null>(null);

  const pick = (name: ColorName) => {
    if (editing == null) return;
    const color: GarmentColor = { name, hex: COLOR_INFO[name].hex, share: value[editing]?.share ?? 0.2 };
    const next = [...value];
    next[editing] = color;
    onChange(next);
    setEditing(null);
  };

  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
    setEditing(null);
  };

  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.row}>
        {value.map((c, i) => (
          <Pressable
            key={`${c.name}-${i}`}
            testID={`color-swatch-${i}`}
            accessibilityRole="button"
            accessibilityLabel={
              i === 0
                ? t('Hauptfarbe: {color}, ändern', { color: COLOR_INFO[c.name]?.label ?? c.name })
                : t('Farbe {n}: {color}, ändern', { n: i + 1, color: COLOR_INFO[c.name]?.label ?? c.name })
            }
            onPress={() => setEditing(editing === i ? null : i)}
            style={[styles.swatch, editing === i && styles.swatchActive]}>
            <ColorDot hex={c.hex} size={30} />
            <Txt variant="caption" numberOfLines={1} style={{ color: colors.text }}>
              {COLOR_INFO[c.name]?.label ?? c.name}
            </Txt>
            {i === 0 ? <Txt variant="caption">{t('Haupt')}</Txt> : null}
          </Pressable>
        ))}
        {value.length < MAX_COLORS ? (
          <Pressable
            testID="color-add"
            accessibilityRole="button"
            accessibilityLabel={t('Farbe hinzufügen')}
            onPress={() => setEditing(editing === value.length ? null : value.length)}
            style={[styles.swatch, editing === value.length && styles.swatchActive]}>
            <View style={styles.addDot}>
              <Ionicons name="add" size={18} color={colors.textMuted} />
            </View>
            <Txt variant="caption">{t('Hinzufügen')}</Txt>
          </Pressable>
        ) : null}
      </View>

      {editing != null ? (
        <View style={styles.palette}>
          <View style={styles.paletteHead}>
            <Txt variant="caption">
              {editing === value.length
                ? t('Farbe wählen')
                : t('{color} ersetzen durch', { color: COLOR_INFO[value[editing].name]?.label ?? '' })}
            </Txt>
            {editing < value.length && value.length > 1 ? (
              <Pressable
                testID="color-remove"
                accessibilityRole="button"
                accessibilityLabel={t('Farbe entfernen')}
                hitSlop={8}
                onPress={() => remove(editing)}>
                <Txt variant="label" style={{ color: colors.dislike }}>
                  {t('Entfernen')}
                </Txt>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.paletteGrid}>
            {COLOR_NAMES.map((name) => (
              <Pressable
                key={name}
                testID={`color-option-${name}`}
                accessibilityRole="button"
                accessibilityLabel={COLOR_INFO[name].label}
                onPress={() => pick(name)}
                style={styles.option}>
                <ColorDot hex={COLOR_INFO[name].hex} size={26} selected={value[editing]?.name === name} />
                <Txt variant="caption" numberOfLines={1} style={styles.optionLabel}>
                  {COLOR_INFO[name].label}
                </Txt>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: {
    width: 76,
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  swatchActive: { borderColor: colors.text },
  addDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.textFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  palette: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.sm },
  paletteHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 },
  paletteGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  option: { width: '20%', minWidth: 56, alignItems: 'center', gap: 4, paddingVertical: 4 },
  optionLabel: { fontSize: 10 },
});

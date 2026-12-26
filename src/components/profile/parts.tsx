import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Txt, type IconName } from '@/components/ui';
import { colors, iconSize, opacity, radius, sizes, spacing } from '@/theme';

/** Abschnitt: Überschrift über einer weißen Karte. */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <Txt variant="label" style={styles.title}>
          {title}
        </Txt>
      ) : null}
      <Card>{children}</Card>
    </View>
  );
}

/** Liste aus `SettingRow` auf einer weißen Karte, auf Unterseiten mit Überschrift. */
export function SettingList({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.listWrap}>
      {title ? (
        <Txt variant="label" style={styles.title}>
          {title}
        </Txt>
      ) : null}
      <View style={styles.list}>{children}</View>
    </View>
  );
}

/** Zeile im Profil: Symbol auf heller Fläche, Name, kurzer Stand, Pfeil. */
export function SettingRow({ icon, label, value, testID, first, onPress }: { icon: IconName; label: string; value?: string; testID: string; /** Oberste Zeile: ohne Trennlinie. */ first?: boolean; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: opacity.pressed }]}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={iconSize.sm} color={colors.text} />
      </View>
      <View style={[styles.rowBody, !first && styles.divider]}>
        <Txt variant="body" numberOfLines={1} style={value ? styles.label : styles.labelAlone}>
          {label}
        </Txt>
        {value ? (
          <Txt variant="caption" numberOfLines={1} style={styles.value}>
            {value}
          </Txt>
        ) : null}
        <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textFaint} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  title: { paddingHorizontal: spacing.xs, color: colors.textMuted },
  listWrap: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  list: { borderRadius: radius.xl, backgroundColor: colors.bg, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowBody: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  icon: { width: sizes.toneIcon, height: sizes.toneIcon, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  label: { flexShrink: 0, maxWidth: '75%' },
  labelAlone: { flex: 1 },
  value: { flex: 1, textAlign: 'right' },
});

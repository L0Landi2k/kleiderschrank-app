import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import { colors, spacing } from '@/theme';

/**
 * Aufklappbare Zeile im Profil: Symbol, Titel, kurzer Stand rechts. Erklärtexte und Knöpfe liegen
 * zugeklappt darunter, damit das Profil kurz bleibt.
 */
export function ExpandRow({
  icon,
  label,
  value,
  testID,
  defaultOpen = false,
  divider,
  children,
}: {
  icon: IconName;
  label: string;
  value?: string;
  testID: string;
  defaultOpen?: boolean;
  /** Trennlinie über der Zeile (ab der zweiten Zeile einer Karte). */
  divider?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={divider && styles.divider} testID={testID}>
      <Pressable
        testID={`${testID}-toggle`}
        accessibilityRole="button"
        accessibilityLabel={`${label}${value ? `, ${value}` : ''}. ${open ? t('Zuklappen') : t('Aufklappen')}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
        <Ionicons name={icon} size={20} color={colors.text} />
        <Txt variant="body" style={styles.label} numberOfLines={1}>
          {label}
        </Txt>
        {value ? (
          <Txt variant="caption" numberOfLines={1} style={styles.value}>
            {value}
          </Txt>
        ) : (
          <View style={styles.value} />
        )}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textFaint} />
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { flexShrink: 1 },
  value: { flex: 1, textAlign: 'right' },
  body: { gap: spacing.sm, paddingBottom: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});

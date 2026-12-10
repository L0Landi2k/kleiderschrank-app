import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button, TextLink, Txt, type IconName } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { colors, radius, spacing } from '@/theme';

import { PieceStrip } from './PieceStrip';

const TONES = {
  /** Geplant: warmes Camel als Hinweis. */
  highlight: { bg: colors.highlightBg, fg: colors.highlight },
  /** Eingetragen (Tagebuch): weiche neutrale Fläche. */
  neutral: { bg: colors.surface, fg: colors.textMuted },
} as const;

/**
 * Outfit-Karte für einen Tag: Etikett, Anlass als Titel, Teile als Miniaturen, darunter optional
 * Hauptaktion („Heute getragen“) und eine leise Nebenaktion („Doch etwas anderes“ / „Plan entfernen“).
 * Im Tagebuch mit neutralem Ton auch für eingetragene Outfits.
 */
export function PlannedCard({
  title,
  subtitle,
  garments,
  onPressGarment,
  primary,
  secondary,
  testID,
  style,
  icon = 'calendar',
  tone = 'highlight',
  headerAction,
  emptyText,
  note,
  children,
}: {
  title: string;
  subtitle?: string;
  garments: Garment[];
  onPressGarment?: (g: Garment) => void;
  primary?: { label: string; onPress: () => void; testID: string };
  secondary?: { label: string; onPress: () => void; testID: string };
  testID: string;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
  tone?: keyof typeof TONES;
  /** Leise Aktion rechts im Kopf (z. B. Löschen). */
  headerAction?: ReactNode;
  /** Hinweis, wenn keine Teile (mehr) da sind. */
  emptyText?: string;
  /** Kleine Zeile unter dem Titel (z. B. Wetter des Tages). */
  note?: ReactNode;
  /** Eigene Inhalte unter den Teilen (z. B. Aktionen einer Reise). */
  children?: ReactNode;
}) {
  const t = TONES[tone];
  return (
    <View testID={testID} style={[styles.card, { backgroundColor: t.bg }, style]}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <View style={styles.label}>
            <Ionicons name={icon} size={13} color={t.fg} />
            <Txt variant="label" style={{ color: t.fg, flexShrink: 1 }} numberOfLines={1}>
              {title}
            </Txt>
          </View>
          {subtitle ? (
            <Txt variant="title" numberOfLines={1}>
              {subtitle}
            </Txt>
          ) : null}
          {note}
        </View>
        {headerAction}
      </View>
      {garments.length ? (
        <PieceStrip garments={garments} onPressGarment={onPressGarment} background={colors.bg} />
      ) : emptyText ? (
        <Txt variant="caption">{emptyText}</Txt>
      ) : null}
      {primary || secondary ? (
        <View style={styles.actions}>
          {primary ? (
            <Button testID={primary.testID} label={primary.label} icon="checkmark" small onPress={primary.onPress} style={styles.primary} />
          ) : null}
          {secondary ? <TextLink testID={secondary.testID} label={secondary.label} onPress={secondary.onPress} color={colors.textMuted} /> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  headText: { flex: 1, gap: spacing.xs },
  label: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 18 },
  // TextLink bringt eigene Höhe mit – unten etwas einziehen, damit die Karte nicht nach unten kippt.
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.lg, rowGap: spacing.sm, marginBottom: -spacing.xs },
  primary: { flexGrow: 1, minWidth: 160 },
});

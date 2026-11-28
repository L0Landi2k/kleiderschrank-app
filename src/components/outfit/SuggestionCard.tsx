import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Button, Chip, IconButton, Txt } from '@/components/ui';
import type { Category, DislikeReason, Garment, OutfitSuggestion } from '@/domain/types';
import { colors, radius, spacing } from '@/theme';

import { OutfitCollage } from './OutfitCollage';
import { TryOnPanel } from './TryOnPanel';

/** Einzahl-Bezeichnungen für die Teileliste einer Karte. */
const PIECE_LABEL: Record<Category, string> = {
  tops: 'Oberteil',
  bottoms: 'Unterteil',
  dresses: 'Kleid',
  outerwear: 'Jacke',
  shoes: 'Schuhe',
  accessories: 'Accessoire',
};

export const DISLIKE_REASONS: { reason: DislikeReason; label: string }[] = [
  { reason: 'colors', label: 'Farben passen nicht' },
  { reason: 'style', label: 'Nicht mein Stil' },
  { reason: 'occasion', label: 'Passt nicht zum Anlass' },
  { reason: 'other', label: 'Anderer Grund' },
];

/** Karte eines Outfit-Vorschlags mit Collage, Begründungen und Aktionen. */
export function SuggestionCard({
  suggestion,
  garments,
  index,
  liked,
  worn,
  saved,
  dislikeOpen,
  onPressGarment,
  onLike,
  onToggleDislike,
  onDislike,
  onWorn,
  onSave,
  onStudio,
}: {
  suggestion: OutfitSuggestion;
  /** Aufgelöste Teile in Anzeigereihenfolge. */
  garments: Garment[];
  index: number;
  liked: boolean;
  worn: boolean;
  saved: boolean;
  dislikeOpen: boolean;
  onPressGarment: (g: Garment) => void;
  onLike: () => void;
  onToggleDislike: () => void;
  onDislike: (reason: DislikeReason) => void;
  onWorn: () => void;
  onSave: () => void;
  onStudio: () => void;
}) {
  // Auf breiten Fenstern (Tablet/Web) flacher, damit die Collage nicht den Bildschirm füllt.
  const { width } = useWindowDimensions();
  return (
    <View testID={`suggestion-card-${index}`} style={styles.card}>
      {/* Links die Einzelteile, rechts das Outfit angezogen (virtuelle Anprobe). */}
      <View style={[styles.split, { aspectRatio: width > 600 ? 1.5 : 1.2 }]}>
        <OutfitCollage garments={garments} onPressGarment={onPressGarment} aspect={null} style={styles.half} />
        <TryOnPanel garments={garments} testID={`tryon-${index}`} style={styles.half} autoStart={index < AUTO_TRYON_CARDS} />
      </View>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
            {suggestion.title}
          </Txt>
          <Txt variant="caption">{suggestion.score} % Match</Txt>
        </View>

        {suggestion.reasons.length ? (
          <View style={styles.reasons}>
            {suggestion.reasons.map((r) => (
              <View key={r} style={styles.reasonRow}>
                <View style={styles.bullet} />
                <Txt variant="small" muted style={{ flex: 1 }}>
                  {r}
                </Txt>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.pieces}>
          {garments.map((g) => (
            <Pressable
              key={g.id}
              testID={`piece-${index}-${g.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${g.name} öffnen`}
              onPress={() => onPressGarment(g)}
              style={({ pressed }) => [styles.piece, pressed && { opacity: 0.6 }]}>
              <Txt variant="label" muted style={styles.pieceCat} numberOfLines={1}>
                {PIECE_LABEL[g.category]}
              </Txt>
              <Txt variant="small" style={{ flex: 1 }} numberOfLines={1}>
                {g.name}
              </Txt>
              <Ionicons name="chevron-forward" size={14} color={colors.textFaint} />
            </Pressable>
          ))}
        </View>

        <View style={styles.actions}>
          <IconButton
            testID={`like-${index}`}
            icon={liked ? 'thumbs-up' : 'thumbs-up-outline'}
            label={liked ? 'Gefällt mir (gespeichert)' : 'Gefällt mir'}
            color={liked ? colors.like : colors.text}
            filled
            onPress={onLike}
          />
          <IconButton
            testID={`dislike-${index}`}
            icon={dislikeOpen ? 'thumbs-down' : 'thumbs-down-outline'}
            label="Gefällt mir nicht"
            filled
            onPress={onToggleDislike}
          />
          <IconButton
            testID={`save-${index}`}
            icon={saved ? 'bookmark' : 'bookmark-outline'}
            label={saved ? 'Gespeichertes Outfit entfernen' : 'Outfit speichern'}
            filled
            onPress={onSave}
          />
          <View style={{ flex: 1 }} />
          <Button testID={`studio-${index}`} label="Im Studio" icon="body-outline" variant="ghost" small onPress={onStudio} />
        </View>

        {dislikeOpen ? (
          <View style={styles.dislikeBox} testID={`dislike-reasons-${index}`}>
            <Txt variant="label">Was passt nicht?</Txt>
            <View style={styles.reasonChips}>
              {DISLIKE_REASONS.map((r) => (
                <Chip
                  key={r.reason}
                  testID={`dislike-${index}-${r.reason}`}
                  label={r.label}
                  onPress={() => onDislike(r.reason)}
                />
              ))}
            </View>
          </View>
        ) : null}

        <Button
          testID={`worn-${index}`}
          label={worn ? 'Heute getragen ✓' : 'Heute getragen'}
          icon={worn ? undefined : 'checkmark'}
          variant={worn ? 'secondary' : 'primary'}
          disabled={worn}
          onPress={onWorn}
          style={worn ? { opacity: 1 } : undefined}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xxl,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.bg,
  },
  split: { flexDirection: 'row', gap: 2 },
  half: { flex: 1, width: 'auto', height: '100%' },
  body: { paddingTop: spacing.md, gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  reasons: { gap: 2 },
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bullet: { width: 4, height: 4, backgroundColor: colors.text },
  pieces: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  piece: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pieceCat: { width: 92 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dislikeBox: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.sm },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

/** Die obersten Vorschläge werden sofort angezogen, der Rest auf Tippen (jede Anprobe kostet). */
const AUTO_TRYON_CARDS = 2;

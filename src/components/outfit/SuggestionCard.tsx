import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Badge, Button, Chip, IconButton, Txt } from '@/components/ui';
import type { Category, DislikeReason, Garment, OutfitSuggestion } from '@/domain/types';
import { dailyLookIncluded } from '@/store/account';
import { colors, radius, spacing } from '@/theme';

import { OutfitCollage } from './OutfitCollage';
import { TRY_ON_SETUP_HINT, TryOnPanel, useTryOnShown } from './TryOnPanel';

/** Einzahl-Bezeichnungen für die Teileliste einer Karte. */
const PIECE_LABEL: Record<Category, string> = {
  tops: 'Oberteil',
  bottoms: 'Unterteil',
  dresses: 'Kleid',
  outerwear: 'Jacke',
  shoes: 'Schuhe',
  bags: 'Tasche',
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
  planned,
  dislikeOpen,
  tryOnHint,
  onPressGarment,
  onLike,
  onToggleDislike,
  onDislike,
  onWorn,
  onSave,
  onPlan,
  onStudio,
}: {
  suggestion: OutfitSuggestion;
  /** Aufgelöste Teile in Anzeigereihenfolge. */
  garments: Garment[];
  index: number;
  liked: boolean;
  worn: boolean;
  saved: boolean;
  /** Dieses Outfit ist für morgen geplant. */
  planned: boolean;
  dislikeOpen: boolean;
  /** Ohne eingerichtete Anprobe: Hinweis klein unter der Collage (nur bei einer Karte). */
  tryOnHint?: boolean;
  onPressGarment: (g: Garment) => void;
  onLike: () => void;
  onToggleDislike: () => void;
  onDislike: (reason: DislikeReason) => void;
  onWorn: () => void;
  onSave: () => void;
  /** Für morgen planen bzw. den Plan wieder entfernen. */
  onPlan: () => void;
  onStudio: () => void;
}) {
  // Auf breiten Fenstern (Tablet/Web) flacher, damit die Collage nicht den Bildschirm füllt.
  const { width } = useWindowDimensions();
  // Ohne Anprobe (kein Schlüssel, kein fertiges Bild) bekommt die Collage die volle Breite.
  const tryOn = useTryOnShown(garments);
  return (
    <View testID={`suggestion-card-${index}`} style={styles.card}>
      {/* Links die Einzelteile, rechts das Outfit angezogen (virtuelle Anprobe). */}
      <View style={[styles.split, { aspectRatio: width > 600 ? 1.5 : tryOn ? 1.2 : 1.35 }]}>
        <OutfitCollage garments={garments} onPressGarment={onPressGarment} aspect={null} style={styles.half} testID={`collage-${index}`} />
        {tryOn ? (
          <TryOnPanel garments={garments} testID={`tryon-${index}`} style={styles.half} autoStart={index === 0 && dailyLookIncluded()} />
        ) : null}
      </View>
      {!tryOn && tryOnHint ? (
        <View style={styles.hint} testID="tryon-hint">
          <Ionicons name="body-outline" size={13} color={colors.textFaint} />
          <Txt variant="caption" style={{ flex: 1, color: colors.textFaint }}>
            {TRY_ON_SETUP_HINT}
          </Txt>
        </View>
      ) : null}

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Txt variant="headline" style={{ flex: 1 }} numberOfLines={1}>
            {suggestion.title}
          </Txt>
          <Badge tone="highlight" icon="sparkles" label={`${suggestion.score} % Match`} />
        </View>

        {suggestion.reasons.length ? (
          <View style={styles.reasons}>
            {suggestion.reasons.map((r) => (
              <View key={r} style={styles.reasonRow}>
                <Ionicons name="checkmark" size={14} color={colors.highlight} />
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
              <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
            </Pressable>
          ))}
        </View>

        <View style={styles.actions}>
          <IconButton
            testID={`like-${index}`}
            icon={liked ? 'thumbs-up' : 'thumbs-up-outline'}
            label={liked ? 'Gefällt mir (gespeichert)' : 'Gefällt mir'}
            active={liked}
            filled
            onPress={onLike}
          />
          <IconButton
            testID={`dislike-${index}`}
            icon={dislikeOpen ? 'thumbs-down' : 'thumbs-down-outline'}
            label="Gefällt mir nicht"
            active={dislikeOpen}
            filled
            onPress={onToggleDislike}
          />
          <IconButton
            testID={`save-${index}`}
            icon={saved ? 'bookmark' : 'bookmark-outline'}
            label={saved ? 'Gespeichertes Outfit entfernen' : 'Outfit speichern'}
            active={saved}
            filled
            onPress={onSave}
          />
          <IconButton
            testID={`plan-${index}`}
            icon={planned ? 'calendar' : 'calendar-outline'}
            label={planned ? 'Plan für morgen entfernen' : 'Für morgen planen'}
            active={planned}
            filled
            onPress={onPlan}
          />
          <View style={{ flex: 1 }} />
          <Button testID={`studio-${index}`} label="Im Studio" icon="body-outline" variant="outline" small onPress={onStudio} />
        </View>

        {planned ? (
          <View style={styles.plannedNote} testID={`planned-note-${index}`}>
            <Ionicons name="calendar-outline" size={14} color={colors.highlight} />
            <Txt variant="small" style={{ flex: 1, color: colors.highlight }}>
              Für morgen geplant. Es wartet morgen oben auf „Heute“.
            </Txt>
          </View>
        ) : null}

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
          label={worn ? 'Als getragen eingetragen' : 'Heute getragen'}
          icon={worn ? 'checkmark-circle' : 'checkmark'}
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
    marginBottom: spacing.xxl + spacing.sm,
    backgroundColor: colors.bg,
  },
  split: { flexDirection: 'row', gap: 3, borderRadius: radius.md, overflow: 'hidden' },
  half: { flex: 1, width: 'auto', height: '100%' },
  body: { paddingTop: spacing.lg, gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reasons: { gap: 4 },
  reasonRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pieces: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  piece: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pieceCat: { width: 92 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: spacing.sm },
  plannedNote: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dislikeBox: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

/** Die obersten Vorschläge werden sofort angezogen, der Rest auf Tippen (jede Anprobe kostet). */

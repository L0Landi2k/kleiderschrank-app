import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { Badge, Button, Chip, IconButton, Txt } from '@/components/ui';
import type { DislikeReason, Garment, OutfitSuggestion } from '@/domain/types';
import { t } from '@/i18n';
import { dailyLookIncluded } from '@/store/account';
import { colors, radius, sizes, spacing } from '@/theme';

import { OutfitCollage } from './OutfitCollage';
import { PieceStrip } from './PieceStrip';
import { TRY_ON_SETUP_HINT, TryOnPanel, useTryOnShown } from './TryOnPanel';

export const DISLIKE_REASONS: { reason: DislikeReason; label: string }[] = [
  { reason: 'colors', label: t('Farben passen nicht') },
  { reason: 'style', label: t('Nicht mein Stil') },
  { reason: 'occasion', label: t('Passt nicht zum Anlass') },
  { reason: 'other', label: t('Anderer Grund') },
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
  mode = 'today',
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
  onShare,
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
  /** „plan“: Ansicht „Morgen“ – Hauptaktion legt das Outfit für morgen fest statt „Heute getragen“. */
  mode?: 'today' | 'plan';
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
  /** Outfit als Karte teilen. */
  onShare?: () => void;
}) {
  // Auf breiten Fenstern (Tablet/Web) flacher, damit die Collage nicht den Bildschirm füllt.
  const { width } = useWindowDimensions();
  // Ohne Anprobe (kein Schlüssel, kein fertiges Bild) bekommt die Collage die volle Breite.
  const tryOn = useTryOnShown(garments);
  const splitAspect = width > 600 ? 1.6 : tryOn ? 1.15 : 1.3;
  // Höchstens zwei Begründungen, ruhig als ein Absatz.
  const reasons = suggestion.reasons.slice(0, 2).join(' · ');
  return (
    <View testID={`suggestion-card-${index}`} style={styles.card}>
      {/* Links die Einzelteile, rechts das Outfit angezogen (virtuelle Anprobe). */}
      <View style={[styles.split, { aspectRatio: splitAspect }]}>
        <OutfitCollage
          garments={garments}
          onPressGarment={onPressGarment}
          aspect={null}
          layoutAspect={tryOn ? splitAspect / 2 : splitAspect}
          style={styles.half}
          testID={`collage-${index}`}
        />
        {tryOn ? (
          <TryOnPanel garments={garments} testID={`tryon-${index}`} style={styles.half} autoStart={index === 0 && dailyLookIncluded()} />
        ) : null}
        {/* Merken wie im Shop: Lesezeichen schwebt oben rechts über dem Bild. */}
        <IconButton
          testID={`save-${index}`}
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          size={20}
          label={saved ? t('Gespeichertes Outfit entfernen') : t('Outfit speichern')}
          active={saved}
          floating
          onPress={onSave}
          style={styles.save}
        />
        {onShare ? (
          <IconButton
            testID={`share-${index}`}
            icon="share-outline"
            size={20}
            label={t('Outfit teilen')}
            floating
            onPress={onShare}
            style={styles.share}
          />
        ) : null}
      </View>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Txt variant="headline" style={{ flex: 1 }} numberOfLines={1}>
            {suggestion.title}
          </Txt>
          <Badge tone="highlight" icon="sparkles" label={t('{score} % Match', { score: suggestion.score })} />
        </View>
        {reasons ? (
          <Txt variant="small" muted numberOfLines={2} style={styles.reasons}>
            {reasons}
          </Txt>
        ) : null}

        <PieceStrip garments={garments} onPressGarment={onPressGarment} testIDFor={(g) => `piece-${index}-${g.id}`} style={styles.pieces} />

        <View style={styles.actions}>
          {mode === 'plan' ? (
            <Button
              testID={`plan-main-${index}`}
              label={planned ? t('Für morgen festgelegt') : t('Für morgen festlegen')}
              icon={planned ? 'checkmark-circle' : 'calendar-outline'}
              variant={planned ? 'secondary' : 'primary'}
              small
              onPress={onPlan}
              style={styles.worn}
            />
          ) : (
            <Button
              testID={`worn-${index}`}
              label={worn ? t('Getragen') : t('Heute getragen')}
              icon={worn ? 'checkmark-circle' : undefined}
              variant={worn ? 'secondary' : 'primary'}
              disabled={worn}
              small
              onPress={onWorn}
              style={[styles.worn, worn ? { opacity: 1 } : undefined]}
            />
          )}
          <IconButton
            testID={`like-${index}`}
            icon={liked ? 'thumbs-up' : 'thumbs-up-outline'}
            size={20}
            label={liked ? t('Gefällt mir (gespeichert)') : t('Gefällt mir')}
            active={liked}
            filled
            onPress={onLike}
          />
          <IconButton
            testID={`dislike-${index}`}
            icon={dislikeOpen ? 'thumbs-down' : 'thumbs-down-outline'}
            size={20}
            label={t('Gefällt mir nicht')}
            active={dislikeOpen}
            filled
            onPress={onToggleDislike}
          />
          {mode === 'plan' ? null : <IconButton
            testID={`plan-${index}`}
            icon={planned ? 'calendar' : 'calendar-outline'}
            size={20}
            label={planned ? t('Plan für morgen entfernen') : t('Für morgen planen')}
            active={planned}
            filled
            onPress={onPlan}
          />}
          <IconButton testID={`studio-${index}`} icon="body-outline" size={20} label={t('Im Studio')} filled onPress={onStudio} />
        </View>

        {planned && mode !== 'plan' ? (
          <View style={styles.note} testID={`planned-note-${index}`}>
            <Ionicons name="calendar-outline" size={13} color={colors.highlight} />
            <Txt variant="caption" style={{ flex: 1, color: colors.highlight }} numberOfLines={1}>
              {t('Für morgen geplant – wartet morgen oben auf „Heute“.')}
            </Txt>
          </View>
        ) : null}

        {dislikeOpen ? (
          <View style={styles.dislikeBox} testID={`dislike-reasons-${index}`}>
            <Txt variant="label">{t('Was passt nicht?')}</Txt>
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

        {!tryOn && tryOnHint ? (
          <View style={styles.note} testID="tryon-hint">
            <Ionicons name="body-outline" size={13} color={colors.textFaint} />
            <Txt variant="caption" style={{ flex: 1, color: colors.textFaint }}>
              {TRY_ON_SETUP_HINT}
            </Txt>
          </View>
        ) : null}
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
  save: { position: 'absolute', top: spacing.sm, right: spacing.sm },
  share: { position: 'absolute', top: spacing.sm + sizes.icon + spacing.xs, right: spacing.sm },
  body: { paddingTop: spacing.md, gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reasons: { marginTop: -spacing.sm },
  pieces: { marginTop: spacing.xxs },
  // Hauptaktion füllt die Zeile, die vier Icon-Knöpfe sind gleich groß.
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  worn: { flex: 1, minWidth: 0, paddingHorizontal: spacing.sm, marginRight: spacing.xs },
  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: -spacing.xs },
  dislikeBox: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

/** Die obersten Vorschläge werden sofort angezogen, der Rest auf Tippen (jede Anprobe kostet). */

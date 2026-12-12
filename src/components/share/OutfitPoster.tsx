import type { ComponentRef, Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/** Seitenverhältnis der Poster (Höhe/Breite) – 4:5 wie der Monatsrückblick. */
export const POSTER_ASPECT = 5 / 4;
/** Story-Format 9:16 (Instagram, TikTok, WhatsApp-Status). */
export const STORY_ASPECT = 16 / 9;

export type PosterFormat = 'post' | 'story';

export function posterAspect(format: PosterFormat): number {
  return format === 'story' ? STORY_ASPECT : POSTER_ASPECT;
}

/**
 * Teilbare Outfit-Karte im Format 4:5, in derselben Sprache wie die Rückblick-Karte: Anlass als
 * Kicker, Titel, Datum, das Outfit als Flatlay und ein kleiner Schriftzug. Ohne Preise.
 * Eckig und deckend, damit das exportierte Bild keine durchsichtigen Ecken hat.
 */
export function OutfitPoster({
  garments,
  title,
  occasion,
  date,
  format = 'post',
  ref,
}: {
  garments: Garment[];
  title: string;
  /** Anzeigename des Anlasses (leer = ohne Kicker). */
  occasion: string;
  /** Fertig formatiertes Datum, z. B. „Donnerstag, 10. Dezember“. */
  date: string;
  /** „story“: 9:16 mit Rand oben und unten, wo Instagram & Co. ihre Bedienelemente einblenden. */
  format?: PosterFormat;
  ref?: Ref<ComponentRef<typeof View>>;
}) {
  const story = format === 'story';
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.poster, story && styles.story]}
      testID="outfit-poster"
      accessibilityLabel={t('Outfit-Karte: {title}', { title })}>
      <View style={styles.head}>
        {occasion ? (
          <Txt variant="label" style={styles.kicker} numberOfLines={1}>
            {occasion}
          </Txt>
        ) : null}
        <Txt variant="headline" numberOfLines={2}>
          {title}
        </Txt>
        <Txt variant="caption" style={styles.date} numberOfLines={1}>
          {date}
        </Txt>
      </View>
      <View style={styles.collageBox}>
        <OutfitCollage garments={garments} aspect={null} layoutAspect={story ? 0.62 : 0.95} style={styles.collage} />
      </View>
      <Txt variant="label" style={styles.wordmark}>
        Kleiderschrank
      </Txt>
      {story ? (
        <Txt variant="caption" style={styles.tagline} numberOfLines={1}>
          {t('Mein Schrank, jeden Tag gestylt')}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  poster: {
    aspectRatio: 1 / POSTER_ASPECT,
    width: '100%',
    padding: spacing.xl,
    gap: spacing.md,
    backgroundColor: colors.highlightBg,
    overflow: 'hidden',
  },
  // Story: oben und unten frei lassen (Profilzeile und Antwortfeld der Apps liegen darüber).
  story: { aspectRatio: 1 / STORY_ASPECT, paddingTop: '16%', paddingBottom: '14%' },
  tagline: { color: colors.textMuted, textAlign: 'center', marginTop: -spacing.sm },
  head: { gap: spacing.xxs },
  kicker: { color: colors.highlight },
  date: { color: colors.highlight, letterSpacing: 0.4 },
  collageBox: { flex: 1, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.bg },
  collage: { flex: 1, height: '100%', backgroundColor: colors.bg },
  wordmark: { color: colors.textMuted, textAlign: 'center' },
});

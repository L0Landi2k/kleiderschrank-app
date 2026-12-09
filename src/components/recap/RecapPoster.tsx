import { StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Txt } from '@/components/ui';
import type { MonthRecap } from '@/domain/monthRecap';
import type { Garment } from '@/domain/types';
import { colors, radius, spacing } from '@/theme';

import { monthName } from './recapText';

/**
 * Teilbare Karte im Format 4:5: Monat, drei Kennzahlen, die drei Lieblingsteile und ein kleiner
 * Schriftzug. Bewusst ohne Geldbeträge. In sich geschlossen, damit später nur noch ein
 * Bild-Export dazukommt (die Karte wird dann so wie sie ist aufgenommen).
 */
export function RecapPoster({ recap, garments }: { recap: MonthRecap; garments: Garment[] }) {
  const figures = [
    { key: 'outfits', value: recap.outfits, label: recap.outfits === 1 ? 'Outfit' : 'Outfits' },
    { key: 'pieces', value: recap.piecesWorn, label: recap.piecesWorn === 1 ? 'Teil' : 'Teile' },
    recap.longestRun >= 2
      ? { key: 'run', value: recap.longestRun, label: 'Tage in Folge' }
      : { key: 'days', value: recap.daysLogged, label: recap.daysLogged === 1 ? 'Tag' : 'Tage' },
  ];
  return (
    <View style={styles.poster} testID="recap-poster" accessibilityLabel={`Rückblick-Karte ${monthName(recap.month)}`}>
      <View style={styles.head}>
        <Txt variant="label" style={styles.kicker}>
          {recap.running ? 'Mein Monat bisher' : 'Mein Monat im Schrank'}
        </Txt>
        <Txt variant="display" style={styles.month} numberOfLines={1} adjustsFontSizeToFit>
          {monthName(recap.month)}
        </Txt>
        <Txt variant="caption" style={styles.year}>
          {recap.month.slice(0, 4)}
        </Txt>
      </View>
      <View style={styles.pieces}>
        {garments.slice(0, 3).map((g) => (
          <GarmentImage key={g.id} garment={g} background={colors.bg} padding="6%" style={styles.piece} />
        ))}
      </View>
      <View style={styles.figures}>
        {figures.map((f, i) => (
          <View key={f.key} style={[styles.figure, i === 0 ? styles.figureFirst : styles.figureDivider]}>
            <Txt variant="display" numberOfLines={1} adjustsFontSizeToFit>
              {f.value}
            </Txt>
            <Txt variant="caption" numberOfLines={1} style={styles.figureLabel}>
              {f.label}
            </Txt>
          </View>
        ))}
      </View>
      <Txt variant="label" style={styles.wordmark}>
        Kleiderschrank
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  poster: {
    aspectRatio: 4 / 5,
    width: '100%',
    padding: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.highlightBg,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  head: { gap: spacing.xxs },
  kicker: { color: colors.highlight },
  month: { fontSize: 52, lineHeight: 58 },
  year: { color: colors.highlight, letterSpacing: 1.2 },
  pieces: { flexDirection: 'row', gap: spacing.sm },
  piece: { flex: 1, width: 'auto', borderRadius: radius.sm },
  figures: { flexDirection: 'row' },
  figure: { flex: 1, minWidth: 0, paddingHorizontal: spacing.sm },
  figureFirst: { paddingLeft: 0 },
  figureDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderStrong },
  figureLabel: { color: colors.text },
  wordmark: { color: colors.textMuted, textAlign: 'center', fontSize: 10, letterSpacing: 3 },
});

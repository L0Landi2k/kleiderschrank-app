import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { GarmentImage } from '@/components/GarmentImage';
import { Txt, type IconName } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { colors, iconSize, opacity, radius, sizes, spacing, tones, type Tone } from '@/theme';

/** Bausteine in Themenfarbe (`tones`): Symbolfläche, Karte, Zeile mit Symbol, Ring und kleine Teil-Bilder. */

/** Weißes Symbol auf abgerundeter Fläche in der Farbe des Themas. */
export function ToneIcon({ tone, icon }: { tone: Tone; icon: IconName }) {
  return (
    <View style={[styles.icon, { backgroundColor: tones[tone].mid }]}>
      <Ionicons name={icon} size={iconSize.sm} color={colors.onAccent} />
    </View>
  );
}

/** Große Karte: farbig mit `tone`, sonst ruhige neutrale Fläche. Mit `onPress` als Ganzes antippbar. */
export function ToneCard({
  tone,
  onPress,
  label,
  testID,
  style,
  children,
}: {
  tone?: Tone;
  onPress?: () => void;
  /** Vorlesetext, nötig bei `onPress`. */
  label?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const box = [styles.card, { backgroundColor: tone ? tones[tone].bg : colors.surface }, style];
  if (!onPress) {
    return (
      <View testID={testID} style={box}>
        {children}
      </View>
    );
  }
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [box, pressed && { opacity: opacity.pressed }]}>
      {children}
    </Pressable>
  );
}

/** Kopf einer Karte: Symbol, Titel, Unterzeile, rechts frei (z. B. Pfeil). */
export function ToneHead({
  tone,
  icon,
  eyebrow,
  title,
  text,
  right,
  colored,
}: {
  tone: Tone;
  icon: IconName;
  /** Kleine Zeile über dem Titel. */
  eyebrow?: string;
  title: string;
  text?: string;
  right?: ReactNode;
  /** Steht auf einer farbigen Karte: Unterzeile in der Schriftfarbe des Themas. */
  colored?: boolean;
}) {
  return (
    <View style={styles.head}>
      <ToneIcon tone={tone} icon={icon} />
      <View style={styles.headText}>
        {eyebrow ? (
          <Txt variant="small" style={[styles.eyebrow, { color: tones[tone].ink }]}>
            {eyebrow}
          </Txt>
        ) : null}
        <Txt variant="title">{title}</Txt>
        {text ? (
          <Txt variant="small" style={{ color: colored ? tones[tone].ink : colors.textMuted }}>
            {text}
          </Txt>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function Chevron() {
  return <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textMuted} />;
}

/** Anteil als Ring mit Text in der Mitte. */
export function Ring({ value, label, tone }: { value: number; label: string; tone: Tone }) {
  const r = (sizes.ring - RING_STROKE) / 2;
  const length = 2 * Math.PI * r;
  const c = sizes.ring / 2;
  const share = Math.max(0, Math.min(1, value));
  return (
    <View style={styles.ring} accessible accessibilityLabel={label}>
      <Svg width={sizes.ring} height={sizes.ring} style={styles.ringSvg}>
        <Circle cx={c} cy={c} r={r} fill="none" stroke={colors.bg} strokeWidth={RING_STROKE} />
        {share > 0 ? (
          <Circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke={tones[tone].mid}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={`${length * share} ${length}`}
          />
        ) : null}
      </Svg>
      <Txt variant="headline" style={styles.ringText} numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

/** Reihe weißer Kacheln mit Teilen (höchstens `max`), gleich breit. */
export function PieceRow({ garments, max = 3, tall }: { garments: Garment[]; max?: number; tall?: boolean }) {
  return (
    <View style={styles.pieces}>
      {garments.slice(0, max).map((g) => (
        <GarmentImage key={g.id} garment={g} aspect={tall ? 3 / 4 : 1} background={colors.bg} padding={max > 3 ? spacing.xs : spacing.sm} style={[styles.piece, { maxWidth: `${100 / max}%` }]} />
      ))}
    </View>
  );
}

const RING_STROKE = 10;

const styles = StyleSheet.create({
  icon: { width: sizes.toneIcon, height: sizes.toneIcon, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headText: { flex: 1, gap: 1 },
  eyebrow: { fontWeight: '600' },
  ring: { width: sizes.ring, height: sizes.ring, alignItems: 'center', justifyContent: 'center' },
  // Beginn oben statt rechts.
  ringSvg: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  ringText: { fontSize: 20, lineHeight: 26 },
  pieces: { flexDirection: 'row', gap: spacing.sm },
  piece: { flex: 1, minWidth: 0, width: undefined, borderRadius: radius.md },
});

import Svg, { Ellipse, G, Path } from 'react-native-svg';

import { t } from '@/i18n';
import { colors } from '@/theme';

/**
 * Eingebautes Mannequin: neutrale, schlichte Figur im Stil einer Schneiderpuppe
 * bzw. Modezeichnung. viewBox 360×640; die Körperlinien entsprechen
 * DEFAULT_ANCHORS in layout.ts (Schulter 136, Taille 250, Hüfte 308, Knie 455, Knöchel 585).
 */
const BODY = '#DCD8D1';
const SHADE = '#D3CFC7';

// Rechte Körperhälfte (x ≥ 180); die linke entsteht durch Spiegelung.
const TORSO_LEG =
  'M180,90 L190,90 C190,106 191,116 202,121 C216,127 232,129 240,137 ' +
  'C238,152 233,166 231,182 C230,206 223,228 222,250 C222,270 236,288 239,308 ' +
  'C241,330 240,350 237,372 C233,402 226,430 225,455 C225,472 229,492 227,514 ' +
  'C225,540 215,562 210,585 C210,592 215,598 216,604 C216,609 211,611 205,611 ' +
  'L195,611 C192,611 191,608 192,603 C194,596 194,590 193,585 ' +
  'C190,560 188,538 189,514 C190,494 194,474 193,455 C192,424 186,384 183,350 L180,347 Z';

const ARM =
  'M240,137 C249,141 255,150 257,162 C260,196 262,230 264,262 ' +
  'C266,292 268,322 269,350 C270,362 272,376 270,388 C268,396 263,397 260,390 ' +
  'C257,378 256,364 255,350 C252,322 250,292 248,262 C245,236 238,206 231,182 C233,166 236,150 240,137 Z';

export function DefaultMannequin({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 360 640" preserveAspectRatio="xMidYMid meet" accessibilityLabel={t('Mannequin')}>
      <Ellipse cx={180} cy={612} rx={74} ry={7} fill={colors.border} opacity={0.7} />
      <G fill={BODY}>
        <Path d={ARM} fill={SHADE} />
        <G transform="translate(360 0) scale(-1 1)">
          <Path d={ARM} fill={SHADE} />
        </G>
        <Path d={TORSO_LEG} />
        <G transform="translate(360 0) scale(-1 1)">
          <Path d={TORSO_LEG} />
        </G>
        <Ellipse cx={180} cy={60} rx={22} ry={29} />
      </G>
    </Svg>
  );
}

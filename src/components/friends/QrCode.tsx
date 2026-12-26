import qrcode from 'qrcode-generator';
import Svg, { Path, Rect } from 'react-native-svg';

import { t } from '@/i18n';
import { colors } from '@/theme';

/** QR-Code als Vektor (schwarz auf weiß mit Ruhezone, damit jede Handykamera ihn liest). */
export function QrCode({ text, size }: { text: string; size: number }) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const n = code.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return (
    <Svg width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`} accessibilityLabel={t('QR-Code mit deiner Einladung')} testID="friends-qr">
      <Rect x={-2} y={-2} width={n + 4} height={n + 4} fill={colors.bg} />
      <Path d={d} fill={colors.text} />
    </Svg>
  );
}

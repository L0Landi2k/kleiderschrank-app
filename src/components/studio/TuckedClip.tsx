import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Reingestecktes Oberteil: oberhalb des Bunds ganz sichtbar, darunter nur links und rechts neben der
 * Bundbreite (Ärmel, Manschetten). `children` liegen wie alle Ebenen in Canvas-Koordinaten (W×H).
 * `line` = Bundlinie, `span` = Bundbreite, beides normiert.
 */
export function TuckedClip({ W, H, line, span, children }: { W: number; H: number; line: number; span: readonly [number, number]; children: ReactNode }) {
  const y = line * H;
  const regions = [
    { left: 0, top: 0, width: W, height: y },
    { left: 0, top: y, width: Math.max(0, span[0] * W), height: H - y },
    { left: span[1] * W, top: y, width: Math.max(0, W - span[1] * W), height: H - y },
  ];
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {regions.map((r, i) =>
        r.width > 0 && r.height > 0 ? (
          <View key={i} style={[styles.clip, r]}>
            <View style={{ position: 'absolute', left: -r.left, top: -r.top, width: W, height: H }}>{children}</View>
          </View>
        ) : null,
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { position: 'absolute', overflow: 'hidden' },
});

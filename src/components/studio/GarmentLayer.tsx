import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { GarmentImage } from '@/components/GarmentImage';
import { CATEGORY_LABEL_SHORT } from '@/domain/catalog';
import type { Category, Garment, Placement } from '@/domain/types';
import { colors } from '@/theme';

import { PEEK_OFFSET } from './layout';
import type { SwapInfo } from './studioStore';

/** Platzierung, die gerade per Geste verändert wird (noch nicht gespeichert). */
export interface LivePlacement extends Placement {
  id: string;
}

const OUT_MS = 240;
const IN_MS = 260;

interface LayerProps {
  category: Category;
  garment: Garment;
  placementOf: (garment: Garment) => Placement;
  canvasWidth: number;
  canvasHeight: number;
  active: boolean;
  adjust: boolean;
  swap: SwapInfo;
  /** Horizontaler Versatz des Wisch-Fingers (px); wirkt nur auf das aktive Teil. */
  dragX: SharedValue<number>;
  live: SharedValue<LivePlacement | null>;
  onPress: (category: Category) => void;
}

interface LeavingState {
  garment: Garment;
  dir: 1 | -1 | 0;
  fromX: number;
  key: number;
}

/**
 * Ein Slot auf dem Mannequin. Wechselt das Teil, gleitet das alte hinaus
 * (leicht gedreht, ausblendend) und das neue herein.
 */
export function GarmentLayer(props: LayerProps) {
  const { garment, category, swap } = props;
  const [shown, setShown] = useState(garment);
  const [leaving, setLeaving] = useState<LeavingState | null>(null);
  const [enter, setEnter] = useState<{ dir: 1 | -1 | 0; fromX: number; key: number }>({ dir: 0, fromX: 0, key: 0 });

  // Abgeleiteter Zustand: beim Wechsel der Garment-ID das alte Teil als „gehend“ merken.
  if (shown.id !== garment.id) {
    const mine = swap.category === category;
    setLeaving({ garment: shown, dir: mine ? swap.dir : 0, fromX: mine ? swap.fromX : 0, key: swap.seq });
    setEnter({ dir: mine ? swap.dir : 0, fromX: mine ? swap.fromX : 0, key: swap.seq });
    setShown(garment);
  } else if (shown !== garment) {
    setShown(garment);
  }

  return (
    <>
      {leaving ? (
        <LeavingPiece
          key={`out-${leaving.key}`}
          leaving={leaving}
          placement={props.placementOf(leaving.garment)}
          canvasWidth={props.canvasWidth}
          canvasHeight={props.canvasHeight}
          onDone={() => setLeaving((l) => (l && l.key === leaving.key ? null : l))}
        />
      ) : null}
      <Piece key={`in-${garment.id}-${enter.key}`} {...props} enterDir={enter.dir} enterFromX={enter.fromX} animateIn={enter.key !== 0} />
    </>
  );
}

function Piece({
  garment,
  category,
  placementOf,
  canvasWidth: W,
  canvasHeight: H,
  active,
  adjust,
  dragX,
  live,
  onPress,
  enterDir,
  enterFromX,
  animateIn,
}: LayerProps & { enterDir: 1 | -1 | 0; enterFromX: number; animateIn: boolean }) {
  // Nach einem Wisch startet das neue Teil genau dort, wo es schon hereingeschaut hat (PeekPiece).
  const fromPeek = animateIn && enterDir !== 0 && enterFromX !== 0;
  const enterX = useSharedValue(!animateIn ? 0 : fromPeek ? enterDir * W * PEEK_OFFSET + enterFromX : enterDir * W * 0.5);
  const opacity = useSharedValue(animateIn && !fromPeek ? 0 : 1);
  const scale = useSharedValue(animateIn && enterDir === 0 ? 0.94 : 1);

  useEffect(() => {
    const config = { duration: IN_MS, easing: Easing.out(Easing.cubic) };
    enterX.set(withTiming(0, config));
    opacity.set(withTiming(1, { duration: IN_MS * 0.8 }));
    scale.set(withTiming(1, config));
  }, [enterX, opacity, scale]);

  const base = placementOf(garment);
  const { x: bx, y: by, width: bw } = base;
  const id = garment.id;
  const aspect = Math.max(0.05, garment.aspect);
  const follow = active && !adjust;

  const style = useAnimatedStyle(() => {
    const l = live.value;
    const mine = l !== null && l.id === id;
    const w = (mine ? l.width : bw) * W;
    const h = w / aspect;
    const tx = enterX.value + (follow ? dragX.value : 0);
    return {
      left: (mine ? l.x : bx) * W - w / 2,
      top: (mine ? l.y : by) * H - h / 2,
      width: w,
      height: h,
      opacity: opacity.value,
      transform: [{ translateX: tx }, { rotate: `${(tx / Math.max(1, W)) * 14}deg` }, { scale: scale.value }],
    };
  });

  return (
    <Animated.View style={[styles.piece, style]} pointerEvents="box-none">
      <Pressable
        testID={`canvas-garment-${category}`}
        accessibilityRole="button"
        accessibilityLabel={`${CATEGORY_LABEL_SHORT[category]}: ${garment.name}`}
        accessibilityState={{ selected: active }}
        onPress={() => onPress(category)}
        style={[styles.fill, adjust && active ? styles.outline : null]}>
        {/* pointerEvents none: verhindert im Web das native Bild-Ziehen, das die Geste abbrechen würde. */}
        <View pointerEvents="none" style={styles.fill}>
          <GarmentImage garment={garment} background="transparent" padding={0} aspect={null} style={styles.fill} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

function LeavingPiece({
  leaving,
  placement,
  canvasWidth: W,
  canvasHeight: H,
  onDone,
}: {
  leaving: LeavingState;
  placement: Placement;
  canvasWidth: number;
  canvasHeight: number;
  onDone: () => void;
}) {
  const { dir, fromX, garment } = leaving;
  const x = useSharedValue(fromX);
  const opacity = useSharedValue(1);

  useEffect(() => {
    // Altes Teil verlässt die Bühne in Wischrichtung (dir 1 = nach links).
    x.set(withTiming(dir === 0 ? 0 : -dir * W * 0.75, { duration: OUT_MS, easing: Easing.out(Easing.quad) }));
    opacity.set(withTiming(0, { duration: dir === 0 ? OUT_MS * 0.6 : OUT_MS }));
    const timer = setTimeout(onDone, OUT_MS + 40);
    return () => clearTimeout(timer);
    // Nur beim Einhängen starten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const width = placement.width * W;
  const height = width / Math.max(0.05, garment.aspect);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: x.value }, { rotate: `${(x.value / Math.max(1, W)) * 14}deg` }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.piece, { left: placement.x * W - width / 2, top: placement.y * H - height / 2, width, height }, style]}>
      <GarmentImage garment={garment} background="transparent" padding={0} aspect={null} style={styles.fill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  piece: { position: 'absolute' },
  fill: { width: '100%', height: '100%' },
  outline: { borderWidth: 1, borderColor: colors.text, borderStyle: 'dashed' },
});

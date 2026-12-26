import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import type { Tuck } from '@/domain/styling';
import type { Category, FittedLayer, Garment } from '@/domain/types';
import { t } from '@/i18n';
import type { StudioBase } from '@/services/studio/fit';
import { useOutfitCut, type ModelCut, type StageLayer } from '@/services/studio/stage';
import { colors } from '@/theme';

import { fittedTarget, layerOrderFor, PEEK_OFFSET, tuckedOrder, tuckLine, tuckSpan, type FittedBox } from './layout';
import { TuckedClip } from './TuckedClip';
import { useStudio } from './studioStore';

/** Ab diesem Anteil der Canvas-Breite (oder bei schnellem Wisch) wird gewechselt. */
const SWIPE_DISTANCE = 0.2;
const SWIPE_VELOCITY = 650;
/** Fingerweg (Anteil der Breite), nach dem der nächste Look ganz eingeblendet ist. */
const BLEND_WIDTH = 0.32;
/** So lange bleibt der eingeblendete Look nach dem Loslassen liegen, bis er auch darunter angekommen ist. */
const ARRIVE_MS = 420;
/** Kommt eine Ebene später als so viele ms nach dem Wechsel an, blendet sie über das bisherige Teil. */
const LATE_MS = 500;
const CROSSFADE_MS = 260;

interface Props {
  width: number;
  height: number;
  base: StudioBase;
  /** Teile am Modell je Kategorie. */
  garments: Partial<Record<Category, Garment>>;
  /** Angepasste Ebene eines Teils für dieses Basisbild (fehlt = noch nicht angepasst). */
  layerOf: (g: Garment) => FittedLayer | undefined;
  /** Wechselt das aktive Teil (dir 1 = nächstes). Liefert false, wenn es nichts zu wechseln gibt. */
  onSwipe: (dir: 1 | -1, fromX: number) => boolean;
  neighbors?: { prev?: Garment; next?: Garment };
  /** Oberteil reingesteckt: Hose liegt über dem Oberteil, das am Bund endet (siehe `domain/styling.ts`). */
  tuck?: Tuck | null;
  /** Freigestelltes Modell: Der Studiohintergrund bleibt weg, dahinter liegt die Kulisse. */
  model?: ModelCut | null;
  /** Figur abdunkeln, damit ihr Licht zur Kulisse passt. */
  shade?: { color: string; opacity: number };
  /** Meldet das fertig zusammengelegte Outfit (fürs Abschluss-Bild). */
  onLook?: (uri: string | undefined) => void;
}

/**
 * Studio mit angepassten Ebenen: Basisbild (Modell) und darüber die Teile, die
 * einmal per KI am Modell angezogen wurden. Alle Ebenen liegen deckungsgleich,
 * daher wirkt jede Kombination wie angezogen – ohne Wartezeit und ohne Kosten.
 * Wischen wechselt das Teil unter dem Finger, Tippen wählt die Kategorie.
 */
export function FittedCanvas({ width: W, height: H, base, garments, layerOf, onSwipe, neighbors, tuck, model, shade, onLook }: Props) {
  const active = useStudio((s) => s.active);
  const dragX = useSharedValue(0);
  const bottomsLayer = garments.bottoms ? layerOf(garments.bottoms) : undefined;
  const tuckedAt = tuck === 'in' && garments.tops && bottomsLayer ? tuckLine(bottomsLayer.box, bottomsLayer.waist) : null;
  const order = tuckedAt != null ? tuckedOrder(layerOrderFor(garments)) : layerOrderFor(garments);

  const visible: FittedBox[] = [];
  for (const category of order) {
    const g = garments[category];
    const layer = g ? layerOf(g) : undefined;
    if (layer) visible.push({ category, box: layer.box });
  }

  // Vor einer Kulisse: Sobald das Outfit steht, ersetzt es ein zusammengelegtes Bild ohne die hellen Abdeckungen der
  // Ebenen. Nach einem Wechsel bleibt der bisherige Look, bis der neue da ist (nie zurück auf die Basiskleidung).
  const stackOf = (worn: Partial<Record<Category, Garment>>): StageLayer[] => {
    const bottoms = worn.bottoms ? layerOf(worn.bottoms) : undefined;
    const line = tuck === 'in' && worn.tops && bottoms ? tuckLine(bottoms.box, bottoms.waist) : null;
    const out: StageLayer[] = [];
    for (const category of line != null ? tuckedOrder(layerOrderFor(worn)) : layerOrderFor(worn)) {
      const g = worn[category];
      const layer = g ? layerOf(g) : undefined;
      if (!layer) continue;
      out.push({ layer, clip: category === 'tops' && line != null && bottoms ? { line, span: tuckSpan(bottoms.box, bottoms.waistSpan) } : undefined });
    }
    return out;
  };
  const stack = stackOf(garments);
  const look = useOutfitCut(base, model, stack);
  const [held, setHeld] = useState<{ uri: string; base: string }>();
  if (look && held?.uri !== look) setHeld({ uri: look, base: base.key });
  if (held && (stack.length === 0 || held.base !== base.key)) setHeld(undefined);
  const lookUri = model && stack.length > 0 ? (look ?? (look === undefined ? held?.uri : undefined)) : undefined;
  // Beim Wischen blendet der Look mit dem Nachbarteil über den jetzigen; dafür liegt er schon bereit.
  const beside = (g: Garment | undefined) => (look && g && layerOf(g) ? stackOf({ ...garments, [g.category]: g }) : []);
  const nextLook = useOutfitCut(base, model, beside(neighbors?.next));
  const prevLook = useOutfitCut(base, model, beside(neighbors?.prev ?? neighbors?.next));
  // Nach dem Loslassen bleiben die eingeblendeten Bilder dieselben, bis der neue Look darunter angekommen ist.
  const [pinned, setPinned] = useState<{ next?: string; prev?: string }>();
  const over = pinned ?? { next: nextLook ?? undefined, prev: prevLook ?? undefined };
  const nudge = useSharedValue(0);
  // Ist schon ein Look zu sehen, blendet der nächste direkt über; sonst erst umschalten, wenn das Bild geladen ist.
  const [loaded, setLoaded] = useState(false);
  if (loaded && !lookUri) setLoaded(false);
  const covered = !!lookUri && loaded;
  useEffect(() => {
    onLook?.(look ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look]);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (release.current) clearTimeout(release.current);
  }, []);

  // Der Look folgt dem Finger ein Stück und wird dabei zum nächsten.
  const nudgeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: Math.max(-14, Math.min(14, nudge.get() * 0.14)) }] }));
  const nextStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, -dragX.get() / (W * BLEND_WIDTH))) }));
  const prevStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, dragX.get() / (W * BLEND_WIDTH))) }));

  const targetAt = (x: number, y: number): Category =>
    fittedTarget(x / Math.max(1, W), y / Math.max(1, H), visible, garments, useStudio.getState().active);

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 8,
    onActivate: (e) => {
      if (release.current) clearTimeout(release.current);
      release.current = null;
      setPinned(undefined);
      const target = targetAt(e.x - e.translationX, e.y - e.translationY);
      if (target !== useStudio.getState().active) useStudio.getState().setActive(target);
    },
    onUpdate: (e) => {
      dragX.set(e.translationX);
      nudge.set(e.translationX);
    },
    onDeactivate: (e) => {
      const tx = e.translationX;
      const far = Math.abs(tx) > W * SWIPE_DISTANCE;
      const fast = Math.abs(e.velocityX) > SWIPE_VELOCITY && Math.sign(e.velocityX) === Math.sign(tx) && Math.abs(tx) > 12;
      const swapped = !e.canceled && (far || fast) && onSwipe(tx < 0 ? 1 : -1, tx);
      // Ist das neue Teil noch nicht angepasst, bleibt das alte an und federt zurück.
      const next = tx < 0 ? neighbors?.next : (neighbors?.prev ?? neighbors?.next);
      nudge.set(withSpring(0, { damping: 18, stiffness: 220 }));
      if (swapped && covered && (tx < 0 ? over.next : over.prev)) {
        setPinned(over);
        dragX.set(withTiming(Math.sign(tx) * W * BLEND_WIDTH, { duration: 140 }));
        release.current = setTimeout(() => {
          release.current = null;
          setPinned(undefined);
          dragX.set(0);
        }, ARRIVE_MS);
        return;
      }
      if (swapped && next && layerOf(next)) dragX.set(0);
      else dragX.set(withSpring(0, { damping: 18, stiffness: 220 }));
    },
  });

  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (e) => {
      useStudio.getState().setActive(targetAt(e.x, e.y));
    },
  });

  const gestures = useSimultaneousGestures(pan, tap);

  return (
    <GestureDetector gesture={gestures} touchAction="pan-y" userSelect="none">
      <View collapsable={false} style={[styles.canvas, !!model && styles.clear, { width: W, height: H }]} testID="studio-canvas">
        {lookUri ? (
          // Ohne Zeiger: Im Browser startet sonst das Ziehen des Bilds statt des Wischens.
          <Animated.View style={[StyleSheet.absoluteFill, nudgeStyle]} pointerEvents="none">
            <Image
              source={{ uri: lookUri }}
              style={StyleSheet.absoluteFill}
              contentFit="fill"
              transition={covered ? 180 : 0}
              onLoad={() => setLoaded(true)}
              testID="studio-look"
              accessibilityLabel={t('Outfit am Studio-Modell')}
            />
            {covered && over.next ? (
              <Animated.View style={[StyleSheet.absoluteFill, nextStyle]}>
                <Image source={{ uri: over.next }} style={StyleSheet.absoluteFill} contentFit="fill" />
              </Animated.View>
            ) : null}
            {covered && over.prev ? (
              <Animated.View style={[StyleSheet.absoluteFill, prevStyle]}>
                <Image source={{ uri: over.prev }} style={StyleSheet.absoluteFill} contentFit="fill" />
              </Animated.View>
            ) : null}
            {shade ? <Image source={{ uri: lookUri }} tintColor={shade.color} style={[StyleSheet.absoluteFill, { opacity: shade.opacity }]} contentFit="fill" /> : null}
          </Animated.View>
        ) : null}
        <View style={[StyleSheet.absoluteFill, covered && styles.hidden]} pointerEvents="none">
        <Image source={model?.source ?? base.source} style={StyleSheet.absoluteFill} contentFit="fill" transition={60} accessibilityLabel={t('Studio-Modell')} />
        {model && shade && stack.length === 0 ? <Image source={model.source} tintColor={shade.color} style={[StyleSheet.absoluteFill, { opacity: shade.opacity }]} contentFit="fill" /> : null}
        {order.map((category) => {
          const g = garments[category];
          const layer = g ? layerOf(g) : undefined;
          const isActive = category === active;
          const peeks =
            isActive && neighbors
              ? ([1, -1] as const).map((side) => {
                  const n = side === 1 ? neighbors.next : neighbors.prev;
                  const nLayer = n ? layerOf(n) : undefined;
                  return n && nLayer ? <PeekLayer key={`peek-${side}`} layer={nLayer} side={side} W={W} H={H} dragX={dragX} /> : null;
                })
              : null;
          const content = (
            <>
              {g && layer ? (
                <SlotLayers garment={g} layer={layer} category={category} W={W} H={H} dragX={isActive ? dragX : undefined} plain={!model} />
              ) : null}
              {peeks}
            </>
          );
          if (category === 'tops' && tuckedAt != null && bottomsLayer) {
            return (
              <TuckedClip key={category} W={W} H={H} line={tuckedAt} span={tuckSpan(bottomsLayer.box, bottomsLayer.waistSpan)}>
                {content}
              </TuckedClip>
            );
          }
          return (
            <View key={category} style={StyleSheet.absoluteFill} pointerEvents="none">
              {content}
            </View>
          );
        })}
        </View>
      </View>
    </GestureDetector>
  );
}

function boxStyle(box: FittedLayer['box'], W: number, H: number) {
  const [x0, y0, x1, y1] = box;
  return { position: 'absolute' as const, left: x0 * W, top: y0 * H, width: (x1 - x0) * W, height: (y1 - y0) * H };
}

interface LayerProps {
  garment: Garment;
  layer: FittedLayer;
  category: Category;
  W: number;
  H: number;
  dragX?: SharedValue<number>;
  /** Grauer Studiohintergrund: Der Saum neben Jacken gehört dazu (vor einer Kulisse wäre er ein heller Rand). */
  plain: boolean;
}

/** Gerade per Wisch gewechselt: Die neue Ebene gleitet herein (sonst blendet sie über). */
function slidesIn(category: Category): boolean {
  const { swap } = useStudio.getState();
  return swap.category === category && swap.dir !== 0 && Date.now() - swap.at < LATE_MS;
}

/** Ebene einer Kategorie. Beim Überblenden bleibt das bisherige Teil darunter liegen, bis das neue ganz da ist. */
function SlotLayers(props: LayerProps) {
  const { garment, layer } = props;
  const [slot, setSlot] = useState<{ now: Pick<LayerProps, 'garment' | 'layer'>; old?: Pick<LayerProps, 'garment' | 'layer'> }>({ now: { garment, layer } });
  if (slot.now.layer.uri !== layer.uri) {
    setSlot({ now: { garment, layer }, old: slidesIn(props.category) ? undefined : slot.now });
  }
  const oldUri = slot.old?.layer.uri;
  useEffect(() => {
    if (!oldUri) return;
    const timer = setTimeout(() => setSlot((s) => ({ now: s.now })), CROSSFADE_MS);
    return () => clearTimeout(timer);
  }, [oldUri]);
  const { old } = slot;
  return (
    <>
      {old ? <LayerView key={`${old.garment.id}|${old.layer.uri}`} {...props} garment={old.garment} layer={old.layer} leaving /> : null}
      <LayerView key={`${garment.id}|${layer.uri}`} {...props} />
    </>
  );
}

/** Eine Ebene. Nach einem Wechsel gleitet sie von der Seite herein, aus der gewischt wurde. */
function LayerView({
  garment,
  layer,
  category,
  W,
  H,
  dragX,
  plain,
  leaving = false,
}: LayerProps & { /** Bisheriges Teil unter der neuen Ebene. */ leaving?: boolean }) {
  const [from] = useState(() => {
    const swap = useStudio.getState().swap;
    return slidesIn(category) ? swap.dir * W * PEEK_OFFSET + swap.fromX : 0;
  });
  const enter = useSharedValue(from);
  const fade = useSharedValue(from === 0 ? 0 : 1);
  useEffect(() => {
    enter.set(withTiming(0, { duration: 220 }));
    fade.set(withTiming(1, { duration: 160 }));
  }, [enter, fade]);
  const style = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateX: enter.value + (dragX ? dragX.value : 0) }],
  }));
  // Jacken: Saum neben dem Umriss liegt unter der Jacke und wandert beim Wischen mit (siehe `outerwearHalo`).
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      {plain && layer.halo ? <Image source={{ uri: layer.halo.uri }} style={boxStyle(layer.halo.box, W, H)} contentFit="fill" /> : null}
      <View style={boxStyle(layer.box, W, H)} testID={leaving ? undefined : `fitted-${category}`}>
        <Image source={{ uri: layer.uri }} style={styles.fill} contentFit="fill" accessibilityLabel={garment.name} />
      </View>
    </Animated.View>
  );
}

/** Nächstes/vorheriges Teil schaut beim Wischen schon herein (wie ein Karussell). */
function PeekLayer({ layer, side, W, H, dragX }: { layer: FittedLayer; side: 1 | -1; W: number; H: number; dragX: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const d = dragX.value;
    const toward = side === 1 ? -d : d;
    return {
      opacity: Math.min(1, Math.max(0, toward / (W * 0.25))),
      transform: [{ translateX: side * W * PEEK_OFFSET + d }],
    };
  });
  return (
    <Animated.View style={[boxStyle(layer.box, W, H), style]}>
      <Image source={{ uri: layer.uri }} style={styles.fill} contentFit="fill" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.tile, overflow: 'hidden' },
  clear: { backgroundColor: 'transparent', overflow: 'visible' },
  hidden: { opacity: 0 },
  fill: { width: '100%', height: '100%' },
});

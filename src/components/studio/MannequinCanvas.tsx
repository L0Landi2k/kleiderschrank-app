import { Image } from 'expo-image';
import { type ComponentRef, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { useSharedValue, withSpring } from 'react-native-reanimated';

import { LAYER_ORDER } from '@/domain/catalog';
import type { BodyAnchors, Category, Garment, Placement } from '@/domain/types';
import { colors } from '@/theme';

import { DefaultMannequin } from './DefaultMannequin';
import { GarmentLayer, type LivePlacement } from './GarmentLayer';
import { clampPlacement, defaultPlacement, placementToBox, zoneCategory } from './layout';
import { useStudio } from './studioStore';

/** Ab diesem Anteil der Canvas-Breite (oder bei schnellem Wisch) wird gewechselt. */
const SWIPE_DISTANCE = 0.2;
const SWIPE_VELOCITY = 650;

interface Props {
  width: number;
  height: number;
  /** Seitenverhältnis der Canvas (Breite/Höhe). */
  aspect: number;
  /** Ankerpunkte, bereits auf die Canvas umgerechnet. */
  anchors: BodyAnchors;
  mannequinUri?: string;
  /** Teile auf dem Mannequin je Kategorie. */
  garments: Partial<Record<Category, Garment>>;
  /** Wechselt das aktive Teil (dir 1 = nächstes). `fromX`: Versatz beim Loslassen. Liefert false, wenn es nichts zu wechseln gibt. */
  onSwipe: (dir: 1 | -1, fromX: number) => boolean;
}

/**
 * Mannequin mit den aufgelegten Teilen.
 *
 * Gesten (bewusst einfach gehalten, eine Pan- und eine Pinch-Geste für die ganze Canvas):
 *  - normal: horizontales Ziehen = Wischen durch die Teile der aktiven Kategorie,
 *  - „Anpassen“: Ziehen verschiebt das berührte (sonst das aktive) Teil, Pinch skaliert es.
 * Tippen auf ein Teil läuft über ein normales Pressable.
 */
export function MannequinCanvas({ width: W, height: H, aspect, anchors, mannequinUri, garments, onSwipe }: Props) {
  const active = useStudio((s) => s.active);
  const adjust = useStudio((s) => s.adjust);
  const placements = useStudio((s) => s.placements);
  const swap = useStudio((s) => s.swap);

  const dragX = useSharedValue(0);
  const live = useSharedValue<LivePlacement | null>(null);

  const rootRef = useRef<ComponentRef<typeof View>>(null);
  /** Position der Canvas im Fenster (für absolute Gestenkoordinaten). */
  const origin = useRef({ x: 0, y: 0 });
  const gesture = useRef<{
    mode: 'idle' | 'swipe' | 'adjust';
    live: LivePlacement | null;
    panStart: { x: number; y: number };
    pinchStart: number;
    panActive: boolean;
    pinchActive: boolean;
  }>({ mode: 'idle', live: null, panStart: { x: 0, y: 0 }, pinchStart: 0, panActive: false, pinchActive: false });

  /** Zeitpunkt der letzten Pan-Bewegung: unterdrückt den „Klick“ am Ende eines Ziehens (Web). */
  const lastPanAt = useRef(0);

  const placementOf = (g: Garment): Placement => placements[g.id] ?? defaultPlacement(g.category, g.aspect, anchors, aspect, `${g.subcategory} ${g.name}`);

  // Gespeicherte Platzierung ist angekommen → Live-Wert freigeben.
  useEffect(() => {
    if (!gesture.current.panActive && !gesture.current.pinchActive) live.set(null);
  }, [placements, live]);

  const measure = () => {
    rootRef.current?.measureInWindow((x, y) => {
      if (Number.isFinite(x) && Number.isFinite(y)) origin.current = { x, y };
    });
  };

  /** Oberstes Teil unter dem Punkt (Fensterkoordinaten). */
  const hitTest = (absX: number, absY: number): Garment | undefined => {
    const x = absX - origin.current.x;
    const y = absY - origin.current.y;
    for (const category of [...LAYER_ORDER].reverse()) {
      const g = garments[category];
      if (!g) continue;
      const box = placementToBox(placementOf(g), g.aspect, W, H);
      if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) return g;
    }
    return undefined;
  };

  /** Alle Teile unter dem Punkt, oberstes zuerst. */
  const hitAll = (absX: number, absY: number): Garment[] => {
    const x = absX - origin.current.x;
    const y = absY - origin.current.y;
    const hits: Garment[] = [];
    for (const category of [...LAYER_ORDER].reverse()) {
      const g = garments[category];
      if (!g) continue;
      const box = placementToBox(placementOf(g), g.aspect, W, H);
      if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) hits.push(g);
    }
    return hits;
  };

  /**
   * Kategorie, die ein Wisch an dieser Stelle wechseln soll: das kleinste Teil unter dem Finger
   * (Schuhe vor der Hose, die sie überlappt). Liegt eine Jacke über dem Oberteil, zählt die sichtbare
   * Jacke, außer das Oberteil wurde ausdrücklich gewählt. Neben dem Körper entscheidet die Höhe.
   */
  const swipeTarget = (absX: number, absY: number): Category | undefined => {
    const current = useStudio.getState().active;
    let hits = hitAll(absX, absY);
    if (current !== 'tops' && hits.some((g) => g.category === 'outerwear')) hits = hits.filter((g) => g.category !== 'tops');
    if (hits.length) {
      const area = (g: Garment) => {
        const box = placementToBox(placementOf(g), g.aspect, W, H);
        return box.width * box.height;
      };
      return hits.reduce((best, g) => (area(g) < area(best) ? g : best)).category;
    }
    const zone = zoneCategory((absY - origin.current.y) / Math.max(1, H), anchors, garments);
    return zone === 'tops' && garments.outerwear && current !== 'tops' ? 'outerwear' : zone;
  };

  const beginLive = (g: Garment) => {
    const state = gesture.current;
    if (!state.live || state.live.id !== g.id) state.live = { id: g.id, ...placementOf(g) };
  };

  const pushLive = () => {
    const l = gesture.current.live;
    if (l) live.set({ ...l });
  };

  const commitLive = () => {
    const l = gesture.current.live;
    if (l) useStudio.getState().setPlacement(l.id, clampPlacement({ x: l.x, y: l.y, width: l.width }));
  };

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 8,
    maxPointers: 2,
    onBegin: measure,
    onActivate: (e) => {
      const state = gesture.current;
      const studio = useStudio.getState();
      state.panActive = true;
      if (studio.adjust) {
        const target = hitTest(e.absoluteX - e.translationX, e.absoluteY - e.translationY) ?? garments[studio.active];
        if (!target) {
          state.mode = 'idle';
          return;
        }
        if (target.category !== studio.active) studio.setActive(target.category);
        if (!state.pinchActive) state.live = null;
        beginLive(target);
        state.panStart = { x: state.live!.x - e.translationX / W, y: state.live!.y - e.translationY / H };
        state.mode = 'adjust';
      } else {
        // Gewischt wird das Teil unter dem Finger: liegt dort das aktive Teil, bleibt es dabei,
        // sonst das oberste (z. B. die Jacke über dem Oberteil). Daneben: die Körperzone.
        const startX = e.absoluteX - e.translationX;
        const startY = e.absoluteY - e.translationY;
        const target = swipeTarget(startX, startY);
        if (target && target !== studio.active) studio.setActive(target);
        state.mode = 'swipe';
      }
    },
    onUpdate: (e) => {
      const state = gesture.current;
      lastPanAt.current = Date.now();
      if (state.mode === 'swipe') {
        dragX.set(e.translationX);
      } else if (state.mode === 'adjust' && state.live) {
        state.live.x = state.panStart.x + e.translationX / W;
        state.live.y = state.panStart.y + e.translationY / H;
        pushLive();
      }
    },
    onDeactivate: (e) => {
      const state = gesture.current;
      if (state.mode === 'swipe') {
        const tx = e.translationX;
        const far = Math.abs(tx) > W * SWIPE_DISTANCE;
        const fast = Math.abs(e.velocityX) > SWIPE_VELOCITY && Math.sign(e.velocityX) === Math.sign(tx) && Math.abs(tx) > 12;
        const swapped = !e.canceled && (far || fast) && onSwipe(tx < 0 ? 1 : -1, tx);
        if (swapped) dragX.set(0);
        else dragX.set(withSpring(0, { damping: 18, stiffness: 220 }));
      } else if (state.mode === 'adjust') {
        commitLive();
      }
    },
    onFinalize: () => {
      const state = gesture.current;
      if (state.panActive) lastPanAt.current = Date.now();
      state.panActive = false;
      state.mode = 'idle';
    },
  });

  const pinch = usePinchGesture({
    runOnJS: true,
    enabled: adjust,
    onActivate: () => {
      const state = gesture.current;
      const studio = useStudio.getState();
      const target = garments[studio.active];
      if (!studio.adjust || !target) return;
      state.pinchActive = true;
      if (!state.panActive || state.mode !== 'adjust') state.live = null;
      beginLive(target);
      state.pinchStart = state.live!.width;
    },
    onUpdate: (e) => {
      const state = gesture.current;
      if (!state.pinchActive || !state.live) return;
      state.live.width = clampPlacement({ ...state.live, width: state.pinchStart * e.scale }).width;
      pushLive();
    },
    onDeactivate: () => {
      if (gesture.current.pinchActive) commitLive();
    },
    onFinalize: () => {
      gesture.current.pinchActive = false;
    },
  });

  const gestures = useSimultaneousGestures(pan, pinch);

  return (
    <GestureDetector gesture={gestures} touchAction="none" userSelect="none">
      <View ref={rootRef} onLayout={measure} collapsable={false} style={[styles.canvas, { width: W, height: H }]} testID="studio-canvas">
        {mannequinUri ? (
          <Image
            source={{ uri: mannequinUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
            accessibilityLabel="Eigenes Foto als Mannequin"
          />
        ) : (
          <DefaultMannequin width={W} height={H} />
        )}
        {LAYER_ORDER.map((category) => {
          const garment = garments[category];
          if (!garment) return null;
          return (
            <GarmentLayer
              key={category}
              category={category}
              garment={garment}
              placementOf={placementOf}
              canvasWidth={W}
              canvasHeight={H}
              active={active === category}
              adjust={adjust}
              swap={swap}
              dragX={dragX}
              live={live}
              onPress={(c) => {
                if (Date.now() - lastPanAt.current > 350) useStudio.getState().setActive(c);
              }}
            />
          );
        })}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.tile, overflow: 'hidden' },
});

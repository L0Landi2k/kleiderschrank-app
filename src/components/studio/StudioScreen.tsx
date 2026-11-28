import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { GarmentImage } from '@/components/GarmentImage';
import { Button, EmptyState, IconButton, Screen, Txt, type IconName } from '@/components/ui';
import { CATEGORY_LABEL_SHORT } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { CATEGORIES, type Category, type Garment } from '@/domain/types';
import { isStudioAvailable } from '@/services/studio';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { CategoryTray } from './CategoryTray';
import { tick } from './haptics';
import {
  anchorsForCanvas,
  applySelection,
  canvasAspectFor,
  clampPlacement,
  cycle,
  DEFAULT_ANCHORS,
  defaultPlacement,
  fitCanvas,
  selectionFromIds,
  selectionIds,
  shuffleFill,
} from './layout';
import { TryOnPanel } from '@/components/outfit/TryOnPanel';

import { MannequinCanvas } from './MannequinCanvas';
import { pickMannequinPhoto, removeMannequinPhoto, type PhotoSource } from './mannequinPhoto';
import { useStudio } from './studioStore';

/** Platz links/rechts der Canvas für die Wechsel-Pfeile. */
const SIDE = 44;
const GHOST = { width: 84, height: 112 } as const;

export function StudioScreen() {
  const hydrated = useWardrobe((s) => s.hydrated);
  const garments = useWardrobe((s) => s.garments);
  const profile = useWardrobe((s) => s.profile);

  const selection = useStudio((s) => s.selection);
  const active = useStudio((s) => s.active);
  const adjust = useStudio((s) => s.adjust);
  const placements = useStudio((s) => s.placements);
  const outfitId = useStudio((s) => s.outfitId);

  const params = useLocalSearchParams<{ garments?: string; outfitId?: string }>();
  const paramGarments = typeof params.garments === 'string' ? params.garments : '';
  const paramOutfit = typeof params.outfitId === 'string' ? params.outfitId : '';

  // Routen-Parameter („Im Studio öffnen“ aus Heute/Tagebuch) übernehmen – auch wenn der Tab schon offen ist.
  useEffect(() => {
    if (!hydrated || (!paramGarments && !paramOutfit)) return;
    const wardrobe = useWardrobe.getState();
    const outfit = paramOutfit ? wardrobe.outfits.find((o) => o.id === paramOutfit) : undefined;
    const ids = paramGarments ? paramGarments.split(',').map((id) => id.trim()).filter(Boolean) : (outfit?.garmentIds ?? []);
    const next = selectionFromIds(ids, wardrobe.garments);
    const studio = useStudio.getState();
    studio.load(next, outfit?.placements, outfit?.id);
    const first = CATEGORIES.find((c) => next[c]);
    if (first) studio.setActive(first);
    // Parameter verbrauchen, damit derselbe Aufruf später erneut lädt.
    const timer = setTimeout(() => {
      try {
        router.setParams({ garments: undefined, outfitId: undefined });
      } catch {
        // ohne Belang
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [hydrated, paramGarments, paramOutfit]);

  const [area, setArea] = useState({ width: 0, height: 0 });
  const [toast, setToast] = useState<string | null>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const [dragGarment, setDragGarment] = useState<Garment | null>(null);
  /** Virtuelle Anprobe über der Canvas anzeigen (Standard, sobald ein Google-Schlüssel da ist). */
  const [tryOnOpen, setTryOnOpen] = useState(true);
  useSettings((s) => s.geminiKey);
  const studioAvailable = isStudioAvailable();
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const areaRef = useRef<ComponentRef<typeof View>>(null);
  const rootOrigin = useRef({ x: 0, y: 0 });
  const dropZone = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const ghostX = useSharedValue(0);
  const ghostY = useSharedValue(0);
  const ghostStyle = useAnimatedStyle(() => ({ transform: [{ translateX: ghostX.value }, { translateY: ghostY.value }] }));

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const showToast = (text: string, ms = 2200) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  };

  if (!hydrated) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  if (garments.length === 0) {
    return (
      <Screen>
        <StudioHeader />
        <EmptyState
          icon="body-outline"
          title="Dein Outfit-Studio"
          text="Sobald Teile im Kleiderschrank sind, kannst du hier Outfits auf dem Mannequin zusammenstellen."
          action={<Button label="Teile hinzufügen" icon="add" testID="studio-add" onPress={() => router.push('/add')} />}
        />
      </Screen>
    );
  }

  const byCategory = (category: Category) => garments.filter((g) => g.category === category);
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, byCategory(c).length])) as Record<Category, number>;
  const onMannequin: Partial<Record<Category, Garment>> = {};
  for (const category of CATEGORIES) {
    const g = selection[category] ? garments.find((x) => x.id === selection[category]) : undefined;
    if (g && g.category === category) onMannequin[category] = g;
  }
  const filled = Object.fromEntries(Object.entries(onMannequin).map(([c, g]) => [c, g.id])) as Partial<Record<Category, string>>;
  const wornIds = selectionIds(filled);
  const activeList = byCategory(active);
  const activeGarment = onMannequin[active];
  const activeIndex = activeGarment ? activeList.findIndex((g) => g.id === activeGarment.id) : -1;

  const usePhoto = !!profile.mannequinUri;
  const canvasAspect = canvasAspectFor(usePhoto ? profile.mannequinAspect : undefined);
  const anchors = usePhoto
    ? anchorsForCanvas(profile.anchors ?? DEFAULT_ANCHORS, profile.mannequinAspect ?? canvasAspect, canvasAspect)
    : DEFAULT_ANCHORS;
  const canvas = fitCanvas(area.width - SIDE * 2, area.height, canvasAspect);

  // Wahrscheinlich nächste Kombination: ein Wisch weiter in der aktiven Kategorie.
  const nextCombination = (): Garment[] | undefined => {
    const next = activeList.length > 1 ? cycle(activeList, activeGarment?.id, 1) : undefined;
    if (!next || next.id === activeGarment?.id) return undefined;
    const ids = Object.values(applySelection(filled, next)).filter((id): id is string => !!id);
    return ids.map((id) => garments.find((g) => g.id === id)).filter((g): g is Garment => !!g);
  };

  const swapActive = (dir: 1 | -1, fromX = 0): boolean => {
    const studio = useStudio.getState();
    const list = byCategory(studio.active);
    const next = cycle(list, studio.selection[studio.active], dir);
    if (!next || next.id === studio.selection[studio.active]) return false;
    studio.put(next, dir, fromX);
    tick('light');
    return true;
  };

  const pick = (garment: Garment) => {
    const studio = useStudio.getState();
    if (studio.selection[garment.category] === garment.id) {
      studio.setActive(garment.category);
      return;
    }
    studio.put(garment, 0);
    tick('select');
  };

  const save = () => {
    if (wornIds.length === 0) return;
    const wardrobe = useWardrobe.getState();
    const custom = Object.fromEntries(wornIds.filter((id) => placements[id]).map((id) => [id, placements[id]]));
    const key = [...wornIds].sort().join('+');
    const existing =
      (outfitId ? wardrobe.outfits.find((o) => o.id === outfitId) : undefined) ??
      wardrobe.outfits.find((o) => [...o.garmentIds].sort().join('+') === key);
    const saved = wardrobe.saveOutfit({
      id: existing?.id,
      garmentIds: wornIds,
      placements: custom,
      source: existing && existing.id !== outfitId ? existing.source : 'manual',
    });
    tick('medium');
    showToast(existing ? 'Outfit aktualisiert' : 'Outfit gespeichert');
    return saved;
  };

  const worn = () => {
    if (wornIds.length === 0) return;
    useWardrobe.getState().logWear({ garmentIds: wornIds, outfitId });
    tick('medium');
    showToast('Für heute eingetragen');
  };

  const shuffle = () => {
    const studio = useStudio.getState();
    // Zufallsmix bleibt im gewählten Schranktyp; von Hand lässt sich alles kombinieren.
    const mixable = forWardrobe(garments, useWardrobe.getState().profile.wardrobeType);
    const next = shuffleFill(filled, mixable);
    if (selectionIds(next).length === wornIds.length) {
      // Alles belegt: komplett neu würfeln.
      studio.setSelection(shuffleFill({}, mixable));
    } else {
      studio.setSelection(next);
    }
    tick('light');
  };

  const resize = (factor: number) => {
    if (!activeGarment) return;
    const current = placements[activeGarment.id] ?? defaultPlacement(active, activeGarment.aspect, anchors, canvasAspect, `${activeGarment.subcategory} ${activeGarment.name}`);
    useStudio.getState().setPlacement(activeGarment.id, clampPlacement({ ...current, width: current.width * factor }));
  };

  const choosePhoto = async (source: PhotoSource) => {
    setPhotoMenu(false);
    try {
      const result = await pickMannequinPhoto(source, (stage) =>
        setPhotoBusy(
          stage === 'avatar'
            ? 'Dein persönliches Modell wird erstellt… (ca. 10–15 s)'
            : 'Foto wird vorbereitet…',
        ),
      );
      if (result.status === 'denied') showToast('Kein Zugriff auf die Kamera. Bitte in den Einstellungen erlauben.', 4000);
      else if (result.status === 'ok') {
        useStudio.setState({ placements: {} });
        showToast(
          result.avatar
            ? 'Dein persönliches Modell ist fertig. Outfits werden jetzt automatisch an dir anprobiert.'
            : result.avatarError
              ? `Modell konnte nicht erstellt werden (${result.avatarError}). Das Foto wird direkt verwendet.`
              : 'Foto übernommen. Für ein persönliches Modell im Profil einen Google-Schlüssel hinterlegen.',
          6000,
        );
      }
    } catch (error) {
      showToast(error instanceof Error && error.message ? error.message : 'Das Foto konnte nicht übernommen werden.', 4000);
    } finally {
      setPhotoBusy(null);
    }
  };

  const measureZones = () => {
    rootRef.current?.measureInWindow((x, y) => {
      if (Number.isFinite(x) && Number.isFinite(y)) rootOrigin.current = { x, y };
    });
    areaRef.current?.measureInWindow((x, y, width, height) => {
      if (Number.isFinite(x) && Number.isFinite(y)) dropZone.current = { x, y, width, height };
    });
  };

  const moveGhost = (absX: number, absY: number) => {
    ghostX.set(absX - rootOrigin.current.x - GHOST.width / 2);
    ghostY.set(absY - rootOrigin.current.y - GHOST.height * 0.8);
  };

  const onAreaLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - area.width) > 0.5 || Math.abs(height - area.height) > 0.5) setArea({ width, height });
    measureZones();
  };

  return (
    <Screen>
      <View ref={rootRef} style={styles.root} collapsable={false}>
        <StudioHeader
          right={
            <>
              <IconButton icon="shuffle-outline" label="Zufall: leere Plätze füllen" testID="studio-shuffle" onPress={shuffle} />
              <IconButton
                icon="trash-outline"
                label="Mannequin leeren"
                testID="studio-clear"
                onPress={() => useStudio.getState().clear()}
              />
            </>
          }
        />

        <View ref={areaRef} style={styles.area} onLayout={onAreaLayout} collapsable={false}>
          {canvas.width > 0 ? (
            <MannequinCanvas
              width={canvas.width}
              height={canvas.height}
              aspect={canvasAspect}
              anchors={anchors}
              mannequinUri={profile.mannequinUri}
              garments={onMannequin}
              onSwipe={swapActive}
            />
          ) : null}

          {/* Anprobe: das Outfit an der Person bzw. am Modell, automatisch erzeugt. Wischen geht durch. */}
          {tryOnOpen && studioAvailable && wornIds.length ? (
            <TryOnPanel garments={Object.values(onMannequin)} testID="studio-tryon" auto prefetch={nextCombination()} />
          ) : null}

          {activeList.length > 1 || (activeList.length === 1 && !activeGarment) ? (
            <>
              <IconButton
                icon="chevron-back"
                label={`Vorheriges Teil: ${CATEGORY_LABEL_SHORT[active]}`}
                testID="swipe-prev"
                style={[styles.chevron, { left: 0 }]}
                onPress={() => swapActive(-1)}
              />
              <IconButton
                icon="chevron-forward"
                label={`Nächstes Teil: ${CATEGORY_LABEL_SHORT[active]}`}
                testID="swipe-next"
                style={[styles.chevron, { right: 0 }]}
                onPress={() => swapActive(1)}
              />
            </>
          ) : null}

          <Pill
            icon={usePhoto ? 'person-outline' : 'camera-outline'}
            label="Eigenes Foto"
            testID="studio-photo"
            style={styles.topLeft}
            onPress={() => setPhotoMenu((v) => !v)}
          />
          <Pill
            icon="move-outline"
            label="Anpassen"
            testID="studio-adjust"
            selected={adjust}
            style={styles.topRight}
            onPress={() => useStudio.getState().setAdjust(!adjust)}
          />

          {photoMenu ? (
            <View style={styles.menu} testID="studio-photo-menu">
              <MenuRow icon="images-outline" label="Foto auswählen" testID="studio-photo-library" onPress={() => void choosePhoto('library')} />
              {Platform.OS !== 'web' ? (
                <MenuRow icon="camera-outline" label="Foto aufnehmen" testID="studio-photo-camera" onPress={() => void choosePhoto('camera')} />
              ) : null}
              {usePhoto ? (
                <MenuRow
                  icon="close-outline"
                  label="Foto entfernen"
                  testID="studio-photo-remove"
                  onPress={() => {
                    setPhotoMenu(false);
                    removeMannequinPhoto();
                    useStudio.setState({ placements: {} });
                  }}
                />
              ) : null}
            </View>
          ) : null}

          {photoBusy ? (
            <View style={styles.busy} testID="studio-photo-busy">
              <ActivityIndicator color={colors.text} />
              <Txt variant="small" center>
                {photoBusy}
              </Txt>
            </View>
          ) : null}

          {toast ? (
            <View style={styles.toast} pointerEvents="none" testID="studio-toast" accessibilityLiveRegion="polite">
              <Txt variant="small" center style={{ color: colors.onAccent }}>
                {toast}
              </Txt>
            </View>
          ) : null}
        </View>

        <View style={styles.status}>
          {adjust ? (
            activeGarment ? (
              <>
                <Txt variant="caption" numberOfLines={1} style={styles.statusText}>
                  Ziehen zum Verschieben, mit zwei Fingern skalieren
                </Txt>
                <IconButton icon="remove" size={18} label="Kleiner" testID="studio-smaller" style={styles.square} onPress={() => resize(1 / 1.06)} />
                <IconButton icon="add" size={18} label="Größer" testID="studio-bigger" style={styles.square} onPress={() => resize(1.06)} />
                <Pressable
                  testID="studio-reset"
                  accessibilityRole="button"
                  accessibilityLabel="Platzierung zurücksetzen"
                  disabled={!placements[activeGarment.id]}
                  onPress={() => useStudio.getState().resetPlacement(activeGarment.id)}
                  style={[styles.textButton, !placements[activeGarment.id] && { opacity: 0.35 }]}>
                  <Txt variant="label">Zurücksetzen</Txt>
                </Pressable>
              </>
            ) : (
              <Txt variant="caption" numberOfLines={1} style={styles.statusText}>
                Tippe ein Teil auf dem Mannequin an, um es anzupassen.
              </Txt>
            )
          ) : activeGarment ? (
            <>
              <Txt variant="label" testID="studio-position" style={{ color: colors.textMuted }}>
                {activeIndex + 1} / {activeList.length}
              </Txt>
              <Txt variant="small" numberOfLines={1} style={styles.statusText} testID="studio-active-name">
                {activeGarment.name}
              </Txt>
              <IconButton
                icon="close"
                size={18}
                label={`${activeGarment.name} vom Mannequin nehmen`}
                testID="studio-remove"
                style={styles.square}
                onPress={() => useStudio.getState().remove(active)}
              />
            </>
          ) : (
            <Txt variant="caption" numberOfLines={1} style={styles.statusText}>
              {activeList.length ? 'Direkt am Körper wischen: Oberteil, Hose oder Schuhe wechseln' : ' '}
            </Txt>
          )}
        </View>

        <CategoryTray
          active={active}
          garments={activeList}
          counts={counts}
          selectedId={activeGarment?.id}
          filled={filled}
          onSelectCategory={(c) => useStudio.getState().setActive(c)}
          onPick={pick}
          onDragStart={(garment, x, y) => {
            measureZones();
            moveGhost(x, y);
            setDragGarment(garment);
            tick('medium');
          }}
          onDragMove={moveGhost}
          onDragEnd={(garment, x, y, cancelled) => {
            setDragGarment(null);
            const zone = dropZone.current;
            const inside = x >= zone.x && x <= zone.x + zone.width && y >= zone.y && y <= zone.y + zone.height;
            if (!cancelled && inside) pick(garment);
          }}
        />

        <View style={styles.actions}>
          <Button
            label="Speichern"
            variant="secondary"
            testID="studio-save"
            disabled={wornIds.length === 0}
            onPress={save}
            style={styles.action}
          />
          <Button
            label={tryOnOpen && studioAvailable ? 'Teile' : 'Anprobe'}
            variant="secondary"
            testID="studio-tryon-toggle"
            disabled={wornIds.length === 0 || !studioAvailable}
            onPress={() => setTryOnOpen((v) => !v)}
            style={styles.action}
          />
          <Button label="Heute getragen" testID="studio-worn" disabled={wornIds.length === 0} onPress={worn} style={styles.actionWide} />
        </View>

        {dragGarment ? (
          <Animated.View pointerEvents="none" style={[styles.ghost, ghostStyle]} testID="studio-drag-ghost">
            <GarmentImage garment={dragGarment} background="transparent" padding={0} aspect={null} style={styles.ghostImage} />
          </Animated.View>
        ) : null}
      </View>
    </Screen>
  );
}

function StudioHeader({ right }: { right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
        Outfit-Studio
      </Txt>
      {right}
    </View>
  );
}

function Pill({
  icon,
  label,
  selected,
  onPress,
  testID,
  style,
}: {
  icon: IconName;
  label: string;
  selected?: boolean;
  onPress: () => void;
  testID: string;
  style?: object;
}) {
  const fg = selected ? colors.onAccent : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, selected && styles.pillSelected, pressed && { opacity: 0.7 }, style]}>
      <Ionicons name={icon} size={13} color={fg} />
      <Txt variant="label" style={{ color: fg, fontSize: 10, letterSpacing: 1 }}>
        {label}
      </Txt>
    </Pressable>
  );
}

function MenuRow({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && { backgroundColor: colors.tile }]}>
      <Ionicons name={icon} size={18} color={colors.text} />
      <Txt variant="small">{label}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
  },
  area: { flex: 1, minHeight: 120, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tile, overflow: 'hidden' },
  chevron: { position: 'absolute', top: '50%', marginTop: -22, width: SIDE, height: SIDE },
  topLeft: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  topRight: { position: 'absolute', top: spacing.sm, right: spacing.sm },
  pill: {
    minHeight: 30,
    paddingHorizontal: spacing.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  pillSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  menu: {
    position: 'absolute',
    top: spacing.sm + 36,
    left: spacing.sm,
    minWidth: 200,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  menuRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  busy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(245,244,241,0.85)',
    padding: spacing.xl,
  },
  toast: {
    position: 'absolute',
    bottom: spacing.md,
    left: spacing.lg,
    right: spacing.lg,
    alignSelf: 'center',
    backgroundColor: colors.accent,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
  },
  status: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
  },
  statusText: { flex: 1 },
  square: { width: 40, height: 40, borderRadius: radius.sm },
  textButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.sm },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  action: { flex: 1, minHeight: 44, paddingHorizontal: spacing.sm },
  actionWide: { flex: 1.3, minHeight: 44, paddingHorizontal: spacing.sm },
  ghost: { position: 'absolute', left: 0, top: 0, width: GHOST.width, height: GHOST.height, opacity: 0.92 },
  ghostImage: { width: '100%', height: '100%' },
});

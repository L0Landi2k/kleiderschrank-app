import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { AiBadge } from '@/components/consent/AiBadge';
import { BodyPhotoConsent } from '@/components/consent/BodyPhotoConsent';
import { GarmentImage } from '@/components/GarmentImage';
import { Button, EmptyState, Header, IconButton, Screen, TextLink, Txt, type IconName } from '@/components/ui';
import { forWardrobe } from '@/domain/gender';
import { CATEGORIES, type Category, type Garment } from '@/domain/types';
import { autoScene, DEFAULT_SCENE, SCENES, stageLayout } from '@/domain/studioScene';
import { t } from '@/i18n';
import { describeStudioError, isStudioAvailable } from '@/services/studio';
import { useTrackSeen } from '@/services/metrics';
import {
  canMark,
  enqueueFit,
  ensureBackBase,
  fitError,
  isBackBaseRunning,
  fitPending,
  hasFit,
  isFitQueued,
  layerFor,
  resumeFits,
  retryFit,
  showsFromBehind,
  studioBackBase,
  studioBase,
  useFitQueue,
} from '@/services/studio/fit';
import { useModelCut, usePhotoCut } from '@/services/studio/stage';
import { hasBodyPhotoConsent } from '@/store/consent';
import { useSettings } from '@/store/settings';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, MAX_CONTENT_WIDTH, radius, shadow, sizes, spacing, stage, studioSizes, tones } from '@/theme';

import { CategoryTray } from './CategoryTray';
import { tick } from './haptics';
import {
  anchorsForContain,
  canvasAspectFor,
  clampPlacement,
  cycle,
  DEFAULT_ANCHORS,
  defaultPlacement,
  fitCanvas,
  selectionFromIds,
  selectionIds,
  shuffleFill,
  wornWhileFitting,
} from './layout';
import { ConnectionNotice, useConnectionNotice } from '@/components/network/ConnectionNotice';
import { TryOnPanel, useTryOnPending } from '@/components/outfit/TryOnPanel';
import { isSkirt, stylingPlan } from '@/domain/styling';

import { FittedCanvas } from './FittedCanvas';
import { LookDone } from './LookDone';
import { MannequinCanvas } from './MannequinCanvas';
import { pickBackPhoto, pickMannequinPhoto, removeMannequinPhoto, type PhotoSource } from './mannequinPhoto';
import { ModelPicker, type ModelAction } from './ModelPicker';
import { ScenePicker } from './ScenePicker';
import { StageRail } from './StageRail';
import { useStudio } from './studioStore';
import { FloorShadow, shadeOf, StageBackdrop } from './StudioStage';

/** So viele Teile links und rechts des getragenen werden vorab geladen und angepasst. */
const NEIGHBOR_PREFIT = 3;
/** Erst anpassen, wenn die Auswahl so lange stehen bleibt (ms). */
const PREFIT_DELAY_MS = 1200;

/** Nachbarn im Kreis: erst ±1, dann ±2 … (nächste zuerst), ohne Doppelte und ohne das Teil selbst. */
function neighborsOf<T extends { id: string }>(list: T[], at: number, reach: number): T[] {
  const out: T[] = [];
  for (let d = 1; d <= reach; d++) {
    for (const dir of [1, -1]) {
      const g = list[(((at + dir * d) % list.length) + list.length) % list.length];
      if (g && g.id !== list[at]?.id && !out.includes(g)) out.push(g);
    }
  }
  return out;
}

/** Ausgewählte Teile je Kategorie (gelöschte und verschobene fallen weg). */
function garmentsOf(garments: Garment[], selection: Partial<Record<Category, string>>): Partial<Record<Category, Garment>> {
  const out: Partial<Record<Category, Garment>> = {};
  for (const category of CATEGORIES) {
    const g = selection[category] ? garments.find((x) => x.id === selection[category]) : undefined;
    if (g && g.category === category) out[category] = g;
  }
  return out;
}

/** Lage des Körpers, bis das freigestellte Modell da ist. */
const STANDARD_BOX = [0.28, 0.06, 0.72, 0.945] as const;
/** Darunter reicht die Höhe nicht für Modell und beide Reihen. */
const TIGHT_HEIGHT = 700;
const GHOST = { width: 84, height: 112 } as const;

export function StudioScreen() {
  useTrackSeen('studio_open');
  const hydrated = useWardrobe((s) => s.hydrated);
  const garments = useActiveGarments();
  const profile = useWardrobe((s) => s.profile);

  const selection = useStudio((s) => s.selection);
  const active = useStudio((s) => s.active);
  const adjust = useStudio((s) => s.adjust);
  const placements = useStudio((s) => s.placements);
  const outfitId = useStudio((s) => s.outfitId);
  const view = useStudio((s) => s.view);
  const canUndo = useStudio((s) => s.past.length > 0);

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
  // Körperfoto: erst eigene Einwilligung einholen, dann mit der gewählten Quelle weiter.
  const [bodyAsk, setBodyAsk] = useState<PhotoSource | null>(null);
  const [dragGarment, setDragGarment] = useState<Garment | null>(null);
  /**
   * „Anprobe“: fotorealistische Anprobe des ganzen Outfits über den Ebenen (kostet eine Anprobe,
   * fertige Bilder kommen aus dem Speicher). Standard sind die angepassten Ebenen: sofort und kostenlos.
   */
  const [photoLook, setPhotoLook] = useState(false);
  /** Foto der Anprobe (`TryOnPanel` meldet es, gezeigt wird es auf der Bühne). */
  const [photoUri, setPhotoUri] = useState<string>();
  /** Zusammengelegtes Outfit aus den Ebenen (für das Abschluss-Bild). */
  const [lookUri, setLookUri] = useState<string>();
  const [scenePicking, setScenePicking] = useState(false);
  /** Kleinstes Handy: Teile-Reihe erst beim Tipp auf einen Platz, damit das Modell groß bleibt. */
  const [trayOpen, setTrayOpen] = useState(false);
  const [moreMenu, setMoreMenu] = useState(false);
  const [done, setDone] = useState(false);
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const tight = windowHeight < TIGHT_HEIGHT;
  const focused = useIsFocused();
  useSettings((s) => s.geminiKey);
  const studioAvailable = isStudioAvailable();
  /** Angepasste Ebenen brauchen die Bild-KI (einmal je Teil); ohne sie die einfachen Ebenen. */
  const fittedMode = studioAvailable;
  /**
   * Rückansicht: Modell von hinten, Teile mit ihrer Rückseite. Nur angeboten, wenn ein getragenes Teil ein eigenes
   * Foto der Rückseite hat (Backprint, Andreas 13.12.2026): Von hinten kostet jedes Teil einmal eine Anpassung, und ohne
   * Rückseitenfoto sieht man dort nichts Neues.
   */
  const backAvailable = garments.some((g) => selection[g.category] === g.id && !!g.back && showsFromBehind(g));
  const side = fittedMode && backAvailable && view === 'back' ? 'back' : 'front';
  const frontBase = studioBase(profile);
  const backBase = studioBackBase(profile);
  const base = side === 'back' ? backBase : frontBase;
  const [backBusy, setBackBusy] = useState<string | null>(null);
  /** Frage nach dem Foto von hinten: 'new' = Rückansicht fehlt noch, 'replace' = vorhandene ersetzen. */
  const [backAsk, setBackAsk] = useState<'new' | 'replace' | null>(null);
  const fitQueue = useFitQueue();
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

  // Bilder der Nachbarn vorladen, damit beim Wischen nichts nachlädt (flüssig wie im Spiel).
  const activeCategory = useStudio((s) => s.active);
  useEffect(() => {
    const list = garments.filter((g) => g.category === activeCategory);
    if (list.length < 2) return;
    const at = Math.max(0, list.findIndex((g) => g.id === selection[activeCategory]));
    const near = neighborsOf(list, at, NEIGHBOR_PREFIT)
      .flatMap((g) => [g.imageUri, g.fitted?.uri])
      .filter((u): u is string => !!u);
    Image.prefetch([...new Set(near)]).catch(() => undefined);
  }, [garments, activeCategory, selection]);

  // Nachbarn ohne Ebene vorab anpassen (je 3 links und rechts), sobald die Auswahl kurz stehen bleibt: Wer
  // weiterwischt, sieht sie dann ohne Wartezeit. Kostet nichts extra, denn jedes Teil wird ohnehin genau einmal
  // angepasst; schnelles Durchwischen löst nichts aus. Demo-Teile nur direkt am Modell (Kosten neuer Konten).
  const activeSelected = selection[activeCategory] ?? '';
  useEffect(() => {
    if (!hydrated || !fittedMode || side !== 'front') return;
    const timer = setTimeout(() => {
      const list = garments.filter((g) => g.category === activeCategory);
      const at = list.findIndex((g) => g.id === activeSelected);
      if (at < 0 || list.length < 2) return;
      const key = studioBase().key;
      const queue = useFitQueue.getState();
      const ids = neighborsOf(list, at, NEIGHBOR_PREFIT)
        .filter((g) => !g.demo && !hasFit(g, key) && !fitError(g) && !g.studioPending && !isFitQueued(queue, g.id))
        .map((g) => g.id);
      if (ids.length) enqueueFit(ids);
    }, PREFIT_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, fittedMode, side, activeCategory, activeSelected, frontBase.key]);

  // Neues Basisbild (eigenes Modell) oder App-Start: fehlende Ebenen im Hintergrund anpassen.
  useEffect(() => {
    if (hydrated && fittedMode) resumeFits();
  }, [hydrated, fittedMode, frontBase.key]);

  // Rückansicht des persönlichen Modells fehlt noch: erst fragen, ob ein Foto von hinten dazukommt
  // (deutlich genauer als die geschätzte Rückseite). Erzeugt wird erst nach der Wahl.
  const needsBackBase = side === 'back' && !backBase;
  useEffect(() => {
    if (hydrated && needsBackBase && !backBusy && !isBackBaseRunning()) setBackAsk((v) => v ?? 'new');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, needsBackBase]);

  /**
   * Rückansicht erzeugen. Die Anzeige hängt nicht am Effekt-Lebenszyklus: Früher lief das im Effekt,
   * dessen Aufräumen beim Fertigwerden zuerst kam und das Ausblenden des Ladehinweises verhinderte.
   */
  const createBack = async (backPhoto?: { base64: string; mime: string }, replace = false) => {
    setBackAsk(null);
    setBackBusy(
      backPhoto
        ? t('Dein Modell wird mit deinem Foto von hinten erstellt… (einmalig, ca. 15 s)')
        : t('Dein Modell wird von hinten erstellt… (einmalig, ca. 15 s)'),
    );
    try {
      await ensureBackBase({ backPhoto, replace });
      useStudio.getState().setView('back');
    } catch (e) {
      if (!studioBackBase()) useStudio.getState().setView('front');
      showToast(t('Rückansicht nicht möglich: {error}', { error: describeStudioError(e) }), 4500);
    } finally {
      setBackBusy(null);
    }
  };

  const chooseBackPhoto = async (source: PhotoSource) => {
    const replace = backAsk === 'replace';
    try {
      const picked = await pickBackPhoto(source);
      if (picked.status === 'denied') showToast(t('Kein Zugriff auf die Kamera. Bitte in den Einstellungen erlauben.'), 4000);
      if (picked.status !== 'ok') return;
      await createBack(picked.photo, replace);
    } catch (error) {
      setBackAsk(null);
      showToast(error instanceof Error && error.message ? error.message : t('Das Foto konnte nicht übernommen werden.'), 4000);
    }
  };

  const cancelBackAsk = () => {
    setBackAsk(null);
    if (!studioBackBase()) useStudio.getState().setView('front');
  };

  // Getragene Teile ohne Ebene zuerst anpassen (Rückansicht nur auf Abruf, also nur getragene Teile).
  const wornKey = CATEGORIES.map((c) => selection[c] ?? '').join('|');
  useEffect(() => {
    if (!hydrated || !fittedMode || !base) return;
    const missing = CATEGORIES.map((c) => garments.find((g) => g.id === selection[c]))
      .filter((g): g is Garment => !!g && (side === 'front' || showsFromBehind(g)))
      .filter((g) => !hasFit(g, base.key, side) && !fitError(g, side) && !g.studioPending)
      .map((g) => g.id);
    if (missing.length) enqueueFit(missing, { front: true, side });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, fittedMode, wornKey, base?.key, side]);

  const showToast = (text: string, ms = 2200) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(text);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  };

  // Alle Hooks vor den frühen Rückgaben (sonst Absturz, wenn der Schrank erst später geladen oder befüllt wird).
  const tuckChoice = useStudio((s) => s.tuck);

  // Teil getauscht, Ebene fehlt noch: Das Modell behält das bisherige Teil an, bis das neue fertig ist.
  const shownIds = useStudio((s) => s.shown);
  const selected = garmentsOf(garments, selection);
  // Rückansicht: Solange die Rückseiten noch angepasst werden, bleibt die Vorderansicht stehen.
  const backWaiting =
    side === 'back' &&
    (!backBase ||
      Object.values(selected).some((g) => showsFromBehind(g) && !hasFit(g, backBase.key, 'back') && (!fitError(g, 'back') || isFitQueued(fitQueue, g.id, 'back'))));
  const shownSide = backWaiting ? 'front' : side;
  // Abgebrochen (keine Verbindung): Der Umschalter zeigt, was wirklich zu sehen ist. „Erneut“ oder „Hinten“ versucht es noch einmal.
  const backStalled = backWaiting && !!backBase && !!fitQueue.stopped;
  const switchSide = backStalled ? 'front' : side;
  const shownBase = shownSide === 'back' ? (backBase ?? frontBase) : frontBase;
  const wearable = shownSide === 'back' ? Object.fromEntries(Object.entries(selected).filter(([, g]) => showsFromBehind(g))) : selected;
  const display = wornWhileFitting(garmentsOf(garments, shownIds), wearable, (g) => hasFit(g, shownBase.key, shownSide));
  const offline = useConnectionNotice() === 'offline';
  const cut = useModelCut(shownBase, hydrated && fittedMode);
  const photoCut = usePhotoCut(photoUri, cut, shownBase.aspect);
  // Ältere Ebenen am Modell einmal kostenlos neu freistellen, damit vor der Kulisse keine hellen Ränder bleiben.
  const markKey = cut ? Object.values(display).filter((g) => canMark(g, shownBase.key, shownSide)).map((g) => g.id).join('|') : '';
  useEffect(() => {
    if (markKey) enqueueFit(markKey.split('|'), { side: shownSide });
  }, [markKey, shownSide]);
  // Hooks gehören vor die frühen Rückgaben: Läuft für diese Auswahl gerade eine Anprobe?
  const photoPending = useTryOnPending(Object.values(selected), { tuck: tuckChoice && tuckChoice.top === selected.tops?.id ? tuckChoice.value : undefined });
  const displayKey = CATEGORIES.map((c) => display[c]?.id ?? '').join('|');
  useEffect(() => {
    if (!hydrated || !fittedMode) return;
    useStudio.getState().setShown(Object.fromEntries(Object.entries(display).map(([c, g]) => [c, g.id])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, fittedMode, displayKey]);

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
        <Header title={t('Studio')} />
        <EmptyState
          icon="body-outline"
          title={t('Dein Outfit-Studio')}
          text={t('Sobald Teile im Kleiderschrank sind, kannst du hier Outfits auf dem Mannequin zusammenstellen.')}
          action={<Button label={t('Teile hinzufügen')} icon="add" testID="studio-add" onPress={() => router.push('/add')} />}
        />
      </Screen>
    );
  }

  const byCategory = (category: Category) => garments.filter((g) => g.category === category);
  const onMannequin = selected;
  const filled = Object.fromEntries(Object.entries(onMannequin).map(([c, g]) => [c, g.id])) as Partial<Record<Category, string>>;
  const wornIds = selectionIds(filled);
  const activeList = byCategory(active);
  const activeGarment = onMannequin[active];

  const usePhoto = !!profile.mannequinUri;
  const canvasAspect = fittedMode ? shownBase.aspect : canvasAspectFor(usePhoto ? profile.mannequinAspect : undefined);
  // Das Foto liegt vollständig in der Canvas (nichts abgeschnitten), die Körperpunkte werden mit eingepasst.
  const anchors = usePhoto
    ? anchorsForContain(profile.anchors ?? DEFAULT_ANCHORS, profile.mannequinAspect ?? canvasAspect, canvasAspect)
    : DEFAULT_ANCHORS;
  const headroom = insets.top + studioSizes.header + spacing.lg;
  const footroom = studioSizes.sheetOverlap + spacing.xl;
  // Kulisse: gewählte oder passende. Ohne freigestelltes Modell bleibt der ruhige graue Grund.
  const sceneChoice = profile.studioScene ?? DEFAULT_SCENE;
  const auto = autoScene(Object.values(selected), new Date().getHours());
  const sceneId = sceneChoice === 'auto' ? auto.id : sceneChoice;
  const onStage = fittedMode && cut !== null;
  const spec = SCENES[sceneId];
  const layout = stageLayout({ width: area.width, height: area.height, headroom, footroom }, spec, cut?.box ?? STANDARD_BOX, canvasAspect);
  const plain = fitCanvas(area.width, area.height - headroom - footroom, canvasAspect);
  const frame = onStage ? layout.model : { left: (area.width - plain.width) / 2, top: headroom + (area.height - headroom - footroom - plain.height) / 2, ...plain };
  const canvas = { width: frame.width, height: frame.height };
  // Tablet: Die Bühne füllt die Breite, die Knöpfe bleiben in der Inhaltsspalte.
  const controlsInset = Math.max(0, (area.width - MAX_CONTENT_WIDTH) / 2);
  const dark = onStage && !!spec.dark;

  // Nachbarn in der aktiven Kategorie: schauen beim Wischen schon herein.
  const neighbor = (dir: 1 | -1) => {
    if (activeList.length < 2 || !activeGarment) return undefined;
    const g = cycle(activeList, activeGarment.id, dir);
    return g && g.id !== activeGarment.id ? g : undefined;
  };
  const neighbors = { next: neighbor(1), prev: activeList.length > 2 ? neighbor(-1) : undefined };

  const wornGarments = Object.values(onMannequin);
  // Tragweise: Hemd rein oder raus nach Förmlichkeit; eigene Wahl gilt für das Oberteil, auch wenn die Hose wechselt.
  const tuckOf = (top?: Garment) => (tuckChoice && tuckChoice.top === top?.id ? tuckChoice.value : undefined);
  const styling = { tuck: tuckOf(onMannequin.tops) };
  const tuck = stylingPlan(wornGarments, styling).tuck;
  const shownTuck = stylingPlan(Object.values(display), { tuck: tuckOf(display.tops) }).tuck;
  // Von hinten: Schmuck bleibt weg.
  const onCanvas: Partial<Record<Category, Garment>> =
    side === 'back' ? Object.fromEntries(Object.entries(onMannequin).filter(([, g]) => showsFromBehind(g))) : onMannequin;
  // Getragene Teile, deren Ebene noch fehlt (wird gerade angepasst oder ist fehlgeschlagen).
  const unfitted = fittedMode && base ? Object.values(onCanvas).filter((g) => !hasFit(g, base.key, side)) : [];
  const failed = unfitted.find((g) => fitError(g, side) && !isFitQueued(fitQueue, g.id, side));
  // Angehaltene Warteschlange (keine Verbindung, Kontingent): Der Vermerk am Teil allein heißt nicht, dass etwas läuft.
  const fitting = unfitted.find((g) => isFitQueued(fitQueue, g.id, side) || (!fitQueue.stopped && fitPending(g, side)) || g.studioPending);
  const resumeUnfitted = () => (side === 'back' ? enqueueFit(unfitted.map((g) => g.id), { front: true, side }) : resumeFits(unfitted.map((g) => g.id)));
  // Ein Teil ließ sich nicht sauber anpassen: lieber die fotorealistische Anprobe zeigen als eine kaputte Ebene.
  // Die Anprobe gibt es nur von vorn.
  const dressed = studioAvailable && side === 'front' && wornIds.length > 0 && (photoLook || !!failed);
  // Foto erst zeigen, wenn es ebenfalls freigestellt ist; geht das nicht, im Ganzen über der Bühne.
  const photoOnStage = dressed && photoUri && typeof photoCut === 'string' ? photoCut : undefined;
  const photoPlain = dressed && photoUri && photoCut === null ? photoUri : undefined;
  const finished = photoOnStage ?? (dressed && photoUri ? undefined : lookUri);
  const showHint = !profile.studioHintSeen && wornIds.length > 0 && activeList.length > 1 && !!activeGarment && !dressed && !scenePicking && !photoMenu && !moreMenu;
  const hintSeen = () => {
    if (!profile.studioHintSeen) useWardrobe.getState().setProfile({ studioHintSeen: true });
  };

  const swapActive = (dir: 1 | -1, fromX = 0): boolean => {
    const studio = useStudio.getState();
    const list = byCategory(studio.active);
    const next = cycle(list, studio.selection[studio.active], dir);
    if (!next || next.id === studio.selection[studio.active]) return false;
    studio.put(next, dir, fromX);
    hintSeen();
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
    if (finished && cut) setDone(true);
    else showToast(existing ? t('Outfit aktualisiert') : t('Outfit gespeichert'));
    return saved;
  };

  const worn = () => {
    if (wornIds.length === 0) return;
    useWardrobe.getState().logWear({ garmentIds: wornIds, outfitId });
    tick('medium');
    showToast(t('Für heute eingetragen'));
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
    if (!hasBodyPhotoConsent()) {
      setBodyAsk(source);
      return;
    }
    try {
      const result = await pickMannequinPhoto(source, (stage) =>
        setPhotoBusy(
          stage === 'avatar'
            ? t('Dein persönliches Modell wird erstellt… (ca. 10–15 s)')
            : t('Foto wird vorbereitet…'),
        ),
      );
      if (result.status === 'denied') showToast(t('Kein Zugriff auf die Kamera. Bitte in den Einstellungen erlauben.'), 4000);
      else if (result.status === 'ok') {
        useStudio.setState({ placements: {} });
        showToast(
          result.avatar
            ? t('Dein persönliches Modell ist fertig. Deine Teile werden jetzt einmalig daran angepasst.')
            : result.avatarError
              ? t('Modell konnte nicht erstellt werden ({error}). Das Foto wird direkt verwendet.', { error: result.avatarError })
              : t('Foto übernommen. Für ein persönliches Modell im Profil einen Google-Schlüssel hinterlegen.'),
          6000,
        );
      }
    } catch (error) {
      showToast(error instanceof Error && error.message ? error.message : t('Das Foto konnte nicht übernommen werden.'), 4000);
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

  const modelActions: ModelAction[] = [
    { icon: 'images-outline', label: t('Foto auswählen'), testID: 'studio-photo-library', onPress: () => void choosePhoto('library') },
    ...(Platform.OS !== 'web' ? [{ icon: 'camera-outline' as const, label: t('Foto aufnehmen'), testID: 'studio-photo-camera', onPress: () => void choosePhoto('camera') }] : []),
    ...(profile.avatarUri && fittedMode
      ? [
          {
            icon: 'sync-outline' as const,
            label: t('Foto von hinten ergänzen'),
            testID: 'studio-photo-back',
            onPress: () => {
              setPhotoMenu(false);
              setBackAsk('replace');
            },
          },
        ]
      : []),
    ...(usePhoto
      ? [
          {
            icon: 'close-outline' as const,
            label: t('Foto entfernen'),
            testID: 'studio-photo-remove',
            onPress: () => {
              setPhotoMenu(false);
              removeMannequinPhoto();
              useStudio.setState({ placements: {} });
            },
          },
        ]
      : []),
  ];

  return (
    <View ref={rootRef} style={styles.root} collapsable={false}>
      {focused ? <StatusBar style={dark ? 'light' : 'dark'} /> : null}
      <View ref={areaRef} style={styles.area} onLayout={onAreaLayout} collapsable={false}>
        {area.width > 0 && onStage ? (
          <>
            <StageBackdrop scene={sceneId} layout={layout} />
            <FloorShadow layout={layout} spec={spec} />
          </>
        ) : null}
        {canvas.width > 0 && !(onStage && !cut) ? (
          <View style={[styles.frame, frame, !!photoOnStage && { opacity: 0 }]}>
            {fittedMode ? (
              <FittedCanvas
                width={canvas.width}
                height={canvas.height}
                base={shownBase}
                garments={display}
                layerOf={(g) => (hasFit(g, shownBase.key, shownSide) ? layerFor(g, shownSide) : undefined)}
                onSwipe={swapActive}
                neighbors={neighbors}
                tuck={shownTuck}
                model={cut}
                shade={onStage ? shadeOf(spec) : undefined}
                onLook={setLookUri}
              />
            ) : (
              <MannequinCanvas
                width={canvas.width}
                height={canvas.height}
                aspect={canvasAspect}
                anchors={anchors}
                mannequinUri={profile.mannequinUri}
                garments={onMannequin}
                onSwipe={swapActive}
                neighbors={neighbors}
              />
            )}
          </View>
        ) : null}
        {photoOnStage ? (
          <Image source={{ uri: photoOnStage }} style={[styles.frame, frame]} contentFit="fill" transition={200} pointerEvents="none" testID="studio-tryon-photo" accessibilityLabel={t('Outfit angezogen')} />
        ) : null}
        {photoOnStage && shadeOf(spec) ? (
          <Image source={{ uri: photoOnStage }} tintColor={shadeOf(spec)!.color} style={[styles.frame, frame, { opacity: shadeOf(spec)!.opacity }]} contentFit="fill" pointerEvents="none" />
        ) : null}
        {photoPlain ? (
          <Image source={{ uri: photoPlain }} style={[StyleSheet.absoluteFill, styles.plainPhoto]} contentFit="contain" transition={200} pointerEvents="none" testID="studio-tryon-photo" accessibilityLabel={t('Outfit angezogen')} />
        ) : null}

        {/* Alles unterhalb liegt zwischen Kopfzeile und Blatt. */}
        <View style={[styles.controls, { top: insets.top, bottom: studioSizes.sheetOverlap, left: controlsInset, right: controlsInset }]} pointerEvents="box-none">
          {dressed ? <TryOnPanel garments={wornGarments} styling={styling} testID="studio-tryon" overlay autoStart onPhoto={setPhotoUri} style={{ top: studioSizes.header + spacing.lg + (backAvailable ? sizes.icon : 0) }} /> : null}

          <View style={styles.header} pointerEvents="box-none">
            <Txt variant="headline" style={[styles.headline, dark && { color: stage.onDark }]} numberOfLines={1}>
              {t('Studio')}
            </Txt>
            <View style={styles.headerBar}>
              <HeaderButton icon="arrow-undo-outline" caption={t('Rückgängig')} label={t('Rückgängig')} testID="studio-undo" disabled={!canUndo} onPress={() => useStudio.getState().undo()} />
              <HeaderButton icon="shuffle-outline" caption={t('Mischen')} label={t('Zufall: leere Plätze füllen')} testID="studio-shuffle" onPress={shuffle} />
              <HeaderButton icon="ellipsis-horizontal" caption={t('Optionen')} label={t('Optionen')} testID="studio-more" onPress={() => setMoreMenu((v) => !v)} />
            </View>
          </View>
          {fittedMode && backAvailable ? (
            <ViewSwitch
              side={switchSide}
              loading={backWaiting && !backStalled}
              style={styles.viewSwitchPlace}
              onChange={(next) => {
                if (next === switchSide) return;
                if (next === side) {
                  resumeUnfitted();
                  tick('light');
                  return;
                }
                setPhotoMenu(false);
                setPhotoLook(false);
                useStudio.getState().setView(next);
                tick('light');
              }}
            />
          ) : null}

          {!dressed && unfitted.length ? (
            <FitStatus
              text={
                failed
                  ? `${failed.name}: ${fitError(failed, side)}`
                  : fitQueue.stopped && !fitting
                    ? fitQueue.stopped
                    : t('Wird angepasst…')
              }
              busy={!failed && !(fitQueue.stopped && !fitting)}
              onRetry={failed ? () => retryFit(failed.id, side) : fitQueue.stopped && !fitting ? resumeUnfitted : undefined}
            />
          ) : null}

          <StageRail
            style={styles.rail}
            scene={
              onStage
                ? {
                    open: scenePicking,
                    onPress: () => {
                      setPhotoMenu(false);
                      setMoreMenu(false);
                      setScenePicking((v) => !v);
                    },
                  }
                : undefined
            }
            modelOpen={photoMenu}
            onModel={() => {
              setMoreMenu(false);
              setScenePicking(false);
              setPhotoMenu((v) => !v);
            }}
          />

          {/* Vorschau und Foto klar unterscheiden: Das Foto trägt „KI-generiert“, die Ebenen „Vorschau“. */}
          {fittedMode && !dressed ? (
            <View style={styles.tags} pointerEvents="box-none">
              {wornIds.length > 0 && unfitted.length === 0 && !toast && !showHint ? (
                <View style={styles.previewTag} testID="studio-preview-tag">
                  <Txt variant="caption">{t('Vorschau')}</Txt>
                </View>
              ) : null}
              {profile.avatarUri ? <AiBadge kind="model" testID="studio-ai" /> : null}
            </View>
          ) : null}

          {showHint ? (
            <View style={styles.hint} testID="studio-swipe-hint">
              <Ionicons name="swap-horizontal" size={iconSize.md} color={tones.tryOn.ink} />
              <Txt variant="small" style={{ flex: 1 }}>
                {t('Wisch übers Modell und du siehst das nächste Teil.')}
              </Txt>
              <TextLink label={t('Alles klar')} testID="studio-hint-ok" onPress={hintSeen} />
            </View>
          ) : null}

          {moreMenu ? (
            <View style={[styles.menu, styles.menuTop]} testID="studio-more-menu">
              <MenuRow
                icon="bag-handle-outline"
                label={t('Aus dem Shop anprobieren')}
                testID="studio-shop"
                onPress={() => {
                  setMoreMenu(false);
                  router.push('/shop' as never);
                }}
              />
              <MenuRow
                icon="trash-outline"
                label={t('Alles ausziehen')}
                testID="studio-clear"
                onPress={() => {
                  setMoreMenu(false);
                  useStudio.getState().clear();
                }}
              />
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

          <BodyPhotoConsent
            visible={bodyAsk != null}
            onDone={(accepted) => {
              const source = bodyAsk;
              setBodyAsk(null);
              if (accepted && source) void choosePhoto(source);
            }}
          />
          {backAsk && !backBusy ? (
            <View style={styles.busy} testID="studio-back-ask">
              <View style={styles.askCard}>
                <Ionicons name="body-outline" size={28} color={colors.text} />
                <Txt variant="title" center>
                  {t('Rückansicht deines Modells')}
                </Txt>
                <Txt variant="small" center muted>
                  {t(
                    'Für eine genaue Rückansicht brauchen wir ein Ganzkörperfoto von dir von hinten: gerade stehen, Arme leicht vom Körper, eng anliegende Kleidung, Haare wie üblich. Das Foto wird nur einmal verwendet und nicht gespeichert.',
                  )}
                </Txt>
                {Platform.OS !== 'web' ? (
                  <Button label={t('Foto von hinten aufnehmen')} icon="camera-outline" testID="studio-back-camera" onPress={() => void chooseBackPhoto('camera')} />
                ) : null}
                <Button
                  label={t('Foto von hinten auswählen')}
                  icon="images-outline"
                  variant={Platform.OS !== 'web' ? 'secondary' : undefined}
                  testID="studio-back-library"
                  onPress={() => void chooseBackPhoto('library')}
                />
                {backAsk === 'new' ? (
                  <TextLink label={t('Ohne Foto (KI schätzt die Rückseite)')} testID="studio-back-guess" onPress={() => void createBack()} />
                ) : null}
                <TextLink label={t('Abbrechen')} testID="studio-back-cancel" onPress={cancelBackAsk} />
              </View>
            </View>
          ) : null}

          {photoBusy || backBusy ? (
            <View style={styles.busy} testID="studio-photo-busy">
              <ActivityIndicator color={colors.text} />
              <Txt variant="small" center>
                {photoBusy ?? backBusy}
              </Txt>
            </View>
          ) : null}

      </View>

      <View style={styles.sheet}>
        <View style={styles.sheetInner}>
          {/* Der Stand der Anpassung (Abbruch, „Erneut“) steht schon auf der Bühne: nicht zweimal dasselbe melden. */}
          {offline && unfitted.length && !dressed ? null : (
               <ConnectionNotice style={styles.netNotice} testID="studio-connection" />
          )}
          {photoMenu ? (
            <ModelPicker personal={usePhoto || !!profile.avatarUri} actions={modelActions} onDone={() => setPhotoMenu(false)} />
          ) : scenePicking && onStage ? (
            <ScenePicker choice={sceneChoice} auto={auto} onPick={(choice) => { useWardrobe.getState().setProfile({ studioScene: choice }); tick('select'); }} onDone={() => setScenePicking(false)} />
          ) : (
          <>
          {!fittedMode && activeGarment ? (
            <View style={styles.status}>
              {adjust ? (
                <>
              <Txt variant="caption" numberOfLines={2} style={styles.statusText} testID="studio-adjust-hint">
                {t('Auf dem Körper ziehen zum Verschieben')}
              </Txt>
              <IconButton icon="remove" size={18} label={t('Kleiner')} testID="studio-smaller" filled style={styles.square} onPress={() => resize(1 / 1.06)} />
              <IconButton icon="add" size={18} label={t('Größer')} testID="studio-bigger" filled style={styles.square} onPress={() => resize(1.06)} />
              <IconButton
                icon="refresh"
                size={18}
                label={t('Position zurücksetzen')}
                testID="studio-reset"
                filled
                style={styles.square}
                onPress={() => useStudio.getState().resetPlacement(activeGarment.id)}
              />
              <TextLink testID="studio-adjust-done" accessibilityLabel={t('Anpassen beenden')} label={t('Fertig')} onPress={() => useStudio.getState().setAdjust(false)} />
            </>
              ) : (
                <>
                  <Txt variant="small" numberOfLines={1} style={styles.statusText} testID="studio-active-name">
                    {activeGarment.name}
                  </Txt>
                  <IconButton
                    icon="resize-outline"
                    size={18}
                    label={t('Sitz von {name} anpassen', { name: activeGarment.name })}
                    testID="studio-adjust"
                    filled
                    style={styles.square}
                    onPress={() => useStudio.getState().setAdjust(true)}
                  />
                </>
              )}
            </View>
          ) : null}
        <CategoryTray
          active={active}
          garments={activeList}
          worn={onMannequin}
          compact={windowHeight < 740}
          open={!tight || trayOpen}
          tuck={
            side === 'front' && tuck && onMannequin.tops && onMannequin.bottoms
              ? {
                  value: tuck,
                  skirt: isSkirt(onMannequin.bottoms),
                  onChange: (value) => {
                    useStudio.getState().setTuck({ value, top: onMannequin.tops!.id });
                    tick('light');
                  },
                }
              : undefined
          }
          loading={!!activeGarment && (dressed ? photoPending : !!fitting && unfitted.some((g) => g.id === activeGarment.id))}
          onSelectCategory={(c) => {
            setTrayOpen((v) => !(v && c === active));
            useStudio.getState().setActive(c);
          }}
          onPick={(garment) => {
            pick(garment);
            setTrayOpen(false);
          }}
          onTakeOff={() => useStudio.getState().remove(active)}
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

        {/* Eine Hauptaktion (schwarz), zwei Nebenaktionen mit Rand; deaktiviert klar grau statt verblasst. */}
        <View style={styles.actions}>
          <ActionPill
            label={t('Speichern')}
            testID="studio-save"
            icon="bookmark-outline"
            round
            disabled={wornIds.length === 0}
            onPress={save}
          />
          <ActionPill
            label={dressed ? t('Vorschau') : t('Echt anziehen')}
            icon={windowWidth < 380 ? undefined : dressed ? 'layers-outline' : 'sparkles-outline'}
            testID="studio-tryon-toggle"
            disabled={wornIds.length === 0 || !studioAvailable || (!!failed && side === 'front')}
            onPress={() => {
              // Die Anprobe gibt es nur von vorn: aus der Rückansicht erst umdrehen.
              if (side === 'back') useStudio.getState().setView('front');
              setPhotoLook((v) => side === 'back' || !v);
            }}
            style={styles.action}
          />
          <ActionPill
            primary
            label={t('Heute tragen')}
            testID="studio-worn"
            disabled={wornIds.length === 0}
            onPress={worn}
            style={styles.actionWide}
          />
        </View>

          </>
          )}
        </View>
      </View>

      {dragGarment ? (
        <Animated.View pointerEvents="none" style={[styles.ghost, ghostStyle]} testID="studio-drag-ghost">
          <GarmentImage garment={dragGarment} background="transparent" padding={0} aspect={null} style={styles.ghostImage} />
        </Animated.View>
      ) : null}
      {done && finished && cut ? (
        <LookDone
          image={finished}
          model={cut}
          aspect={canvasAspect}
          scene={sceneId}
          garments={wornGarments}
          onClose={() => setDone(false)}
          onScene={() => {
            setDone(false);
            setScenePicking(true);
          }}
          onWear={() => {
            setDone(false);
            worn();
          }}
        />
      ) : null}
    </View>
  );
}

/** Knopf in der Kopfzeile: Symbol mit Beschriftung, wie in der Leiste am Rand. */
function HeaderButton({ icon, caption, label, onPress, disabled, testID }: { icon: IconName; caption: string; label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  const fg = disabled ? colors.textFaint : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.headerButton, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={19} color={fg} />
      <Txt variant="caption" numberOfLines={1} adjustsFontSizeToFit style={[styles.captionText, { color: fg }]}>
        {caption}
      </Txt>
    </Pressable>
  );
}

/** Hinweis oben auf der Bühne: Teil wird angepasst, oder Fehler mit „Erneut“. */
function FitStatus({ text, busy, onRetry }: { text: string; busy: boolean; onRetry?: () => void }) {
  return (
    <View style={[styles.fitStatus, busy && styles.fitBusy]} testID="studio-fit-status" accessibilityLiveRegion="polite">
      {busy ? <ActivityIndicator size="small" color={colors.text} /> : null}
      <Txt variant="caption" numberOfLines={5} style={{ color: colors.text, flexShrink: 1 }}>
        {text}
      </Txt>
      {onRetry ? (
        <Pressable testID="studio-fit-retry" accessibilityRole="button" accessibilityLabel={t('Erneut anpassen')} hitSlop={10} onPress={onRetry}>
          <Txt variant="caption" style={{ color: colors.text, fontWeight: '700', textDecorationLine: 'underline' }}>
            {t('Erneut')}
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Umschalter „Vorn | Hinten“: zeigt den Zustand; Ladezeichen auf „Hinten“, solange die Rückansicht entsteht. */
function ViewSwitch({ side, loading, onChange, style }: { side: 'front' | 'back'; loading: boolean; onChange: (side: 'front' | 'back') => void; style?: object }) {
  return (
    <View style={[styles.viewSwitch, style]} accessibilityRole="radiogroup" testID="studio-view-toggle">
      {(['front', 'back'] as const).map((value) => {
        const selected = value === side;
        const label = value === 'front' ? t('Vorn') : t('Hinten');
        const busy = value === 'back' && loading;
        return (
          <Pressable
            key={value}
            testID={`studio-view-${value}`}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: selected, busy }}
            hitSlop={{ top: 8, bottom: 8 }}
            onPress={() => onChange(value)}
            style={[styles.viewOption, selected && styles.viewOptionSelected]}>
            {busy ? <ActivityIndicator size="small" color={selected ? colors.onAccent : colors.text} style={styles.viewSpinner} /> : null}
            <Txt variant="small" style={{ color: selected ? colors.onAccent : colors.text, fontWeight: '600' }}>
              {label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Aktionsknopf unter dem Studio: primär schwarz, sonst mit Rand; deaktiviert ruhig grau. */
function ActionPill({
  label,
  icon,
  primary,
  round,
  disabled,
  onPress,
  testID,
  style,
}: {
  label: string;
  icon?: IconName;
  primary?: boolean;
  /** Schmaler Nebenknopf: Symbol mit kleiner Beschriftung. */
  round?: boolean;
  disabled?: boolean;
  onPress: () => void;
  testID: string;
  style?: object;
}) {
  const fg = disabled ? colors.textFaint : primary ? colors.onAccent : round ? colors.text : tones.tryOn.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionPill,
        primary ? styles.actionPrimary : styles.actionSecondary,
        disabled && styles.actionDisabled,
        round && styles.actionIcon,
        pressed && { opacity: 0.8 },
        style,
      ]}>
      {icon ? <Ionicons name={icon} size={round ? 21 : 18} color={fg} /> : null}
      {round ? (
        <Txt variant="caption" numberOfLines={1} adjustsFontSizeToFit style={[styles.captionText, { color: fg }]}>
          {t('Merken')}
        </Txt>
      ) : (
        <Txt variant="button" numberOfLines={2} style={[styles.actionText, { color: fg }]}>
          {label}
        </Txt>
      )}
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
  root: { flex: 1, backgroundColor: colors.bg },
  area: { flex: 1, minHeight: 200, overflow: 'hidden', backgroundColor: colors.tile },
  frame: { position: 'absolute' },
  plainPhoto: { backgroundColor: colors.tile },
  controls: { position: 'absolute' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.xl, paddingRight: spacing.lg, paddingTop: spacing.sm },
  headline: { flex: 1, fontSize: 27, lineHeight: 34 },
headerBar: { flexDirection: 'row', height: studioSizes.header, paddingHorizontal: spacing.xs, borderRadius: studioSizes.header / 2, backgroundColor: stage.glass, ...shadow.sm },
  headerButton: { minWidth: 58, paddingHorizontal: spacing.xs, alignItems: 'center', justifyContent: 'center', gap: 1 },
  captionText: { fontSize: 11, lineHeight: 14, fontWeight: '500', textAlign: 'center' },
  netNotice: { marginHorizontal: spacing.lg },
  fitStatus: {
    alignSelf: 'flex-start',
    maxWidth: '40%',
    marginTop: spacing.sm,
    marginLeft: spacing.lg,
    alignItems: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: stage.glass,
    ...shadow.sm,
  },
  fitBusy: { maxWidth: '46%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radius.pill },
  viewSwitchPlace: { alignSelf: 'flex-start', marginLeft: spacing.lg, marginTop: spacing.sm },
  rail: { position: 'absolute', right: spacing.md, top: '34%' },
  tags: { position: 'absolute', left: spacing.md, bottom: spacing.sm, alignItems: 'flex-start', gap: spacing.xs },
  previewTag: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.pill, backgroundColor: stage.glass },
  hint: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.xl,
    backgroundColor: colors.bg,
    ...shadow.md,
  },
  menu: { position: 'absolute', minWidth: 220, paddingVertical: spacing.xs, backgroundColor: colors.bg, borderRadius: radius.lg, ...shadow.md },
  menuTop: { top: studioSizes.header + spacing.lg, right: spacing.lg },
  toast: {
    position: 'absolute',
    bottom: spacing.md,
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.accent,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.xl,
    ...shadow.md,
  },
  sheet: {
    marginTop: -studioSizes.sheetOverlap,
    paddingTop: spacing.lg,
    borderTopLeftRadius: studioSizes.sheetRadius,
    borderTopRightRadius: studioSizes.sheetRadius,
    backgroundColor: colors.bg,
    ...shadow.md,
  },
  sheetInner: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingBottom: spacing.md, gap: spacing.md },
  askCard: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'stretch',
    gap: spacing.sm,
    padding: spacing.lg,
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    ...shadow.md,
  },
  status: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  actions: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  actionPrimary: { backgroundColor: colors.accent },
  actionSecondary: { backgroundColor: tones.tryOn.bg },
  actionIcon: { width: 60, flexDirection: 'column', gap: 0, paddingHorizontal: spacing.xxs, borderRadius: radius.lg, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  viewSwitch: { flexDirection: 'row', padding: spacing.xxs, backgroundColor: colors.bg, borderRadius: radius.pill, ...shadow.sm },
  viewOption: { minHeight: 32, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.pill },
  viewOptionSelected: { backgroundColor: colors.accent },
  viewSpinner: { transform: [{ scale: 0.75 }] },
  menuRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  busy: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.overlayTile,
    padding: spacing.xl,
  },
  statusText: { flex: 1 },
  square: { width: 38, height: 38 },
  action: { flex: 1.2 },
  actionWide: { flex: 1 },
  actionPill: {
    minHeight: sizes.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  actionDisabled: { backgroundColor: colors.surface },
  // Zwei Zeilen erlaubt: Übersetzungen (z. B. Französisch, Polnisch) sind oft länger als das Deutsche.
  actionText: { fontSize: 14, lineHeight: 17, textAlign: 'center', flexShrink: 1 },
  ghost: { position: 'absolute', left: 0, top: 0, width: GHOST.width, height: GHOST.height, opacity: 0.92 },
  ghostImage: { width: '100%', height: '100%' },
});

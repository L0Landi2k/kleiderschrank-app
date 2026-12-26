import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentRef, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt, type IconName } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import { scoreOutfit } from '@/domain/outfitEngine';
import { SCENES, stageLayout, type SceneId } from '@/domain/studioScene';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { shareImageAvailable, shareView } from '@/services/shareImage';
import type { ModelCut } from '@/services/studio/stage';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, MAX_CONTENT_WIDTH, radius, sizes, spacing, stage } from '@/theme';

import { FloorShadow, shadeOf, StageBackdrop } from './StudioStage';

/** Abschluss nach dem Speichern: der fertige Look groß in seiner Kulisse, mit Teilen und „Heute tragen“. */
export function LookDone({
  image,
  model,
  aspect,
  scene,
  garments,
  onClose,
  onScene,
  onWear,
}: {
  /** Fertiger Look ohne Hintergrund (Ebenen oder Anprobe-Foto), deckungsgleich zum Modell. */
  image: string;
  model: ModelCut;
  aspect: number;
  scene: SceneId;
  garments: Garment[];
  onClose: () => void;
  onScene: () => void;
  onWear: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const shot = useRef<ComponentRef<typeof View>>(null);
  const [panel, setPanel] = useState(190);
  const prefs = useWardrobe((s) => s.prefs);
  const spec = SCENES[scene];
  const layout = stageLayout({ width, height, headroom: insets.top + sizes.icon + spacing.xl * 2, footroom: panel + spacing.xl }, spec, model.box, aspect);
  const { title } = scoreOutfit(garments, 'casual', prefs);
  const shade = shadeOf(spec);
  const inset = Math.max(0, (width - MAX_CONTENT_WIDTH) / 2);
  const dots = [...new Set(garments.map((g) => g.colors[0]?.name).filter((c) => !!c))].slice(0, 5);

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root} testID="studio-look-done">
        <View ref={shot} collapsable={false} style={styles.shot}>
          <StageBackdrop scene={scene} layout={layout} />
          <FloorShadow layout={layout} spec={spec} />
          <Image source={{ uri: image }} style={[styles.abs, layout.model]} contentFit="fill" accessibilityLabel={t('Dein fertiger Look')} />
          {shade ? <Image source={{ uri: image }} tintColor={shade.color} style={[styles.abs, layout.model, { opacity: shade.opacity }]} contentFit="fill" /> : null}
          <LinearGradient colors={[stage.fade[0], stage.fade[1]]} locations={[0, 0.62]} style={[styles.fade, { height: panel + spacing.xxl * 2 }]} pointerEvents="none" />
        </View>
        <View style={[styles.top, { top: insets.top + spacing.sm, left: inset + spacing.lg, right: inset + spacing.lg }]}>
          <GlassButton icon="chevron-back" label={t('Weiter ändern')} testID="look-back" onPress={onClose} />
          <GlassButton icon="image-outline" label={t('Kulisse')} testID="look-scene" onPress={onScene} />
        </View>
        <View style={[styles.panel, { left: inset, right: inset, paddingBottom: insets.bottom + spacing.lg }]} onLayout={(e) => setPanel(e.nativeEvent.layout.height)}>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Txt variant="display" numberOfLines={2} style={{ color: stage.onDark }}>
                {title}
              </Txt>
              <Txt variant="small" style={{ color: stage.onDarkMuted }}>
                {tp(garments.length, 'Gespeichert, 1 Teil aus deinem Schrank', 'Gespeichert, {count} Teile aus deinem Schrank')}
              </Txt>
            </View>
            <View style={styles.dots}>
              {dots.map((c, i) => (
                <View key={c} style={[styles.dot, { backgroundColor: COLOR_INFO[c].hex, marginLeft: i ? -spacing.sm : 0 }]} />
              ))}
            </View>
          </View>
          <View style={styles.actions}>
            {shareImageAvailable() ? (
              <Pressable
                testID="look-share"
                accessibilityRole="button"
                accessibilityLabel={t('Look teilen')}
                onPress={() => void shareView(shot, { title: t('Look teilen'), aspect: height / width }).catch(() => undefined)}
                style={({ pressed }) => [styles.action, styles.actionGlass, pressed && { opacity: 0.7 }]}>
                <Ionicons name="share-outline" size={iconSize.sm} color={stage.onDark} />
                <Txt variant="button" style={{ color: stage.onDark }}>
                  {t('Look teilen')}
                </Txt>
              </Pressable>
            ) : null}
            <Pressable testID="look-wear" accessibilityRole="button" accessibilityLabel={t('Heute tragen')} onPress={onWear} style={({ pressed }) => [styles.action, styles.actionMain, pressed && { opacity: 0.8 }]}>
              <Txt variant="button">{t('Heute tragen')}</Txt>
            </Pressable>
          </View>
          <Txt variant="caption" style={{ color: stage.onDarkMuted }}>
            {t('KI-generiert')}
          </Txt>
        </View>
      </View>
    </Modal>
  );
}

function GlassButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.glass, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={iconSize.sm} color={colors.text} />
      <Txt variant="button">{label}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: stage.wall[1], overflow: 'hidden' },
  shot: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  abs: { position: 'absolute' },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  top: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  glass: { minHeight: sizes.icon, flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, paddingLeft: spacing.md, paddingRight: spacing.lg, borderRadius: radius.pill, backgroundColor: stage.glass },
  panel: { position: 'absolute', bottom: 0, paddingHorizontal: spacing.xl, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
  dots: { flexDirection: 'row', paddingBottom: spacing.xs },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: stage.onDark },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { minHeight: sizes.control, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.pill, paddingHorizontal: spacing.md },
  actionGlass: { backgroundColor: stage.glassDark },
  actionMain: { flex: 1.35, backgroundColor: colors.bg },
});

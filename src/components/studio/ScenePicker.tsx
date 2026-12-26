import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { TextLink, Txt } from '@/components/ui';
import { DEFAULT_SCENE, SCENE_IDS, type autoScene, type SceneChoice, type SceneId } from '@/domain/studioScene';
import { t } from '@/i18n';
import { SCENE_IMAGES } from '@/services/studio/stage';
import { colors, iconSize, spacing, stage, stroke, studioSizes, tones } from '@/theme';

export const SCENE_LABEL: Record<SceneId, string> = {
  morning: t('Morgenlicht'),
  closet: t('Ankleide'),
  evening: t('Abend'),
  mirror: t('Spiegel'),
  wall: t('Ruhige Wand'),
};

/** Kulisse wählen: ersetzt das Blatt unter der Bühne, die Bühne zeigt die Wahl sofort. */
export function ScenePicker({ choice, auto, onPick, onDone }: { choice: SceneChoice; auto: ReturnType<typeof autoScene>; onPick: (choice: SceneChoice) => void; onDone: () => void }) {
  const scene = SCENE_LABEL[auto.id];
  const why =
    auto.reason === 'evening'
      ? t('Gerade passend: {scene}, weil es Abend ist und dein Look schick wirkt.', { scene })
      : auto.reason === 'smart'
        ? t('Gerade passend: {scene}, weil dein Look schick wirkt.', { scene })
        : t('Gerade passend: {scene}, weil dein Look lässig wirkt.', { scene });
  return (
    <View testID="studio-scene-picker" style={styles.root}>
      <View style={styles.head}>
        <Txt variant="headline" style={{ flex: 1 }}>
          {t('Kulisse')}
        </Txt>
        <TextLink label={t('Fertig')} testID="studio-scene-done" onPress={onDone} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}>
        {(['auto', ...SCENE_IDS] as const).map((id) => {
          const selected = id === choice;
          const label = id === 'auto' ? t('Passend') : SCENE_LABEL[id];
          return (
            <Pressable key={id} testID={`studio-scene-pick-${id}`} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected }} onPress={() => onPick(id)} style={styles.item}>
              <View style={[styles.frame, selected && styles.frameSelected]}>
                <View style={styles.thumb}>
                  {id === 'auto' ? (
                    <Ionicons name="sparkles-outline" size={iconSize.lg} color={tones.tryOn.ink} />
                  ) : id === 'wall' ? (
                    <LinearGradient colors={[stage.wall[0], stage.wall[2]]} style={StyleSheet.absoluteFill} />
                  ) : (
                    <Image source={SCENE_IMAGES[id].thumb} style={StyleSheet.absoluteFill} contentFit="cover" />
                  )}
                </View>
              </View>
              <Txt variant="caption" numberOfLines={1} style={selected ? styles.labelSelected : undefined}>
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </ScrollView>
      <Txt variant="small" muted style={styles.why}>
        {choice === 'auto' ? why : choice === DEFAULT_SCENE ? t('„Passend“ wählt die Kulisse nach deinem Look und der Uhrzeit.') : t('Bleibt so, bis du etwas anderes wählst.')}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xl, minHeight: 44 },
  list: { paddingHorizontal: spacing.lg + spacing.xs, gap: spacing.sm },
  item: { alignItems: 'center', gap: spacing.xs },
  frame: { padding: 3, borderRadius: studioSizes.slotRadius + 5, borderWidth: stroke.thick, borderColor: 'transparent' },
  frameSelected: { borderColor: tones.tryOn.ink },
  thumb: { ...studioSizes.scene, borderRadius: studioSizes.slotRadius, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: tones.tryOn.bg },
  labelSelected: { color: colors.text, fontWeight: '600' },
  why: { paddingHorizontal: spacing.xl, minHeight: 36 },
});

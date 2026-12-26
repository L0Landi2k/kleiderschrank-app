import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import type { SceneId, SceneSpec, StageLayout } from '@/domain/studioScene';
import { SCENE_IMAGES } from '@/services/studio/stage';
import { stage } from '@/theme';

/** Kulisse hinter dem Modell, im selben Maßstab wie der Körper. */
export function StageBackdrop({ scene, layout }: { scene: SceneId; layout: StageLayout }) {
  if (scene === 'wall') {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="studio-scene-wall">
        <LinearGradient colors={[stage.wall[0], stage.wall[1]]} style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={[stage.wall[1], stage.wall[2]]}
          locations={[0, 0.5]}
          style={[styles.floor, { top: layout.feet.y - layout.body * 0.11 }]}
        />
      </View>
    );
  }
  return (
    <Image
      source={SCENE_IMAGES[scene].full}
      placeholder={SCENE_IMAGES[scene].thumb}
      placeholderContentFit="fill"
      style={[styles.abs, layout.scene]}
      contentFit="fill"
      transition={220}
      testID={`studio-scene-${scene}`}
    />
  );
}

/** Abdunklung der Figur je Kulisse (nichts bei Tageslicht). */
export function shadeOf(spec: SceneSpec): { color: string; opacity: number } | undefined {
  return spec.shade ? { color: spec.dark ? stage.shadeDark : stage.shadeWarm, opacity: spec.shade } : undefined;
}

/** Weicher Schatten unter den Füßen, sonst schwebt das Modell. */
export function FloorShadow({ layout, spec }: { layout: StageLayout; spec: SceneSpec }) {
  const width = layout.body * 0.44;
  const height = layout.body * 0.07;
  return (
    <View pointerEvents="none" style={[styles.abs, { left: layout.feet.x - width / 2, top: layout.feet.y - height * 0.62, width, height }]}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="floor" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={stage.floorShadow} stopOpacity={spec.shadow} />
            <Stop offset="0.5" stopColor={stage.floorShadow} stopOpacity={spec.shadow * 0.55} />
            <Stop offset="1" stopColor={stage.floorShadow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} fill="url(#floor)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});

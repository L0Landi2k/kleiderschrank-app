import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { t } from '@/i18n';
import type { PipelineStage } from '@/services/garmentPipeline';
import { colors, radius, spacing, TILE_ASPECT } from '@/theme';

const STAGES: { key: Exclude<PipelineStage, 'done'>; label: string }[] = [
  { key: 'prepare', label: t('Foto wird vorbereitet') },
  { key: 'analyze', label: t('Kleidungsstück wird erkannt und freigestellt') },
];

export function ProcessingStep({ photoUri, stage, onCancel }: { photoUri: string; stage: PipelineStage; onCancel: () => void }) {
  const current = STAGES.findIndex((s) => s.key === stage);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Txt variant="label" muted>
        {t('Schritt 2 von 3')}
      </Txt>
      <Txt variant="display">{t('Wird verarbeitet')}</Txt>

      <View style={styles.photoWrap}>
        <Image source={{ uri: photoUri }} style={styles.photo} contentFit="contain" accessibilityLabel={t('Ausgewähltes Foto')} />
        <View style={styles.veil} />
        <ScanBar />
      </View>

      <View style={styles.stages}>
        {STAGES.map((s, i) => {
          const done = stage === 'done' || i < current;
          const active = i === current;
          return (
            <View key={s.key} style={styles.stage} testID={`stage-${s.key}`}>
              <View style={styles.stageIcon}>
                {done ? (
                  <Ionicons name="checkmark" size={18} color={colors.text} />
                ) : active ? (
                  <ActivityIndicator size="small" color={colors.text} />
                ) : (
                  <View style={styles.pending} />
                )}
              </View>
              <Txt variant="small" style={{ flex: 1, color: done || active ? colors.text : colors.textFaint }}>
                {s.label}
              </Txt>
            </View>
          );
        })}
        <Txt variant="caption">{t('Beim ersten Foto dauert es etwas länger, weil das Erkennungsmodell geladen wird.')}</Txt>
      </View>

      <Button testID="processing-cancel" variant="ghost" label={t('Abbrechen')} onPress={onCancel} />
    </ScrollView>
  );
}

/** Dezente, durchlaufende Linie als Fortschrittsanzeige. */
export function ScanBar() {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: false }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);
  const top = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['4%', '94%', '4%'] });
  return <Animated.View pointerEvents="none" style={[styles.scan, { top }]} />;
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.md, width: '100%', maxWidth: 480, alignSelf: 'center' },
  photoWrap: { width: '100%', aspectRatio: TILE_ASPECT, backgroundColor: colors.tile, overflow: 'hidden', marginTop: spacing.sm, borderRadius: radius.md },
  photo: { flex: 1 },
  veil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlayLight, opacity: 0.4 },
  scan: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: colors.text, opacity: 0.55 },
  stages: { gap: spacing.md, marginTop: spacing.sm },
  stage: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 28 },
  stageIcon: { width: 22, alignItems: 'center' },
  pending: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: colors.borderStrong },
});

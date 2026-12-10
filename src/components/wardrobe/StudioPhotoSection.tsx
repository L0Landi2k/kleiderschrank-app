import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { createStudioImage, describeStudioError, isStudioAvailable, showImageVariant } from '@/services/studio';
import { isQueued, useStudioQueue } from '@/services/studio/queue';
import { useSettings } from '@/store/settings';
import { colors, spacing } from '@/theme';

/**
 * Shop-Foto unter dem Produktbild: erzeugen, zwischen Original und Shop-Foto
 * wechseln, neu erzeugen. Das Original bleibt immer erhalten.
 */
export function StudioPhotoSection({ garment }: { garment: Garment }) {
  // Neu rendern, sobald ein Schlüssel hinterlegt wird.
  useSettings((s) => s.geminiKey);
  const [ownBusy, setBusy] = useState(false);
  const queued = useStudioQueue((s) => isQueued(s, garment.id));
  const busy = ownBusy || queued;
  const [error, setError] = useState<string | null>(null);
  const available = isStudioAvailable();
  const showing = garment.imageVariant ?? 'cutout';

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      await createStudioImage(garment);
    } catch (e) {
      setError(describeStudioError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {garment.studio ? (
        <View style={styles.row}>
          <Chip
            testID="variant-cutout"
            label={t('Original')}
            selected={showing === 'cutout'}
            onPress={() => showImageVariant(garment, 'cutout')}
            style={styles.chip}
          />
          <Chip
            testID="variant-studio"
            icon="sparkles-outline"
            label={t('Shop-Foto')}
            selected={showing === 'studio'}
            onPress={() => showImageVariant(garment, 'studio')}
            style={styles.chip}
          />
          {available ? (
            <Button testID="studio-regenerate" variant="secondary" small icon="refresh" label={t('Neu')} loading={busy} onPress={generate} />
          ) : null}
        </View>
      ) : available ? (
        <Button testID="studio-generate" variant="secondary" small icon="sparkles-outline" label={t('Shop-Foto erzeugen')} loading={busy} onPress={generate} />
      ) : (
        <View style={styles.tip}>
          <Ionicons name="sparkles-outline" size={12} color={colors.textFaint} />
          <Txt variant="caption" style={styles.tipText}>
            {t('Katalogbild per KI: Google-Schlüssel im Profil hinterlegen')}
          </Txt>
        </View>
      )}
      {garment.studio && showing === 'studio' && garment.studio.score ? (
        <Txt testID="studio-score" variant="caption" center>
          {t('KI-Prüfung: {score}/10', { score: garment.studio.score })}{garment.studio.model ? ` · ${modelLabel(garment.studio.model)}` : ''}
        </Txt>
      ) : null}
      {busy ? (
        <Txt variant="caption" center>
          {t('Das Shop-Foto wird erzeugt. Das dauert etwa 10 bis 30 Sekunden.')}
        </Txt>
      ) : null}
      {(error ?? (!busy ? garment.studioError : undefined)) ? (
        <Txt testID="studio-error" variant="small" center style={{ color: colors.dislike }}>
          {error ?? garment.studioError}
        </Txt>
      ) : null}
    </View>
  );
}

function modelLabel(model: string): string {
  if (/pro/i.test(model)) return 'Nano Banana Pro';
  if (/nano-banana-2\.1/.test(model)) return 'Nano Banana 2.1';
  return model;
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.lg, gap: spacing.sm, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'center' },
  chip: { minHeight: 44 },
  // Dezenter Hinweis direkt unter dem Bild, wie eine Bildunterschrift.
  tip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: -spacing.md },
  tipText: { color: colors.textFaint, flexShrink: 1 },
});

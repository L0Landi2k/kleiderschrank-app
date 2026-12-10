import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, TextLink, Txt } from '@/components/ui';
import type { Category } from '@/domain/types';
import { t } from '@/i18n';
import { processBackPhoto, type BackSideDraft } from '@/services/garmentPipeline';
import { colors, spacing } from '@/theme';

import { Segmented } from './fields';

/** Teile, bei denen eine eigene Rückseite Sinn ergibt (Backprint, Rückentaschen, Rückenausschnitt). */
export function canHaveBackSide(category: Category): boolean {
  return category === 'tops' || category === 'outerwear' || category === 'dresses' || category === 'bottoms';
}

export type Face = 'front' | 'back';

/**
 * Rückseite eines Teils: Umschalter Vorder-/Rückseite, Foto hinzufügen, ändern oder entfernen.
 * Die Rückseite wird nur freigestellt (auf dem Gerät, ohne KI-Kosten); im Studio zieht das Modell
 * in der Rückansicht genau diese Seite an.
 */
export function BackSideControls({
  category,
  hasBack,
  face,
  onFace,
  onPicked,
  onRemove,
  testIDPrefix,
}: {
  category: Category;
  hasBack: boolean;
  face: Face;
  onFace: (face: Face) => void;
  onPicked: (back: BackSideDraft) => void | Promise<void>;
  onRemove: () => void;
  testIDPrefix: string;
}) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!hasBack && !canHaveBackSide(category)) return null;

  const pick = async (source: 'library' | 'camera') => {
    setChoosing(false);
    setError(null);
    try {
      if (source === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError(t('Ohne Kamerazugriff bitte ein Foto aus der Galerie wählen.'));
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.canceled ? undefined : result.assets?.[0];
      if (!asset) return;
      setBusy(true);
      const back = await processBackPhoto(asset.uri, { width: asset.width || undefined, height: asset.height || undefined });
      await onPicked(back);
      onFace('back');
    } catch (e) {
      setError(t('Die Rückseite konnte nicht übernommen werden. {message}', { message: e instanceof Error ? e.message : '' }).trim());
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    // Im Browser gibt es nur die Dateiauswahl.
    if (Platform.OS === 'web') void pick('library');
    else setChoosing((v) => !v);
  };

  return (
    <View style={styles.wrap}>
      {hasBack ? (
        <>
          <View style={styles.toggle}>
            <Segmented
              testIDPrefix={`${testIDPrefix}-face`}
              value={face}
              onChange={onFace}
              options={[
                { value: 'front', label: t('Vorderseite') },
                { value: 'back', label: t('Rückseite') },
              ]}
            />
          </View>
          <View style={styles.links}>
            <TextLink testID={`${testIDPrefix}-back-change`} label={t('Rückseite ändern')} accessibilityLabel={t('Foto der Rückseite ändern')} onPress={start} />
            <TextLink
              testID={`${testIDPrefix}-back-remove`}
              label={t('Entfernen')}
              accessibilityLabel={t('Foto der Rückseite entfernen')}
              color={colors.textMuted}
              onPress={() => {
                onFace('front');
                onRemove();
              }}
            />
          </View>
        </>
      ) : (
        <Button
          testID={`${testIDPrefix}-back-add`}
          variant="secondary"
          small
          icon="sync-outline"
          label={t('Rückseite mit Motiv hinzufügen')}
          loading={busy}
          onPress={start}
        />
      )}
      {choosing ? (
        <View style={styles.choices}>
          <Button testID={`${testIDPrefix}-back-camera`} variant="outline" small icon="camera-outline" label={t('Fotografieren')} onPress={() => void pick('camera')} />
          <Button testID={`${testIDPrefix}-back-library`} variant="outline" small icon="images-outline" label={t('Aus Galerie')} onPress={() => void pick('library')} />
        </View>
      ) : null}
      {busy && hasBack ? (
        <Txt variant="caption" center>
          {t('Rückseite wird freigestellt…')}
        </Txt>
      ) : null}
      {!hasBack && !choosing && !busy ? (
        <Txt variant="caption" center style={styles.hint}>
          {t('Für Backprints und markante Rücken: Im Studio siehst du das Teil dann auch von hinten.')}
        </Txt>
      ) : null}
      {error ? (
        <Txt variant="small" center style={{ color: colors.dislike }}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, alignItems: 'center', alignSelf: 'stretch' },
  toggle: { width: '72%', maxWidth: 320 },
  links: { flexDirection: 'row', gap: spacing.xl, justifyContent: 'center' },
  choices: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center', flexWrap: 'wrap' },
  hint: { color: colors.textFaint, maxWidth: 300 },
});

import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Chip, Txt } from '@/components/ui';
import { brandSuggestions, wardrobeBrands } from '@/domain/brands';
import { t } from '@/i18n';
import { describeAiError } from '@/services/ai/client';
import type { GarmentFields } from '@/services/garmentPipeline';
import { scanGarmentLabel } from '@/services/labelScan';
import { isAiConfigured } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { Field, TextField } from './fields';

type BrandPatch = Partial<Pick<GarmentFields, 'brand' | 'brandGuess' | 'size' | 'material'>>;

/**
 * Marke: Textfeld mit Vorschlägen (eigene Marken zuerst). Fehlt die Marke, erklärt ein Hinweis, warum sie
 * zählt (Wiederverkaufswert), bietet eine Vermutung der KI zum Übernehmen an und – wenn das Teil schon eine
 * ID hat – ein Foto vom Etikett, das die KI liest.
 */
export function BrandField({
  value,
  onChange,
  garmentId,
}: {
  value: Pick<GarmentFields, 'brand' | 'brandGuess' | 'size' | 'material'>;
  onChange: (patch: BrandPatch) => void;
  /** ID des Teils; ohne ID (oder ohne KI) gibt es kein Etikett-Foto. */
  garmentId?: string;
}) {
  const garments = useWardrobe((s) => s.garments);
  const own = wardrobeBrands(garments);
  const [focused, setFocused] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const brand = value.brand ?? '';
  const suggestions = focused ? brandSuggestions(brand, own, 6) : [];
  const canScan = !!garmentId && isAiConfigured();
  const missing = !brand.trim();

  const pick = async (source: 'library' | 'camera') => {
    setChoosing(false);
    setMessage(null);
    if (!garmentId) return;
    try {
      if (source === 'camera' && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setMessage(t('Ohne Kamerazugriff bitte ein Foto aus der Galerie wählen.'));
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.canceled ? undefined : result.assets?.[0];
      if (!asset) return;
      setScanning(true);
      const read = await scanGarmentLabel(asset.uri, garmentId, { width: asset.width || undefined, height: asset.height || undefined });
      const patch: BrandPatch = {};
      if (read.brand) Object.assign(patch, { brand: read.brand, brandGuess: undefined });
      else if (read.brandGuess) patch.brandGuess = read.brandGuess;
      if (read.size && !value.size) patch.size = read.size;
      if (read.material && !value.material) patch.material = read.material;
      onChange(patch);
      if (read.brand) setMessage(t('Marke vom Etikett übernommen: {brand}', { brand: read.brand }));
      else if (read.brandGuess) setMessage(null);
      else setMessage(t('Auf dem Etikett war keine Marke lesbar. Trag sie gern von Hand ein.'));
    } catch (e) {
      setMessage(t('Das Etikett konnte nicht gelesen werden. {message}', { message: describeAiError(e) }).trim());
    } finally {
      setScanning(false);
    }
  };

  const startScan = () => {
    if (Platform.OS === 'web') void pick('library');
    else setChoosing((v) => !v);
  };

  return (
    <Field label={t('Marke')} hint={t('optional')}>
      <TextField
        testID="field-brand"
        accessibilityLabel={t('Marke')}
        value={brand}
        onChangeText={(text) => onChange({ brand: text || undefined })}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        placeholder={t('z. B. Zara')}
        autoCorrect={false}
        autoCapitalize="words"
        returnKeyType="done"
      />
      {suggestions.length ? (
        <View style={styles.chips}>
          {suggestions.map((s) => (
            <Chip
              key={s}
              testID={`brand-suggestion-${s}`}
              accessibilityLabel={t('Marke {brand} übernehmen', { brand: s })}
              label={s}
              onPress={() => {
                onChange({ brand: s, brandGuess: undefined });
                setFocused(false);
              }}
            />
          ))}
        </View>
      ) : null}
      {missing && !focused ? (
        <View style={styles.hintBox} testID="brand-missing-hint">
          {value.brandGuess ? (
            <>
              <Txt variant="small">{t('Marke nicht sicher erkannt. Ist es {brand}?', { brand: value.brandGuess })}</Txt>
              <View style={styles.chips}>
                <Chip
                  testID="brand-guess-accept"
                  icon="checkmark"
                  accessibilityLabel={t('Marke {brand} übernehmen', { brand: value.brandGuess })}
                  label={t('Ja, {brand}', { brand: value.brandGuess })}
                  onPress={() => onChange({ brand: value.brandGuess, brandGuess: undefined })}
                />
                <Chip testID="brand-guess-reject" accessibilityLabel={t('Vorschlag verwerfen')} label={t('Nein')} onPress={() => onChange({ brandGuess: undefined })} />
              </View>
            </>
          ) : (
            <Txt variant="small" muted>
              {t('Marke nicht erkannt oder keine vorhanden. Trag sie gern von Hand ein: Markenteile bringen beim Wiederverkauf deutlich mehr.')}
            </Txt>
          )}
          {canScan ? (
            <Button
              testID="brand-scan-label"
              variant="secondary"
              small
              icon="pricetag-outline"
              label={t('Etikett fotografieren')}
              loading={scanning}
              onPress={startScan}
            />
          ) : null}
          {choosing ? (
            <View style={styles.chips}>
              <Button testID="brand-scan-camera" variant="outline" small icon="camera-outline" label={t('Fotografieren')} onPress={() => void pick('camera')} />
              <Button testID="brand-scan-library" variant="outline" small icon="images-outline" label={t('Aus Galerie')} onPress={() => void pick('library')} />
            </View>
          ) : null}
        </View>
      ) : null}
      {message ? (
        <Txt variant="caption" style={styles.message}>
          {message}
        </Txt>
      ) : null}
    </Field>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  hintBox: { marginTop: spacing.sm, gap: spacing.sm, padding: spacing.md, backgroundColor: colors.tile, borderRadius: radius.sm },
  message: { marginTop: spacing.xs, color: colors.textMuted },
});

import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Notice, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import type { TripPrefill } from '@/domain/tripShare';
import { t } from '@/i18n';
import { shrinkForUpload } from '@/services/studio/shrink';
import { readBookingScreenshot } from '@/services/trip/readBooking';
import { prefillFromDraft, readSharedTrip } from '@/services/trip/share';
import { useFeature } from '@/store/account';
import { isAiConfigured, useSettings } from '@/store/settings';
import { colors, radius, spacing } from '@/theme';

/**
 * „Aus Buchung übernehmen“ im Reise-Formular: Link oder kopierten Buchungstext einfügen (ohne KI) oder,
 * mit Abo, einen Screenshot der Buchung lesen lassen (Haiku). Ergebnis füllt das Formular vor.
 */
export function TripImport({ onPrefill, startOpen }: { onPrefill: (prefill: TripPrefill) => void; startOpen?: boolean }) {
  const [open, setOpen] = useState(!!startOpen);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'text' | 'shot' | null>(null);
  const [error, setError] = useState<string | undefined>();
  const trip = useFeature('trip');
  // Schlüssel beobachten, damit der Screenshot-Knopf nach dem Laden erscheint.
  useSettings((s) => s.apiKey);
  const canRead = trip && isAiConfigured();

  const fromText = async () => {
    if (!text.trim()) return;
    setBusy('text');
    setError(undefined);
    try {
      const draft = await readSharedTrip({ text });
      if (!draft) {
        setError(t('Darin haben wir keine Reise gefunden. Prüf Ort und Daten oder nimm einen Screenshot der Buchung.'));
        return;
      }
      onPrefill(await prefillFromDraft(draft));
      setText('');
      setOpen(false);
    } finally {
      setBusy(null);
    }
  };

  const fromScreenshot = async () => {
    setError(undefined);
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (result.canceled || !result.assets[0]) return;
    setBusy('shot');
    try {
      const image = await shrinkForUpload(result.assets[0].uri, 1600);
      const draft = await readBookingScreenshot({ base64: image.base64, mime: image.mime === 'image/png' ? 'image/png' : 'image/jpeg' });
      if (!draft) {
        setError(t('Auf dem Bild haben wir keine Reise erkannt. Wähle Ort und Daten einfach selbst.'));
        return;
      }
      onPrefill(await prefillFromDraft(draft));
      setOpen(false);
    } catch (e) {
      setError(t('Das hat nicht geklappt. {message}', { message: e instanceof Error ? e.message : '' }).trim());
    } finally {
      setBusy(null);
    }
  };

  if (!open) {
    return (
      <Pressable
        testID="trip-import-open"
        accessibilityRole="button"
        accessibilityLabel={t('Aus Buchung übernehmen')}
        onPress={() => setOpen(true)}
        style={styles.row}>
        <Ionicons name="download-outline" size={18} color={colors.highlight} />
        <View style={{ flex: 1 }}>
          <Txt variant="label">{t('Aus Buchung übernehmen')}</Txt>
          <Txt variant="caption">{t('Link von Booking.com, Airbnb & Co. oder die Bestätigung einfügen')}</Txt>
        </View>
        <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
      </Pressable>
    );
  }

  return (
    <View style={styles.box} testID="trip-import">
      <Txt variant="label">{t('Aus Buchung übernehmen')}</Txt>
      <TextField
        testID="trip-import-text"
        accessibilityLabel={t('Link oder Buchungstext')}
        value={text}
        onChangeText={setText}
        placeholder={t('Link oder Text der Buchungsbestätigung einfügen')}
        multiline
        autoCorrect={false}
        autoCapitalize="none"
      />
      <Button
        testID="trip-import-apply"
        label={t('Übernehmen')}
        icon="checkmark"
        small
        loading={busy === 'text'}
        disabled={!text.trim() || !!busy}
        onPress={() => void fromText()}
      />
      {canRead ? (
        <Button
          testID="trip-import-screenshot"
          variant="secondary"
          label={t('Screenshot der Buchung wählen')}
          icon="image-outline"
          small
          loading={busy === 'shot'}
          disabled={!!busy}
          onPress={() => void fromScreenshot()}
        />
      ) : null}
      {error ? <Notice tone="info" icon="information-circle-outline" text={error} style={styles.flush} /> : null}
      <Txt variant="caption">
        {t('Tipp: In Booking.com oder Airbnb auf „Teilen“ tippen und Tuckly wählen, dann geht es von allein. Wir übernehmen nur Ort und Daten.')}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    minHeight: 44,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  box: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  flush: { marginHorizontal: 0 },
});

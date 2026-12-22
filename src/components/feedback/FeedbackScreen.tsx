import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TripTopBar } from '@/components/trip/TripTopBar';
import { Button, EmptyState, IconButton, Screen, Txt } from '@/components/ui';
import { ChipGroup, TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { FEEDBACK_MAX_IMAGES, FEEDBACK_MAX_TEXT, FEEDBACK_MIN_TEXT, type FeedbackKind } from '@/domain/feedback';
import { t } from '@/i18n';
import { sendFeedback } from '@/services/feedback';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { useFeedbackDraft } from './openFeedback';

const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as never));

/** „Fehler melden oder Idee schicken“: Art, Beschreibung und bis zu drei Bildschirmfotos. */
export function FeedbackScreen() {
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [text, setText] = useState('');
  // Aufnahme vom Griff am Rand liegt schon bei und lässt sich entfernen.
  const [images, setImages] = useState<string[]>(() => {
    const shot = useFeedbackDraft.getState().shot;
    return shot ? [shot] : [];
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => useFeedbackDraft.setState({ shot: null }), []);

  const addImages = async () => {
    setError(null);
    try {
      const left = FEEDBACK_MAX_IMAGES - images.length;
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: left > 1, selectionLimit: left });
      if (!result.canceled) setImages((list) => [...list, ...result.assets.map((a) => a.uri)].slice(0, FEEDBACK_MAX_IMAGES));
    } catch {
      setError(t('Das Bild konnte nicht geöffnet werden.'));
    }
  };

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await sendFeedback({ kind, text, images });
      setSent(true);
    } catch (e) {
      setError(e instanceof Error && e.name === 'BackendError' ? e.message : t('Das hat nicht geklappt. Dein Text bleibt stehen, bitte versuch es noch einmal.'));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen>
        <TripTopBar title={t('Rückmeldung')} icon="close" fallback="/(tabs)/profile" />
        <EmptyState
          icon="checkmark-circle-outline"
          title={t('Danke, ist angekommen!')}
          text={t('Wir schauen uns das an. Verbesserungen kommen automatisch mit dem nächsten Update in die App.')}
          action={<Button testID="feedback-done" label={t('Fertig')} onPress={close} />}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <TripTopBar title={t('Rückmeldung')} icon="close" fallback="/(tabs)/profile" />
      <KeyboardScroll contentContainerStyle={styles.content} testID="feedback-scroll">
        <ChipGroup
          testIDPrefix="feedback-kind"
          options={[
            { value: 'bug', label: t('Fehler') },
            { value: 'idea', label: t('Idee') },
            { value: 'praise', label: t('Gefällt mir') },
          ]}
          selected={[kind]}
          onToggle={setKind}
        />
        <TextField
          testID="feedback-text"
          accessibilityLabel={t('Beschreibung')}
          value={text}
          onChangeText={setText}
          placeholder={kind === 'bug' ? t('Was hast du getan, was ist passiert und was hättest du erwartet?') : t('Erzähl uns davon')}
          multiline
          maxLength={FEEDBACK_MAX_TEXT}
        />
        <View style={styles.images}>
          {images.map((uri, i) => (
            <View key={uri} style={styles.thumb}>
              <Image source={{ uri }} style={styles.image} contentFit="cover" accessibilityLabel={t('Screenshot {number}', { number: i + 1 })} />
              <IconButton
                testID={`feedback-image-remove-${i}`}
                icon="close"
                size={16}
                floating
                label={t('Bild entfernen')}
                onPress={() => setImages((list) => list.filter((u) => u !== uri))}
                style={styles.remove}
              />
            </View>
          ))}
        </View>
        {images.length < FEEDBACK_MAX_IMAGES ? (
          <Button testID="feedback-add-image" small variant="secondary" icon="image-outline" label={t('Screenshot hinzufügen')} onPress={() => void addImages()} />
        ) : null}
        <Txt variant="caption">
          {t('Wir schicken App-Version, Gerätemodell und die zuletzt geöffneten Bereiche mit. Auf einem Screenshot ist alles zu sehen, was gerade offen war.')}
        </Txt>
        {error ? (
          <Txt variant="small" testID="feedback-error" style={{ color: colors.dislike }}>
            {error}
          </Txt>
        ) : null}
        <Button testID="feedback-send" label={t('Absenden')} loading={busy} disabled={text.trim().length < FEEDBACK_MIN_TEXT} onPress={() => void send()} />
      </KeyboardScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  images: { flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' },
  thumb: { width: 92, height: 184, borderRadius: radius.md, backgroundColor: colors.surface },
  image: { width: '100%', height: '100%', borderRadius: radius.md },
  remove: { position: 'absolute', top: 0, right: 0 },
});

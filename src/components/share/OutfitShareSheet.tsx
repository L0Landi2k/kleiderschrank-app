import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useState } from 'react';

import { formatLongDate } from '@/components/outfit/dates';
import { Button, Divider, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { usePollsEnabled } from '@/services/polls';
import { colors, shadow, spacing } from '@/theme';

import { outfitShareText } from './outfitText';
import { OutfitPoster, POSTER_ASPECT } from './OutfitPoster';
import { SHARE_TEXT_ICON, SHARE_TEXT_LABEL, shareText } from './shareText';
import { usePosterShare } from './usePosterShare';

/** Höchstbreite der Vorschau (Tablet, Web). */
const PREVIEW_MAX = 380;

/**
 * Outfit teilen: Vorschau der Karte, dann „Als Bild teilen“ (neue APK) bzw. als Text (alte APK, Web).
 * Die Vorschau zeigt genau das Bild, das verschickt wird.
 */
export function OutfitShareSheet({
  visible,
  onClose,
  garments,
  title,
  occasion,
  onAskFriends,
}: {
  visible: boolean;
  onClose: () => void;
  garments: Garment[];
  title: string;
  occasion: string;
  /** „Freundinnen fragen“ (Abstimmung); erscheint nur, wenn die Funktion an ist. */
  onAskFriends?: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {visible ? <Sheet onClose={onClose} garments={garments} title={title} occasion={occasion} onAskFriends={onAskFriends} /> : null}
    </Modal>
  );
}

function Sheet({
  onClose,
  garments,
  title,
  occasion,
  onAskFriends,
}: {
  onClose: () => void;
  garments: Garment[];
  title: string;
  occasion: string;
  onAskFriends?: () => void;
}) {
  const polls = usePollsEnabled();
  const date = formatLongDate(new Date());
  const poster = usePosterShare(POSTER_ASPECT);
  const [textDone, setTextDone] = useState<'shared' | 'copied' | null>(null);

  const asText = async () => {
    setTextDone(await shareText(outfitShareText({ title, occasion, date, garments })));
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.topBar}>
        <IconButton testID="outfit-share-close" icon="close" size={26} label={t('Schließen')} onPress={onClose} style={styles.icon} />
        <Txt variant="label" style={styles.topTitle}>
          {t('Outfit teilen')}
        </Txt>
        <View style={styles.icon} />
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="outfit-share-sheet">
        <View style={styles.preview}>
          <OutfitPoster ref={poster.ref} garments={garments} title={title} occasion={occasion} date={date} />
        </View>
        {poster.state === 'error' ? (
          <Notice tone="error" icon="alert-circle-outline" text={t('Das Bild konnte nicht erstellt werden. Teile es stattdessen als Text.')} style={styles.flush} />
        ) : null}
        {poster.available ? (
          <>
            <Button
              testID="outfit-share-image"
              label={poster.state === 'done' ? t('Geteilt') : t('Als Bild teilen')}
              icon={poster.state === 'done' ? 'checkmark' : 'share-outline'}
              loading={poster.state === 'busy'}
              onPress={() => void poster.share(t('Outfit teilen'))}
            />
            <View style={styles.center}>
              <TextLink testID="outfit-share-text" label={textDone ? t('Text geteilt') : SHARE_TEXT_LABEL} onPress={() => void asText()} />
            </View>
          </>
        ) : (
          <>
            <Button
              testID="outfit-share-text"
              label={textDone === 'copied' ? t('Text kopiert') : textDone === 'shared' ? t('Geteilt') : SHARE_TEXT_LABEL}
              icon={textDone ? 'checkmark' : SHARE_TEXT_ICON}
              variant="outline"
              onPress={() => void asText()}
            />
            <Txt variant="caption" center>
              {t('Als Bild teilen: einen Screenshot dieser Karte machen.')}
            </Txt>
          </>
        )}
        <Txt variant="caption" center style={styles.privacy}>
          {poster.available ? t('Ohne Preise. Geteilt wird nur dieses Bild.') : t('Ohne Preise.')}
        </Txt>
        {polls && onAskFriends ? (
          <View style={styles.ask} testID="outfit-share-ask">
            <Divider />
            <Txt variant="button">{t('Unsicher, welches es wird?')}</Txt>
            <Txt variant="small" muted>
              {t('Lass deine Freundinnen zwischen diesem und anderen Outfits abstimmen – per Link, ohne App.')}
            </Txt>
            <Button testID="outfit-share-ask-friends" label={t('Freundinnen fragen')} icon="people-outline" variant="secondary" onPress={onAskFriends} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  icon: { width: 44, height: 44 },
  topTitle: { flex: 1, textAlign: 'center' },
  content: { padding: spacing.lg, gap: spacing.md, width: '100%', maxWidth: PREVIEW_MAX + spacing.lg * 2, alignSelf: 'center' },
  preview: { width: '100%', ...shadow.md },
  center: { alignItems: 'center' },
  privacy: { color: colors.textFaint },
  flush: { marginHorizontal: 0 },
  ask: { gap: spacing.sm, marginTop: spacing.sm },
});

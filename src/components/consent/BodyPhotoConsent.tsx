import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { AI_PROCESSORS } from '@/domain/legal';
import { t } from '@/i18n';
import { useConsent } from '@/store/consent';
import { colors, radius, spacing } from '@/theme';

import { openLegal } from './LegalLinks';

/**
 * Eigene Einwilligung fürs Körperfoto (persönliches Studio-Modell), erst wenn es gebraucht wird.
 * Ein Ganzkörperfoto zeigt viel von einer Person, deshalb getrennt vom Dialog beim ersten Start.
 */
export function BodyPhotoConsent({ visible, onDone }: { visible: boolean; onDone: (accepted: boolean) => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onDone(false)}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} testID="body-consent">
          <View style={styles.icon}>
            <Ionicons name="body-outline" size={24} color={colors.text} />
          </View>
          <Txt variant="headline">{t('Dein Foto für das Studio')}</Txt>
          <Txt variant="small">
            {t('Aus deinem Ganzkörperfoto erstellt die KI ({processor}) ein persönliches Modell in neutraler Pose, an dem deine Teile angezogen werden. Dafür wird das Foto einmal übertragen und nicht zum Training genutzt.', {
              processor: AI_PROCESSORS[1],
            })}
          </Txt>
          <Txt variant="small">
            {t('Foto und Modell bleiben auf deinem Handy. Du kannst die Einwilligung jederzeit im Profil unter „Datenschutz“ widerrufen, dann wird das Modell gelöscht.')}
          </Txt>
          <Pressable accessibilityRole="link" testID="body-consent-privacy" onPress={() => openLegal('privacy')} hitSlop={8}>
            <Txt variant="caption" style={{ textDecorationLine: 'underline' }}>
              {t('Mehr in der Datenschutzerklärung')}
            </Txt>
          </Pressable>
          <View style={styles.actions}>
            <Button
              testID="body-consent-accept"
              label={t('Einverstanden')}
              onPress={() => {
                useConsent.getState().setBodyPhoto(true);
                onDone(true);
              }}
            />
            <Button testID="body-consent-cancel" variant="ghost" label={t('Lieber nicht')} onPress={() => onDone(false)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.lg },
  sheet: { backgroundColor: colors.bg, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.md, width: '100%', maxWidth: 480, alignSelf: 'center' },
  icon: { width: 48, height: 48, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
});

import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Notice, TextLink } from '@/components/ui';
import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { useBackup } from '@/store/backup';
import { colors } from '@/theme';

/**
 * Hinweis auf Schrank und Heute, wenn das Konto auf ein anderes Handy umgezogen ist.
 * Die Teile hier bleiben nutzbar; KI, Abo und Sicherung warten auf eine Entscheidung im Profil.
 */
export function SignedOutNotice({ flat = false }: { flat?: boolean }) {
  const router = useRouter();
  const signedOut = useBackup((s) => s.signedOut);
  if (!isBackendMode() || !signedOut) return null;
  return (
    <View testID="signed-out-notice">
      <Notice
        tone="info"
        icon="phone-portrait-outline"
        style={flat ? styles.flat : undefined}
        text={t('Dieses Handy ist abgemeldet, dein Konto ist umgezogen. Deine Teile hier bleiben.')}
        action={
          <TextLink
            testID="signed-out-notice-profile"
            accessibilityLabel={t('Zum Profil, Sicherung')}
            label={t('Was tun?')}
            color={colors.text}
            onPress={() => router.navigate('/profile' as never)}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flat: { marginHorizontal: 0 },
});

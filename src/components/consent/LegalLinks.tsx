import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { TextLink } from '@/components/ui';
import { LEGAL_URLS, type LegalPage } from '@/domain/legal';
import { t } from '@/i18n';
import { colors, spacing } from '@/theme';

/** Rechtstext im In-App-Browser öffnen (Seiten liegen auf tuckly.de). */
export function openLegal(page: LegalPage): void {
  void WebBrowser.openBrowserAsync(LEGAL_URLS[page]).catch(() => undefined);
}

/** Zeile mit Datenschutz, Nutzungsbedingungen und Impressum. */
export function LegalLinks({ center }: { center?: boolean }) {
  return (
    <View style={[styles.row, center && { justifyContent: 'center' }]}>
      <TextLink testID="legal-privacy" label={t('Datenschutz')} color={colors.textMuted} onPress={() => openLegal('privacy')} />
      <TextLink testID="legal-terms" label={t('Nutzungsbedingungen')} color={colors.textMuted} onPress={() => openLegal('terms')} />
      <TextLink testID="legal-imprint" label={t('Impressum')} color={colors.textMuted} onPress={() => openLegal('imprint')} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: 0, paddingVertical: spacing.xs },
});

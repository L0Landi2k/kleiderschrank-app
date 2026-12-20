import { StyleSheet, View } from 'react-native';

import { removeMannequinPhoto } from '@/components/studio/mannequinPhoto';
import { Button, ToggleRow, Txt } from '@/components/ui';
import { locale, t } from '@/i18n';
import { runBackup } from '@/services/backup/sync';
import { isBackendMode } from '@/services/backend/api';
import { crashReportingAvailable } from '@/services/crash';
import { useConsent } from '@/store/consent';
import { useWardrobe } from '@/store/wardrobe';
import { spacing } from '@/theme';

const date = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

/** Persönliches Modell löschen, auch aus der Cloud-Sicherung (die nächste Sicherung räumt verwaiste Bilder weg). */
function removeModel(hasModel: boolean): void {
  if (!hasModel) return;
  removeMannequinPhoto();
  void runBackup();
}

/** Profil → Datenschutz: Absturzberichte, anonyme Nutzungsauswertung, Körperfoto und Widerruf (Rechtstexte stehen unter „Rechtliches“). */
export function PrivacySection() {
  const acceptedAt = useConsent((s) => s.acceptedAt);
  const bodyPhotoAt = useConsent((s) => s.bodyPhotoAt);
  const crash = useConsent((s) => s.crashReports);
  const stats = useConsent((s) => s.usageStats !== false);
  const hasModel = useWardrobe((s) => !!s.profile.mannequinUri);

  return (
    <View style={styles.wrap} testID="privacy-section">
      {acceptedAt ? (
        <Txt variant="caption">{t('Zugestimmt am {date}: Fotos für die KI (Erkennen, Freistellen, Anziehen).', { date: date(acceptedAt) })}</Txt>
      ) : null}
      {crashReportingAvailable() ? (
        <ToggleRow
          testID="privacy-crash"
          label={t('Absturzberichte senden')}
          hint={t('Ohne Fotos und ohne persönliche Daten. Hilft uns, Fehler schnell zu beheben.')}
          value={crash}
          onChange={(on) => useConsent.getState().setCrashReports(on)}
        />
      ) : null}
      {isBackendMode() ? (
        <ToggleRow
          testID="privacy-usage"
          label={t('Nutzung anonym auswerten')}
          hint={t('Zählt nur, welche Funktionen genutzt werden, damit wir Tuckly verbessern können. Ohne Fotos, ohne Inhalte, ohne Werbe-Tracker.')}
          value={stats}
          onChange={(on) => useConsent.getState().setUsageStats(on)}
        />
      ) : null}
      <View style={styles.block}>
        <Txt variant="body">{t('Körperfoto fürs Studio')}</Txt>
        <Txt variant="caption">
          {bodyPhotoAt ? t('Erlaubt seit {date}.', { date: date(bodyPhotoAt) }) : t('Nicht erlaubt. Das Studio fragt, wenn du ein eigenes Foto wählst.')}
        </Txt>
        {bodyPhotoAt ? (
          <Button
            testID="privacy-body-withdraw"
            small
            variant="outline"
            label={hasModel ? t('Widerrufen und Modell löschen') : t('Widerrufen')}
            onPress={() => {
              removeModel(hasModel);
              useConsent.getState().setBodyPhoto(false);
            }}
          />
        ) : null}
      </View>
      <View style={styles.block}>
        <Txt variant="body">{t('Einwilligung zur KI-Nutzung')}</Txt>
        <Txt variant="caption">{t('Ohne sie kann Tuckly keine Fotos erkennen. Nach dem Widerruf fragt die App beim Öffnen erneut; dein Schrank bleibt erhalten.')}</Txt>
        <Button
          testID="privacy-withdraw"
          small
          variant="outline"
          label={t('Einwilligung widerrufen')}
          onPress={() => {
            removeModel(hasModel);
            useConsent.getState().withdraw();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md, paddingBottom: spacing.sm },
  block: { gap: spacing.xs },
});

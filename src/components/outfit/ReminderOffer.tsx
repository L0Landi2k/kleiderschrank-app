import { StyleSheet, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { remindersAvailable, requestReminderPermission, syncReminders } from '@/services/reminders';
import { useReminders } from '@/store/reminders';
import { colors, radius, spacing } from '@/theme';

/**
 * Einmaliges Angebot, Erinnerungen einzuschalten – erst nachdem das erste Outfit gespeichert oder eingetragen ist,
 * also in dem Moment, in dem der Nutzen klar ist. Danach nur noch über das Profil.
 */
/** Steht das Angebot gerade an? (Auf „Heute“ ersetzt es dann einmalig die Serien-Karte.) */
export function useReminderOfferDue(show: boolean): boolean {
  const asked = useReminders((s) => s.asked);
  return show && !asked && remindersAvailable();
}

export function ReminderOffer({ show }: { show: boolean }) {
  const asked = useReminders((s) => s.asked);
  const dailyHour = useReminders((s) => s.dailyHour);
  const set = useReminders((s) => s.set);
  if (!show || asked || !remindersAvailable()) return null;

  const enable = async () => {
    const granted = await requestReminderPermission();
    set({ asked: true, dailyNotify: granted, staleNotify: granted });
    void syncReminders();
  };

  return (
    <View style={styles.box} testID="reminder-offer">
      <Txt variant="title">{t('Morgens ans Outfit erinnern?')}</Txt>
      <Txt variant="small" muted>
        {t(
          'Jeden Morgen um {dailyHour}:15 Uhr liegen deine Vorschläge bereit. Dazu ein kurzer Hinweis, wenn sich etwas lohnt, etwa vor einer Reise oder einem Wetterumschwung, höchstens einer am Tag. Uhrzeit und Umfang änderst du jederzeit im Profil.',
          { dailyHour },
        )}
      </Txt>
      <View style={styles.row}>
        <Button testID="reminder-offer-yes" small label={t('Einschalten')} icon="notifications-outline" onPress={() => void enable()} />
        <Button testID="reminder-offer-no" small variant="ghost" label={t('Nicht jetzt')} onPress={() => set({ asked: true })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.highlightBg },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginTop: spacing.xs },
});

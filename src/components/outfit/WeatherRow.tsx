import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton, Txt, type IconName } from '@/components/ui';
import { weatherAdvice, weatherIcon, weatherSummary, type DayWeather, type WeatherCity } from '@/domain/weather';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/**
 * Schmale Wetterzeile auf „Heute“: Ort, Temperaturen, Wetter und ein kurzer Tipp.
 * Ohne Ort eine dezente, wegklickbare Einladung. Blockiert nie die Vorschläge.
 */
export function WeatherRow({
  city,
  day,
  status,
  dismissed,
  onOpen,
  onDismiss,
}: {
  city?: WeatherCity;
  day?: DayWeather;
  status: 'idle' | 'loading' | 'error';
  dismissed: boolean;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  if (!city) {
    if (dismissed) return null;
    return (
      <View style={styles.invite}>
        <Pressable
          testID="weather-setup"
          accessibilityRole="button"
          accessibilityLabel={t('Ort festlegen, dann passen die Vorschläge zum Wetter')}
          onPress={onOpen}
          style={({ pressed }) => [styles.inviteText, pressed && { opacity: 0.6 }]}>
          <View style={styles.icon}>
            <Ionicons name="partly-sunny-outline" size={18} color={colors.highlight} />
          </View>
          <Txt variant="small" style={{ flex: 1 }}>
            <Txt variant="small" style={styles.inviteLink}>
              {t('Ort festlegen')}
            </Txt>
            {t(', dann passen die Vorschläge zum Wetter')}
          </Txt>
        </Pressable>
        <IconButton testID="weather-setup-dismiss" icon="close" size={16} label={t('Hinweis zum Wetter ausblenden')} onPress={onDismiss} color={colors.textMuted} />
      </View>
    );
  }

  const advice = day ? weatherAdvice(day) : undefined;
  const summary = day ? weatherSummary(day) : status === 'error' ? t('Wetter gerade nicht abrufbar') : t('Wetter wird geladen …');
  return (
    <Pressable
      testID="weather-row"
      accessibilityRole="button"
      accessibilityLabel={t('Wetter in {city}: {summary}{advice}. Ort ändern', {
        city: city.name,
        summary,
        advice: advice ? `. ${advice.line}` : '',
      })}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.icon}>
        <Ionicons
          name={(day ? weatherIcon(day.code) : status === 'error' ? 'cloud-offline-outline' : 'cloud-outline') as IconName}
          size={18}
          color={colors.highlight}
        />
      </View>
      <View style={styles.text}>
        <Txt variant="small" numberOfLines={1} testID="weather-summary">
          <Txt variant="small" style={styles.city}>
            {city.name}
          </Txt>
          {` · ${summary}`}
        </Txt>
        {advice ? (
          <Txt variant="caption" numberOfLines={2} testID="weather-advice">
            {advice.line}
          </Txt>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

// Gleiche Fläche wie die Serie-Karte darunter (HabitCard kompakt): weich gefüllt, große Rundung.
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  text: { flex: 1, gap: 1 },
  city: { fontWeight: '600' },
  invite: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  inviteText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56 },
  inviteLink: { fontWeight: '600', textDecorationLine: 'underline' },
});

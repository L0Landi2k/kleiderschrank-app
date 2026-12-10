import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { CitySearch } from '@/components/outfit/CitySearch';
import { Button, IconButton, Screen, SectionTitle, Txt } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { cityRegion, weatherAdvice, weatherSummary, type WeatherCity } from '@/domain/weather';
import { t } from '@/i18n';
import { selectDay, useWeather } from '@/store/weather';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

/** Ort für die Wettervorhersage festlegen: nur Ortsname, kein Standortzugriff. */
export function WeatherSetup() {
  const router = useRouter();
  const city = useWeather((s) => s.city);
  const setCity = useWeather((s) => s.setCity);
  const status = useWeather((s) => s.status);
  const today = useWeather((s) => selectDay(s, isoDate()));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/today' as never));

  const choose = (c: WeatherCity) => {
    setCity(c);
    back();
  };

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="weather-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} style={styles.iconBtn} />
        <Txt variant="label" style={styles.title} numberOfLines={1}>
          {t('Wetter')}
        </Txt>
        <View style={styles.iconBtn} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="weather-scroll">
        <Txt variant="small" muted>
          {t('Damit die Vorschläge zum Wetter passen. Es wird nur der Ortsname an den Wetterdienst Open-Meteo geschickt, kein Standort.')}
        </Txt>

        {city ? (
          <View style={styles.current} testID="weather-current">
            <View style={styles.currentIcon}>
              <Ionicons name="location-outline" size={20} color={colors.highlight} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="title" numberOfLines={1}>
                {city.name}
              </Txt>
              {cityRegion(city) ? (
                <Txt variant="caption" numberOfLines={1}>
                  {cityRegion(city)}
                </Txt>
              ) : null}
              {today ? (
                <Txt variant="small" style={styles.today}>
                  {t('Heute {summary}', { summary: weatherSummary(today) })}
                </Txt>
              ) : null}
              <Txt variant="small" muted>
                {today
                  ? weatherAdvice(today).line
                  : status === 'error'
                    ? t('Das Wetter ist gerade nicht abrufbar. Die Vorschläge richten sich so lange nach der Jahreszeit.')
                    : t('Wetter wird geladen …')}
              </Txt>
              <View style={styles.removeRow}>
                <Button testID="weather-remove" label={t('Ort entfernen')} icon="close" variant="outline" small onPress={() => setCity(undefined)} />
              </View>
            </View>
          </View>
        ) : null}

        <SectionTitle style={styles.section}>{city ? t('Anderen Ort wählen') : t('Ort suchen')}</SectionTitle>
        <CitySearch testPrefix="weather" onChoose={choose} autoFocus={!city} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Kopfzeile wie im Anlass-Editor: Zurück links, Titel in Versalien mittig.
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  title: { flex: 1, textAlign: 'center' },
  iconBtn: { width: 44, height: 44 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.md,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  current: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  currentIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  removeRow: { flexDirection: 'row', marginTop: spacing.sm },
  today: { marginTop: spacing.xs, fontWeight: '600' },
  section: { paddingHorizontal: 0, paddingTop: spacing.md, paddingBottom: 0 },
});

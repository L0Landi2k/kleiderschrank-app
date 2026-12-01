import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { TextField } from '@/components/wardrobe/fields';
import { Button, IconButton, Screen, SectionTitle, Txt } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { cityRegion, weatherAdvice, weatherSummary, type WeatherCity } from '@/domain/weather';
import { WeatherOfflineError } from '@/services/weather';
import { searchCity, selectDay, useWeather } from '@/store/weather';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

type SearchState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'done'; results: WeatherCity[] }
  | { phase: 'offline' };

/** Ort für die Wettervorhersage festlegen: nur Ortsname, kein Standortzugriff. */
export function WeatherSetup() {
  const router = useRouter();
  const city = useWeather((s) => s.city);
  const setCity = useWeather((s) => s.setCity);
  const status = useWeather((s) => s.status);
  const today = useWeather((s) => selectDay(s, isoDate()));
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchState>({ phase: 'idle' });
  const [retry, setRetry] = useState(0);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/today' as never));

  // Suche mit kurzer Pause nach dem Tippen; ältere Anfragen werden abgebrochen.
  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) {
      setSearch({ phase: 'idle' });
      return;
    }
    const controller = new AbortController();
    setSearch({ phase: 'loading' });
    const timer = setTimeout(() => {
      searchCity(q, controller.signal)
        .then((results) => setSearch({ phase: 'done', results }))
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          setSearch(e instanceof WeatherOfflineError ? { phase: 'offline' } : { phase: 'done', results: [] });
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, retry]);

  const choose = (c: WeatherCity) => {
    setCity(c);
    back();
  };

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="weather-back" icon="chevron-back" size={26} label="Zurück" onPress={back} style={styles.iconBtn} />
        <Txt variant="label" style={styles.title} numberOfLines={1}>
          Wetter
        </Txt>
        <View style={styles.iconBtn} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="weather-scroll">
        <Txt variant="small" muted>
          Damit die Vorschläge zum Wetter passen. Es wird nur der Ortsname an den Wetterdienst Open-Meteo geschickt, kein Standort.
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
                  Heute {weatherSummary(today)}
                </Txt>
              ) : null}
              <Txt variant="small" muted>
                {today
                  ? weatherAdvice(today).line
                  : status === 'error'
                    ? 'Das Wetter ist gerade nicht abrufbar. Die Vorschläge richten sich so lange nach der Jahreszeit.'
                    : 'Wetter wird geladen …'}
              </Txt>
              <View style={styles.removeRow}>
                <Button testID="weather-remove" label="Ort entfernen" icon="close" variant="outline" small onPress={() => setCity(undefined)} />
              </View>
            </View>
          </View>
        ) : null}

        <SectionTitle style={styles.section}>{city ? 'Anderen Ort wählen' : 'Ort suchen'}</SectionTitle>
        <TextField
          testID="weather-search"
          accessibilityLabel="Ort suchen"
          value={query}
          onChangeText={setQuery}
          placeholder="Stadt, z. B. Köln"
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          autoFocus={!city}
          right={
            search.phase === 'loading' ? (
              <ActivityIndicator size="small" color={colors.textMuted} />
            ) : query ? (
              <IconButton testID="weather-search-clear" icon="close-circle" size={18} color={colors.textFaint} label="Suche löschen" onPress={() => setQuery('')} />
            ) : (
              <Ionicons name="search-outline" size={18} color={colors.textMuted} />
            )
          }
        />

        {search.phase === 'offline' ? (
          <View style={styles.message} testID="weather-offline">
            <Ionicons name="cloud-offline-outline" size={20} color={colors.textMuted} />
            <Txt variant="small" muted style={{ flex: 1 }}>
              Keine Verbindung zum Wetterdienst. Prüf deine Internetverbindung und versuch es noch einmal.
            </Txt>
            <Button testID="weather-retry" label="Erneut" variant="secondary" small onPress={() => setRetry((r) => r + 1)} />
          </View>
        ) : search.phase === 'done' && search.results.length === 0 ? (
          <View style={styles.message} testID="weather-empty">
            <Ionicons name="search-outline" size={20} color={colors.textMuted} />
            <Txt variant="small" muted style={{ flex: 1 }}>
              Kein Ort „{q}“ gefunden. Prüf die Schreibweise oder versuch eine größere Stadt in der Nähe.
            </Txt>
          </View>
        ) : search.phase === 'done' ? (
          <View style={styles.results}>
            {search.results.map((c, i) => (
              <Pressable
                key={`${c.lat},${c.lon}`}
                testID={`weather-result-${i}`}
                accessibilityRole="button"
                accessibilityLabel={`${c.name}${cityRegion(c) ? `, ${cityRegion(c)}` : ''} als Ort wählen`}
                onPress={() => choose(c)}
                style={({ pressed }) => [styles.result, pressed && { backgroundColor: colors.surfacePressed }]}>
                <Ionicons name="location-outline" size={18} color={colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Txt numberOfLines={1}>{c.name}</Txt>
                  {cityRegion(c) ? (
                    <Txt variant="caption" numberOfLines={1}>
                      {cityRegion(c)}
                    </Txt>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
              </Pressable>
            ))}
          </View>
        ) : null}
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
  message: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  results: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});

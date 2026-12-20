import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { TextField } from '@/components/wardrobe/fields';
import { Button, IconButton, Txt } from '@/components/ui';
import { cityRegion, type WeatherCity } from '@/domain/weather';
import { t } from '@/i18n';
import { searchCity, WeatherOfflineError } from '@/services/weather';
import { colors, spacing } from '@/theme';

type SearchState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'done'; results: WeatherCity[] }
  | { phase: 'offline' };

/**
 * Ortssuche über Open-Meteo (nur der eingegebene Name wird geschickt, kein Standort): Suchfeld,
 * Treffer, „nichts gefunden“ und „offline“ mit erneutem Versuch. Genutzt vom Wetter-Ort und von
 * „Koffer packen“. `testPrefix` bestimmt die testIDs (`<prefix>-search`, `<prefix>-result-0` …).
 */
export function CitySearch({
  onChoose,
  testPrefix,
  placeholder = t('Stadt, z. B. Köln'),
  label = t('Ort suchen'),
  autoFocus,
  initialQuery = '',
}: {
  onChoose: (city: WeatherCity) => void;
  testPrefix: string;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
  /** Vorbelegter Suchbegriff (z. B. Ortsname aus einer geteilten Buchung). */
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState<SearchState>({ phase: 'idle' });
  const [retry, setRetry] = useState(0);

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

  return (
    <View style={styles.wrap}>
      <TextField
        testID={`${testPrefix}-search`}
        accessibilityLabel={label}
        value={query}
        onChangeText={setQuery}
        placeholder={placeholder}
        autoCorrect={false}
        autoCapitalize="words"
        returnKeyType="search"
        autoFocus={autoFocus}
        right={
          search.phase === 'loading' ? (
            <ActivityIndicator size="small" color={colors.textMuted} />
          ) : query ? (
            <IconButton
              testID={`${testPrefix}-search-clear`}
              icon="close-circle"
              size={18}
              color={colors.textFaint}
              label={t('Suche löschen')}
              onPress={() => setQuery('')}
            />
          ) : (
            <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          )
        }
      />

      {search.phase === 'offline' ? (
        <View style={styles.message} testID={`${testPrefix}-offline`}>
          <Ionicons name="cloud-offline-outline" size={20} color={colors.textMuted} />
          <Txt variant="small" muted style={{ flex: 1 }}>
            {t('Keine Verbindung zum Wetterdienst. Prüf deine Internetverbindung und versuch es noch einmal.')}
          </Txt>
          <Button testID={`${testPrefix}-retry`} label={t('Erneut')} variant="secondary" small onPress={() => setRetry((r) => r + 1)} />
        </View>
      ) : search.phase === 'done' && search.results.length === 0 ? (
        <View style={styles.message} testID={`${testPrefix}-empty`}>
          <Ionicons name="search-outline" size={20} color={colors.textMuted} />
          <Txt variant="small" muted style={{ flex: 1 }}>
            {t('Kein Ort „{q}“ gefunden. Prüf die Schreibweise oder versuch eine größere Stadt in der Nähe.', { q })}
          </Txt>
        </View>
      ) : search.phase === 'done' ? (
        <View style={styles.results}>
          {search.results.map((c, i) => (
            <Pressable
              key={`${c.lat},${c.lon}`}
              testID={`${testPrefix}-result-${i}`}
              accessibilityRole="button"
              accessibilityLabel={
                cityRegion(c)
                  ? t('{name}, {region} als Ort wählen', { name: c.name, region: cityRegion(c) })
                  : t('{name} als Ort wählen', { name: c.name })
              }
              onPress={() => {
                onChoose(c);
                setQuery('');
              }}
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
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

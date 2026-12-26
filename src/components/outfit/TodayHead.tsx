import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FriendsField } from '@/components/friends/Today';
import { ToneCard } from '@/components/tone';
import { Txt, type IconName } from '@/components/ui';
import { streakMessage, type Streak } from '@/domain/habit';
import type { TodayHint } from '@/domain/friends';
import { weatherAdvice, weatherIcon, weatherSummary, type DayWeather, type WeatherCity } from '@/domain/weather';
import { t, tp } from '@/i18n';
import { colors, iconSize, opacity, radius, sizes, spacing, tones } from '@/theme';

import { DaySwitch, type DayView } from './DaySwitch';

/** Wetter für den Kopf; ohne Ort steht dort „Ort festlegen“. */
export interface HeadWeather {
  city?: WeatherCity;
  day?: DayWeather;
  status: 'idle' | 'loading' | 'error';
  onOpen: () => void;
}

/**
 * Kopf von „Heute“ in einer Karte: Tag und Wetter, darunter zwei Felder (Serie bzw. abends „Heute | Morgen“ und Stylistin).
 * Ersetzt Wetterzeile, Serien-Karte und Chat-Zeile, damit das erste Outfit ohne Scrollen zu sehen ist.
 */
export function TodayHead({
  title,
  date,
  weather,
  streak,
  friends,
  daySwitch,
  chat,
}: {
  title: string;
  date: string;
  /** Fehlt in der kostenlosen Stufe (Vorschläge nach Jahreszeit). */
  weather?: HeadWeather;
  /** Fehlt, solange noch keine Outfits möglich sind. */
  streak?: Streak;
  /** Offene Frage oder Antworten von Freunden: steht vor der Serie. */
  friends?: TodayHint;
  /** Abends: Umschalter statt Serie. */
  daySwitch?: { value: DayView; onChange: (v: DayView) => void };
  chat?: boolean;
}) {
  const advice = weather?.day ? weatherAdvice(weather.day) : undefined;
  // Neben „Lena fragt dich“ ist nur Platz für ein Wort.
  const friendsField = !daySwitch && !!friends;
  return (
    <ToneCard tone="today" style={styles.card} testID="today-head">
      <View style={styles.top}>
        <View style={styles.titles}>
          <Txt variant="display">{title}</Txt>
          <Txt variant="small" style={styles.ink}>
            {date}
          </Txt>
        </View>
        {weather ? <Weather {...weather} /> : null}
      </View>
      {advice ? (
        <Txt variant="small" style={styles.ink} numberOfLines={2} testID="weather-advice">
          {advice.line}
        </Txt>
      ) : null}
      {daySwitch || friends || streak || chat ? (
        <View style={styles.fields}>
          {daySwitch ? <DaySwitch value={daySwitch.value} onChange={daySwitch.onChange} /> : friends ? <FriendsField hint={friends} /> : streak ? <StreakField streak={streak} /> : null}
          {chat ? (
            <Field testID="chat-open" icon="sparkles" label={t('Deine Stylistin fragen')} onPress={() => router.push('/chat' as never)} grow={!friendsField}>
              {friendsField ? t('Stylistin') : t('Stylistin fragen')}
            </Field>
          ) : null}
        </View>
      ) : null}
    </ToneCard>
  );
}

function Weather({ city, day, status, onOpen }: HeadWeather) {
  if (!city) {
    return (
      <Pressable testID="weather-setup" accessibilityRole="button" accessibilityLabel={t('Ort festlegen, dann passen die Vorschläge zum Wetter')} onPress={onOpen} style={({ pressed }) => [styles.weather, pressed && { opacity: opacity.pressed }]}>
        <Ionicons name="partly-sunny" size={iconSize.md} color={tones.today.mid} />
        <Txt variant="small" style={[styles.ink, styles.strong]}>
          {t('Ort festlegen')}
        </Txt>
      </Pressable>
    );
  }
  const summary = day ? weatherSummary(day) : status === 'error' ? t('Wetter gerade nicht abrufbar') : t('Wetter wird geladen …');
  const advice = day ? weatherAdvice(day) : undefined;
  return (
    <Pressable
      testID="weather-row"
      accessibilityRole="button"
      accessibilityLabel={t('Wetter in {city}: {summary}{advice}. Ort ändern', { city: city.name, summary, advice: advice ? `. ${advice.line}` : '' })}
      onPress={onOpen}
      style={({ pressed }) => [styles.weather, pressed && { opacity: opacity.pressed }]}>
      <View style={styles.temp}>
        <Ionicons name={(day ? weatherIcon(day.code).replace('-outline', '') : status === 'error' ? 'cloud-offline' : 'cloud') as IconName} size={iconSize.lg} color={tones.today.mid} />
        {day ? <Txt variant="headline">{Math.round(day.tempMax)}°</Txt> : null}
      </View>
      <Txt variant="small" style={[styles.ink, styles.right]} numberOfLines={1} testID="weather-summary">
        {city.name}
      </Txt>
    </Pressable>
  );
}

function StreakField({ streak }: { streak: Streak }) {
  const active = streak.current > 0;
  const title = active ? tp(streak.current, '1 Tag in Folge', '{count} Tage in Folge') : t('Starte deine Serie');
  return (
    <Field testID="today-streak" icon={active ? 'flame' : 'flame-outline'} label={t('{title}. {message} Planer öffnen.', { title, message: streakMessage(streak) })} onPress={() => router.navigate('/(tabs)/planner' as never)} grow={!active}>
      {active ? tp(streak.current, '1 Tag Serie', '{count} Tage Serie') : t('Serie starten')}
    </Field>
  );
}

function Field({ icon, label, grow, testID, onPress, children }: { icon: IconName; label: string; grow?: boolean; testID: string; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.field, grow && styles.grow, pressed && { opacity: opacity.pressed }]}>
      <Ionicons name={icon} size={iconSize.sm} color={tones.today.mid} />
      <Txt variant="button" numberOfLines={1} style={styles.fieldText}>
        {children}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg, marginTop: spacing.sm },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  titles: { flexShrink: 0 },
  ink: { color: tones.today.ink },
  strong: { fontWeight: '600' },
  right: { textAlign: 'right' },
  weather: { flexShrink: 1, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  temp: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 38 },
  fields: { flexDirection: 'row', gap: spacing.sm },
  field: { minHeight: sizes.icon, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.bg },
  grow: { flex: 1 },
  fieldText: { flexShrink: 1 },
});

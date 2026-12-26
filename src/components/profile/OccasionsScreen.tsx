import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet } from 'react-native';

import { TripTopBar } from '@/components/trip/TripTopBar';
import { Button, Notice, Screen, TextLink, ToggleRow, Txt, type IconName } from '@/components/ui';
import { isCustomOccasionId } from '@/domain/occasions';
import { t } from '@/i18n';
import { calendarAvailable, calendarPermission, requestCalendar } from '@/services/calendar';
import { useSettings } from '@/store/settings';
import { useCurrentCustoms, useOccasions } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { openOccasion } from './OccasionTiles';
import { Section, SettingList, SettingRow } from './parts';

/** Alle Anlässe: eigene zum Ändern, eingebaute zum Ausprobieren, dazu der Kalender. */
export function OccasionsScreen() {
  const customs = useCurrentCustoms();
  const builtIn = useOccasions().filter((o) => !isCustomOccasionId(o.id));
  return (
    <Screen background={colors.canvas}>
      <TripTopBar title={t('Deine Anlässe')} fallback="/(tabs)/profile" />
      <ScrollView contentContainerStyle={styles.content} testID="occasions-scroll">
        <Section title={t('Eigene')}>
          {customs.length ? (
            customs.map((o, i) => (
              <SettingRow
                key={o.id}
                testID={`occasion-${o.id}`}
                first={i === 0}
                icon={o.icon as IconName}
                label={o.label}
                value={o.excludeTerms.length ? t('ohne {terms}', { terms: `${o.excludeTerms.slice(0, 2).join(', ')}${o.excludeTerms.length > 2 ? ' …' : ''}` }) : undefined}
                onPress={() => openOccasion(o.id)}
              />
            ))
          ) : (
            <Txt variant="small" muted>
              {t('Eigene Anlässe wie „Brunch mit der Familie“ oder „Sport“, mit eigenen Regeln.')}
            </Txt>
          )}
          <Button testID="occasion-add" variant="secondary" label={t('Anlass anlegen')} icon="add" onPress={() => router.push('/occasion/new' as never)} />
        </Section>
        <SettingList title={t('Von Tuckly')}>
          {builtIn.map((o, i) => (
            <SettingRow key={o.id} testID={`occasion-${o.id}`} first={i === 0} icon={o.icon as IconName} label={o.label} value={t('Outfits zeigen')} onPress={() => openOccasion(o.id)} />
          ))}
        </SettingList>
        {calendarAvailable() ? (
          <Section title={t('Kalender')}>
            <CalendarToggle />
          </Section>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** Kalender-Vorschläge (nur in der App ab 0.2.0): Termine lesen, um auf „Heute“ den Anlass vorzuschlagen. */
function CalendarToggle() {
  const on = useSettings((s) => s.calendarHints);
  const setCalendarHints = useSettings((s) => s.setCalendarHints);
  const [denied, setDenied] = useState(false);
  const available = calendarAvailable();

  // Eingeschaltet, aber in den Systemeinstellungen entzogen: Hinweis statt stiller Funktionslosigkeit.
  useEffect(() => {
    if (!available || !on) return;
    let alive = true;
    void calendarPermission().then((p) => {
      if (alive) setDenied(p === 'denied');
    });
    return () => {
      alive = false;
    };
  }, [available, on]);

  if (!available) return null;

  const toggle = async (value: boolean) => {
    if (!value) {
      setDenied(false);
      await setCalendarHints(false);
      return;
    }
    const granted = await requestCalendar();
    if (!granted) setDenied((await calendarPermission()) === 'denied');
    await setCalendarHints(granted);
  };

  return (
    <>
      <ToggleRow
        testID="profile-calendar"
        label={t('Anlass aus dem Kalender')}
        hint={t('Liest nur Titel und Uhrzeit deiner Termine. Alles bleibt auf deinem Handy, gewechselt wird nur auf Tippen.')}
        value={on && !denied}
        onChange={(v) => void toggle(v)}
      />
      {denied ? (
        <Notice
          tone="info"
          icon="calendar-outline"
          text={t('Der Kalenderzugriff ist in den Einstellungen deines Handys ausgeschaltet.')}
          style={styles.flush}
          action={
            <TextLink
              testID="profile-calendar-settings"
              label={t('Erlauben')}
              accessibilityLabel={t('In den Einstellungen erlauben')}
              onPress={() => void Linking.openSettings()}
            />
          }
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxl, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  flush: { marginHorizontal: 0 },
});

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ExpandRow } from '@/components/ExpandRow';
import { Button, Notice, RadioRow, TextLink, ToggleRow, Txt, type IconName } from '@/components/ui';
import { formatPrice } from '@/domain/catalog';
import { formatRange, soldTotal, wardrobeValue } from '@/domain/resale';
import { activeGarments, archivedGarments, STALE_DAY_OPTIONS, staleGarments } from '@/domain/rotation';
import { t, tp } from '@/i18n';
import { calendarAvailable, calendarPermission, requestCalendar } from '@/services/calendar';
import { remindersAvailable, requestReminderPermission, syncReminders } from '@/services/reminders';
import { useReminders } from '@/store/reminders';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

const DAILY_HOURS = [6, 7, 8, 9] as const;
const EVENING_HOURS = [19, 20, 21, 22] as const;

/** Profil: Schrankwert aus den Wertschätzungen aller Teile. */
export function ValueSection() {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  const active = activeGarments(garments);
  const archived = archivedGarments(garments);
  const value = wardrobeValue(active);
  const sold = soldTotal(archived);
  const unsold = archived.filter((g) => g.soldPrice == null);
  const withPrice = active.filter((g) => g.price != null && g.price > 0);
  const paid = withPrice.reduce((sum, g) => sum + (g.price ?? 0), 0);
  if (!active.length && !archived.length) {
    return (
      <Txt variant="small" muted>
        {t('Sobald Teile im Schrank sind, siehst du hier, was dein Kleiderschrank aus zweiter Hand ungefähr wert ist.')}
      </Txt>
    );
  }
  return (
    <>
      <View>
        <Txt variant="display" testID="wardrobe-value">
          {formatRange(value)}
        </Txt>
        <Txt variant="caption">
          {tp(
            active.length,
            'Geschätzter Wiederverkaufswert von 1 Teil, vorsichtig gerechnet aus Marke, Art und Zustand.',
            'Geschätzter Wiederverkaufswert von {count} Teilen, vorsichtig gerechnet aus Marke, Art und Zustand.',
          )}
        </Txt>
      </View>
      <View style={styles.stats}>
        {withPrice.length ? <Stat label={t('Bezahlt ({count} Teile mit Preis)', { count: withPrice.length })} value={formatPrice(paid)} /> : null}
        {unsold.length ? <Stat label={t('Aussortiert, noch zu verkaufen')} value={formatRange(wardrobeValue(unsold))} /> : null}
        {sold.count ? <Stat label={t('Schon verkauft')} value={formatPrice(sold.sum)} /> : null}
      </View>
      {archived.length ? (
        <Button testID="value-open-archived" small variant="secondary" label={t('Aussortiertes verkaufen')} icon="pricetag-outline" onPress={() => router.push({ pathname: '/shelf', params: { tab: 'archived' } })} />
      ) : null}
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Txt variant="caption">{label}</Txt>
      <Txt variant="body" style={{ fontWeight: '600' }}>
        {value}
      </Txt>
    </View>
  );
}

/** Profil: Ladenhüter-Timer und Benachrichtigungen. */
export function RotationSection() {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const { staleDays, staleNotify, dailyNotify, dailyHour, eveningNotify, eveningHour, set } = useReminders();
  const available = remindersAvailable();
  const stale = staleGarments(garments, { staleDays, lastSuggested }).length;
  const archived = archivedGarments(garments).length;

  const update = (patch: Parameters<typeof set>[0]) => {
    set(patch);
    void syncReminders();
  };

  /** Einschalten fragt bei Bedarf die Erlaubnis ab; ohne Erlaubnis bleibt der Schalter aus. */
  const toggle = async (key: 'staleNotify' | 'dailyNotify' | 'eveningNotify', on: boolean) => {
    if (on && !(await requestReminderPermission())) {
      set({ asked: true, [key]: false });
      return;
    }
    update({ asked: true, [key]: on });
  };

  return (
    <>
      <Txt variant="small" muted>
        {t('Lange Ungetragenes kommt auf die Ladenhüter-Liste und öfter in die Vorschläge.')}
      </Txt>
      <LinkRow testID="profile-open-shelf" icon="time-outline" label={t('Ladenhüter')} value={stale ? String(stale) : t('keine')} onPress={() => router.push('/shelf')} />
      <LinkRow
        testID="profile-open-archived"
        icon="archive-outline"
        label={t('Aussortiert')}
        value={archived ? String(archived) : t('nichts')}
        onPress={() => router.push({ pathname: '/shelf', params: { tab: 'archived' } })}
      />

      {/* Einstellungen zugeklappt, damit das Profil kurz bleibt. */}
      <ExpandRow
        testID="profile-rotation-settings"
        icon="options-outline"
        label={t('Einstellungen')}
        value={
          staleNotify || dailyNotify || eveningNotify
            ? t('ab {months} Monaten · Hinweise an', { months: staleDays === 60 ? '2' : staleDays === 90 ? '3' : '6' })
            : t('ab {months} Monaten', { months: staleDays === 60 ? '2' : staleDays === 90 ? '3' : '6' })
        }
        divider>
        <Txt variant="label" style={styles.sub}>
          {t('Ladenhüter ab')}
        </Txt>
        {STALE_DAY_OPTIONS.map((d) => (
          <RadioRow
            key={d}
            testID={`stale-days-${d}`}
            label={d === 60 ? t('2 Monaten ohne Tragen') : d === 90 ? t('3 Monaten ohne Tragen') : t('6 Monaten ohne Tragen')}
            selected={staleDays === d}
            onPress={() => update({ staleDays: d })}
          />
        ))}

        <Txt variant="label" style={styles.sub}>
          {t('Benachrichtigungen')}
        </Txt>
        {available ? (
          <>
            <ToggleRow
              testID="notify-stale"
              label={t('Lange nicht getragen')}
              hint={t('Höchstens einmal pro Woche, mit „Outfit damit“ und „Aussortieren“')}
              value={staleNotify}
              onChange={(on) => void toggle('staleNotify', on)}
            />
            <ToggleRow
              testID="notify-daily"
              label={t('Outfit des Tages')}
              hint={t('Jeden Morgen um {hour}:15 Uhr', { hour: dailyHour })}
              value={dailyNotify}
              onChange={(on) => void toggle('dailyNotify', on)}
            />
            {dailyNotify ? (
              <View style={styles.hours}>
                {DAILY_HOURS.map((h) => (
                  <Pressable
                    key={h}
                    testID={`notify-hour-${h}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('{hour}:15 Uhr', { hour: h })}
                    accessibilityState={{ selected: dailyHour === h }}
                    onPress={() => update({ dailyHour: h })}
                    style={[styles.hour, dailyHour === h && styles.hourActive]}>
                    <Txt variant="small" style={{ color: dailyHour === h ? colors.onAccent : colors.text, fontWeight: '600' }}>
                      {h}:15
                    </Txt>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <ToggleRow
              testID="notify-evening"
              label={t('Outfit für morgen')}
              hint={t('Abends um {hour}:00 Uhr, nur wenn für morgen noch nichts geplant ist', { hour: eveningHour })}
              value={eveningNotify}
              onChange={(on) => void toggle('eveningNotify', on)}
            />
            {eveningNotify ? (
              <View style={styles.hours}>
                {EVENING_HOURS.map((h) => (
                  <Pressable
                    key={h}
                    testID={`notify-evening-hour-${h}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('{hour}:00 Uhr', { hour: h })}
                    accessibilityState={{ selected: eveningHour === h }}
                    onPress={() => update({ eveningHour: h })}
                    style={[styles.hour, eveningHour === h && styles.hourActive]}>
                    <Txt variant="small" style={{ color: eveningHour === h ? colors.onAccent : colors.text, fontWeight: '600' }}>
                      {h}:00
                    </Txt>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <Txt variant="small" muted testID="notify-unavailable">
            {t('Benachrichtigungen brauchen die aktuelle App-Version auf dem Handy. Die Ladenhüter-Liste funktioniert auch ohne.')}
          </Txt>
        )}
      </ExpandRow>
    </>
  );
}

/** Profil: eigene Anlässe verwalten. */
export function OccasionsSection() {
  const router = useRouter();
  const occasions = useWardrobe((s) => s.customOccasions);
  return (
    <>
      <Txt variant="small" muted>
        {t('Eigene Anlässe wie „Brunch mit der Familie“ oder „Sport“, mit eigenen Regeln.')}
      </Txt>
      {occasions.map((o) => (
        <LinkRow
          key={o.id}
          testID={`profile-occasion-${o.id}`}
          icon={o.icon as IconName}
          label={o.label}
          value={o.excludeTerms.length ? t('ohne {terms}', { terms: `${o.excludeTerms.slice(0, 2).join(', ')}${o.excludeTerms.length > 2 ? ' …' : ''}` }) : ''}
          onPress={() => router.push(`/occasion/${o.id}`)}
        />
      ))}
      <Button testID="profile-occasion-add" small variant="secondary" label={t('Anlass anlegen')} icon="add" onPress={() => router.push('/occasion/new')} />
      <CalendarToggle />
    </>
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

export function LinkRow({ icon, label, value, onPress, testID }: { icon: IconName; label: string; value?: string; onPress: () => void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={colors.text} />
      <Txt variant="body" style={{ flexShrink: 0 }}>
        {label}
      </Txt>
      <Txt variant="caption" numberOfLines={1} style={styles.linkValue}>
        {value}
      </Txt>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stats: { gap: spacing.sm },
  stat: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  sub: { marginTop: spacing.sm },
  link: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  linkValue: { flex: 1, textAlign: 'right' },
  flush: { marginHorizontal: 0 },
  hours: { flexDirection: 'row', gap: spacing.sm },
  hour: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surface },
  hourActive: { backgroundColor: colors.accent },
});

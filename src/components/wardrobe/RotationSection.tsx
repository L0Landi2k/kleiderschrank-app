import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { ExpandRow } from '@/components/ExpandRow';
import { Button, Notice, RadioRow, TextLink, ToggleRow, Txt, type IconName } from '@/components/ui';
import { formatPrice } from '@/domain/catalog';
import { paidFor } from '@/domain/quantity';
import { formatRange, soldTotal, wardrobeValue } from '@/domain/resale';
import { VALUE_TOTAL_MIN_ITEMS } from '@/domain/tasters';
import { NUDGE_KINDS, nudgeLabel } from '@/domain/nudges';
import { activeGarments, archivedGarments, STALE_DAY_OPTIONS, staleGarments } from '@/domain/rotation';
import { locale, t, tp } from '@/i18n';
import { calendarAvailable, calendarPermission, requestCalendar } from '@/services/calendar';
import { remindersAvailable, requestReminderPermission, syncReminders } from '@/services/reminders';
import { PlusRow } from '@/components/account/PlusRow';
import { useFeature } from '@/store/account';
import { useFamilyStore } from '@/store/family';
import { useReminders } from '@/store/reminders';
import { useSettings } from '@/store/settings';
import { useCurrentCustoms, useWardrobe } from '@/store/wardrobe';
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
  const paid = withPrice.reduce((sum, g) => sum + paidFor(g), 0);
  const valueIncluded = useFeature('value');
  if (!valueIncluded && active.length >= VALUE_TOTAL_MIN_ITEMS && value.mid > 0) {
    // Kostprobe ohne KI-Kosten: die Gesamtsumme aus der Erkennung. Werte je Teil und Verkaufen gibt es mit Plus.
    const rounded = Math.max(10, Math.round(value.mid / 10) * 10);
    return (
      <>
        <View>
          <Txt variant="display" testID="wardrobe-value-total">
            {t('rund {value}', { value: rounded.toLocaleString(locale(), { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }) })}
          </Txt>
          <Txt variant="caption">
            {tp(active.length, 'So viel ist dein Teil aus zweiter Hand ungefähr wert.', 'So viel sind deine {count} Teile aus zweiter Hand ungefähr wert.')}
          </Txt>
        </View>
        <PlusRow feature="value" testID="wardrobe-value-locked" text={t('Was jedes einzelne Teil wert ist und wie du Aussortiertes verkaufst, zeigt dir Plus.')} />
      </>
    );
  }
  if (!valueIncluded) {
    return (
      <PlusRow
        feature="value"
        testID="wardrobe-value-locked"
        text={tp(active.length, 'Was ist dein Teil aus zweiter Hand wert? Die Schätzung gibt es mit Plus.', 'Was sind deine {count} Teile aus zweiter Hand wert? Die Schätzung gibt es mit Plus.')}
      />
    );
  }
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

/** Profil: Ladenhüter, Aussortiertes und ab wann ein Teil als Ladenhüter gilt. Erinnerungen: `RemindersSection`. */
export function RotationSection() {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const { staleDays, set } = useReminders();
  const stale = staleGarments(garments, { staleDays, lastSuggested }).length;
  const archived = archivedGarments(garments).length;
  const months = staleDays === 60 ? '2' : staleDays === 90 ? '3' : '6';

  return (
    <>
      <LinkRow testID="profile-open-shelf" icon="time-outline" label={t('Ladenhüter')} value={stale ? String(stale) : t('keine')} onPress={() => router.push('/shelf')} />
      <LinkRow
        testID="profile-open-archived"
        icon="archive-outline"
        label={t('Aussortiert')}
        value={archived ? String(archived) : t('nichts')}
        divider
        onPress={() => router.push({ pathname: '/shelf', params: { tab: 'archived' } })}
      />
      <ExpandRow testID="profile-stale-days" icon="hourglass-outline" label={t('Ladenhüter ab')} value={t('ab {months} Monaten', { months })} divider>
        <Txt variant="small" muted>
          {t('Lange Ungetragenes kommt auf die Ladenhüter-Liste und öfter in die Vorschläge.')}
        </Txt>
        {STALE_DAY_OPTIONS.map((d) => (
          <RadioRow
            key={d}
            testID={`stale-days-${d}`}
            label={d === 60 ? t('2 Monaten ohne Tragen') : d === 90 ? t('3 Monaten ohne Tragen') : t('6 Monaten ohne Tragen')}
            selected={staleDays === d}
            onPress={() => {
              set({ staleDays: d });
              void syncReminders();
            }}
          />
        ))}
      </ExpandRow>
    </>
  );
}

/** Profil: Benachrichtigungen (Outfit des Tages, Outfit für morgen, Ladenhüter) mit Uhrzeit. */
export function RemindersSection() {
  const { staleNotify, dailyNotify, dailyHour, eveningNotify, eveningHour, nudgeOff, set } = useReminders();
  // Kinder-Hinweise nur zeigen, wenn es Kinderprofile gibt.
  const hasChildren = useFamilyStore((s) => !!s.info?.enabled && s.doc.children.some((c) => !c.deletedAt));
  const kinds = NUDGE_KINDS.filter((k) => k !== 'children' || hasChildren);
  const kindsOn = kinds.filter((k) => !nudgeOff.includes(k)).length;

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

  if (!remindersAvailable()) {
    return (
      <Txt variant="small" muted testID="notify-unavailable">
        {t('Benachrichtigungen brauchen die aktuelle App-Version auf dem Handy. Die Ladenhüter-Liste funktioniert auch ohne.')}
      </Txt>
    );
  }

  return (
    <>
      <ToggleRow
        testID="notify-daily"
        label={t('Outfit des Tages')}
        hint={t('Jeden Morgen um {hour}:15 Uhr', { hour: dailyHour })}
        value={dailyNotify}
        onChange={(on) => void toggle('dailyNotify', on)}
      />
      {dailyNotify ? (
        <HourPicker
          hours={DAILY_HOURS}
          value={dailyHour}
          minutes="15"
          testIDPrefix="notify-hour"
          onPick={(h) => update({ dailyHour: h })}
        />
      ) : null}
      <ToggleRow
        testID="notify-evening"
        label={t('Outfit für morgen')}
        hint={t('Abends um {hour}:00 Uhr, nur wenn für morgen noch nichts geplant ist', { hour: eveningHour })}
        value={eveningNotify}
        onChange={(on) => void toggle('eveningNotify', on)}
      />
      {eveningNotify ? (
        <HourPicker
          hours={EVENING_HOURS}
          value={eveningHour}
          minutes="00"
          testIDPrefix="notify-evening-hour"
          onPick={(h) => update({ eveningHour: h })}
        />
      ) : null}
      <ToggleRow
        testID="notify-stale"
        label={t('Lange nicht getragen')}
        hint={t('Höchstens einmal pro Woche, mit „Outfit damit“ und „Aussortieren“')}
        value={staleNotify}
        onChange={(on) => void toggle('staleNotify', on)}
      />
      <ExpandRow testID="notify-more" icon="notifications-outline" label={t('Weitere Hinweise')} value={t('{on} von {all}', { on: kindsOn, all: kinds.length })} divider>
        <Txt variant="small" muted>
          {t('Nur wenn sich etwas lohnt, höchstens einer am Tag und vier in der Woche, nie zwischen 21 und 7 Uhr. Öffnest du eine Art dreimal nicht, kommt sie seltener.')}
        </Txt>
        {kinds.map((kind) => (
          <ToggleRow
            key={kind}
            testID={`notify-nudge-${kind}`}
            label={nudgeLabel(kind)}
            value={!nudgeOff.includes(kind)}
            onChange={(on) => {
              if (on && !nudgeOff.includes(kind)) return;
              void (async () => {
                if (on && !(await requestReminderPermission())) return;
                update({ asked: true, nudgeOff: on ? nudgeOff.filter((k) => k !== kind) : [...nudgeOff, kind] });
              })();
            }}
          />
        ))}
      </ExpandRow>
    </>
  );
}

function HourPicker({
  hours,
  value,
  minutes,
  testIDPrefix,
  onPick,
}: {
  hours: readonly number[];
  value: number;
  minutes: '00' | '15';
  testIDPrefix: string;
  onPick: (hour: number) => void;
}) {
  return (
    <View style={styles.hours}>
      {hours.map((h) => (
        <Pressable
          key={h}
          testID={`${testIDPrefix}-${h}`}
          accessibilityRole="button"
          accessibilityLabel={minutes === '15' ? t('{hour}:15 Uhr', { hour: h }) : t('{hour}:00 Uhr', { hour: h })}
          accessibilityState={{ selected: value === h }}
          onPress={() => onPick(h)}
          style={[styles.hour, value === h && styles.hourActive]}>
          <Txt variant="small" style={{ color: value === h ? colors.onAccent : colors.text, fontWeight: '600' }}>
            {h}:{minutes}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

/** Profil: eigene Anlässe verwalten. */
export function OccasionsSection() {
  const router = useRouter();
  const occasions = useCurrentCustoms();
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

export function LinkRow({
  icon,
  label,
  value,
  onPress,
  testID,
  divider,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress: () => void;
  testID: string;
  /** Trennlinie über der Zeile (ab der zweiten Zeile einer Karte), wie bei `ExpandRow`. */
  divider?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.link, divider && styles.divider, pressed && { opacity: 0.6 }]}>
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
  link: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  linkValue: { flex: 1, textAlign: 'right' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flush: { marginHorizontal: 0 },
  hours: { flexDirection: 'row', gap: spacing.sm },
  hour: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surface },
  hourActive: { backgroundColor: colors.accent },
});

import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button, IconButton, Txt } from '@/components/ui';
import { pickDayOccasion, type CalendarEventLite, type DayPick } from '@/domain/calendarOccasion';
import { occasionLabel } from '@/domain/occasions';
import type { OccasionId } from '@/domain/types';
import { t } from '@/i18n';
import { calendarAvailable, calendarPermission, eventsBetween, requestCalendar } from '@/services/calendar';
import { useSettings } from '@/store/settings';
import { useCurrentCustoms, useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

/** Ab so vielen Tagen mit der App kommt das Angebot (oder früher, nach dem ersten Eintrag). */
const OFFER_AFTER_DAYS = 3;

function time(d: Date): string {
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Heutige Termine (nur wenn eingeschaltet und erlaubt), beim Öffnen von „Heute“ neu gelesen.
 * Liefert den Anlass-Vorschlag des Tages oder null.
 */
export function useCalendarToday(dayOffset = 0): DayPick | null {
  const on = useSettings((s) => s.calendarHints);
  const customs = useCurrentCustoms();
  const [events, setEvents] = useState<CalendarEventLite[] | null>(null);

  useFocusEffect(() => {
    if (!on || !calendarAvailable()) {
      setEvents(null);
      return;
    }
    let alive = true;
    void (async () => {
      // Erlaubnis entzogen: Zeile verschwindet einfach.
      if ((await calendarPermission()) !== 'granted') {
        if (alive) setEvents(null);
        return;
      }
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() + dayOffset);
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      const list = await eventsBetween(start, end).catch(() => []);
      if (alive) setEvents(list);
    })();
    return () => {
      alive = false;
    };
  });

  if (!events) return null;
  // Morgen: ab Tagesbeginn zählen (heute wäre „schon vorbei“ falsch).
  const ref = new Date();
  if (dayOffset) {
    ref.setHours(0, 0, 0, 0);
    ref.setDate(ref.getDate() + dayOffset);
  }
  return pickDayOccasion(events, ref, customs);
}

/** Eine schmale Zeile unter den Anlass-Chips: „Im Kalender: Dinner 19:30 · Ausgehen übernehmen“. */
export function CalendarLine({
  pick,
  current,
  onApply,
  style,
}: {
  pick: DayPick | null;
  current: OccasionId;
  onApply: (id: OccasionId) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const customs = useWardrobe((s) => s.customOccasions);
  if (!pick || pick.occasion === current) return null;
  const label = occasionLabel(pick.occasion, customs);
  if (!label) return null;
  const what = pick.start ? `${pick.keyword} ${time(pick.start)}` : pick.keyword;
  return (
    <Pressable
      testID="calendar-line"
      accessibilityRole="button"
      accessibilityLabel={t('Heute im Kalender: {what}. Anlass {label} übernehmen', { what, label })}
      onPress={() => onApply(pick.occasion)}
      style={({ pressed }) => [styles.line, pressed && { opacity: 0.6 }, style]}>
      <Ionicons name="calendar-outline" size={15} color={colors.highlight} />
      <Txt variant="small" numberOfLines={2} style={styles.text}>
        {t('Im Kalender: {what}', { what })}
        <Txt variant="small" style={styles.action}>
          {' · '}
          {t('{label} übernehmen', { label })}
        </Txt>
      </Txt>
    </Pressable>
  );
}

/** Steht das einmalige Kalender-Angebot an? Nur in der neuen App, nach ein paar Tagen bzw. dem ersten Eintrag. */
export function useCalendarOfferDue(blocked: boolean): boolean {
  const asked = useSettings((s) => s.calendarAsked);
  const loaded = useSettings((s) => s.loaded);
  const wearCount = useWardrobe((s) => s.wearLog.length);
  const firstAdded = useWardrobe((s) => s.garments.reduce((min, g) => (g.demo ? min : Math.min(min, g.createdAt)), Number.POSITIVE_INFINITY));
  if (blocked || !loaded || asked || !calendarAvailable()) return false;
  const daysWithApp = Number.isFinite(firstAdded) ? (Date.now() - firstAdded) / 86_400_000 : 0;
  return wearCount > 0 || daysWithApp >= OFFER_AFTER_DAYS;
}

/**
 * Einmaliges Angebot als schmale Zeile (keine zusätzliche Karte auf „Heute“). Der Systemdialog
 * kommt erst nach „Verbinden“.
 */
export function CalendarOffer({ style }: { style?: StyleProp<ViewStyle> }) {
  const setCalendarHints = useSettings((s) => s.setCalendarHints);
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    setBusy(true);
    const granted = await requestCalendar();
    await setCalendarHints(granted);
    setBusy(false);
  };

  // Eine Zeile: Symbol, kurzer Text, „Verbinden“ rechts, X.
  return (
    <View style={[styles.offer, style]} testID="calendar-offer">
      <Ionicons name="calendar-outline" size={18} color={colors.highlight} />
      <View style={styles.offerText}>
        <Txt variant="small" style={styles.offerTitle}>
          {t('Anlass aus dem Kalender?')}
        </Txt>
        <Txt variant="caption" numberOfLines={2}>
          {t('Termine bleiben auf dem Handy.')}
        </Txt>
      </View>
      <Button
        testID="calendar-offer-connect"
        small
        variant="secondary"
        label={t('Verbinden')}
        loading={busy}
        onPress={() => void connect()}
      />
      <IconButton testID="calendar-offer-dismiss" icon="close" size={18} label={t('Nicht jetzt')} color={colors.textMuted} onPress={() => void setCalendarHints(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  text: { flex: 1, color: colors.text },
  action: { color: colors.highlight, fontWeight: '600' },
  offer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  offerText: { flex: 1, minWidth: 0 },
  offerTitle: { color: colors.text, fontWeight: '600' },
});

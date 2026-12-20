import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, TextLink, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { useMailTrips, type MailTrip } from '@/services/trip/inbox';
import { prefillFromDraft, tripFormHref } from '@/services/trip/share';
import { colors, radius, spacing } from '@/theme';

import { formatRange } from './format';

function MailTripCard({ item, onDone }: { item: MailTrip; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const { draft } = item;
  const places = draft.places
    .map((p) => p.name)
    .filter(Boolean)
    .join(' → ');
  const when = draft.start ? formatRange(draft.start, draft.end ?? draft.start) : t('Datum noch offen');
  const open = async () => {
    setBusy(true);
    try {
      const prefill = await prefillFromDraft(draft);
      onDone();
      router.push(tripFormHref(prefill) as never);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.card} testID={`trip-mail-${item.id}`}>
      <View style={styles.head}>
        <Ionicons name="mail-open-outline" size={18} color={colors.highlight} />
        <Txt variant="caption" style={{ flex: 1 }}>
          {t('Aus deiner weitergeleiteten Buchung')}
        </Txt>
      </View>
      <Txt variant="title" numberOfLines={1}>
        {places}
      </Txt>
      <Txt variant="small" muted>
        {when}
      </Txt>
      <View style={styles.actions}>
        <Button
          testID={`trip-mail-open-${item.id}`}
          label={t('Koffer packen')}
          icon="briefcase-outline"
          small
          loading={busy}
          onPress={() => void open()}
        />
        <TextLink testID={`trip-mail-dismiss-${item.id}`} label={t('Verwerfen')} color={colors.textMuted} onPress={onDone} />
      </View>
    </View>
  );
}

/** Reisen aus weitergeleiteten Buchungsmails, oben auf „Koffer packen“. */
export function MailTripCards() {
  const { trips, dismiss } = useMailTrips();
  if (!trips.length) return null;
  return (
    <View style={styles.list}>
      {trips.map((item) => (
        <MailTripCard key={item.id} item={item} onDone={() => dismiss(item.id)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginTop: spacing.sm },
});

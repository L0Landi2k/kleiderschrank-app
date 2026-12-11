import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, TextLink, Txt } from '@/components/ui';
import { DEFAULT_LUGGAGE, LUGGAGE_LITERS, luggageLabel, packFill, type TripLuggage } from '@/domain/packing';
import { tripPieces } from '@/domain/trip';
import type { Garment, Trip } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, sizes, spacing } from '@/theme';

import { LuggagePicker } from './LuggagePicker';

const liters = (n: number) => t('{n} L', { n: Math.max(0, Math.round(n)) });

/** Farben der Füllstands-Abschnitte (Tokens, keine festen Werte). */
const SEGMENT = {
  clothes: colors.accent,
  shoes: colors.textMuted,
  extras: colors.borderStrong,
  other: colors.highlight,
} as const;

/**
 * Füllstand des Gepäcks: wie viel Kleidung, Schuhe, Extras und Kosmetik & Co. brauchen, was am
 * Reisetag getragen wird und ob alles passt. „Ändern“ öffnet die Gepäckwahl; jede Änderung packt neu.
 */
export function LuggageCard({ trip, garments, onChange }: { trip: Trip; garments: Garment[]; onChange: (l: TripLuggage) => void }) {
  const [editing, setEditing] = useState(false);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const pieces = tripPieces(trip)
    .map((id) => byId.get(id))
    .filter((g): g is Garment => !!g);

  if (!trip.luggage) {
    return (
      <View style={styles.card} testID="luggage-card">
        <View style={styles.head}>
          <Ionicons name="briefcase-outline" size={20} color={colors.text} />
          <Txt variant="title" style={{ flex: 1 }}>
            {t('Wie viel Platz hast du?')}
          </Txt>
        </View>
        {editing ? (
          <LuggagePicker value={DEFAULT_LUGGAGE} onChange={(l) => onChange(l)} testPrefix="trip-luggage" />
        ) : (
          <>
            <Txt variant="small" muted>
              {t('Sag uns, womit du reist. Dann packen wir passend: im Handgepäck mehr Kombinieren, im großen Koffer mehr Auswahl.')}
            </Txt>
            <Button
              testID="luggage-set"
              label={t('Gepäck festlegen')}
              icon="briefcase-outline"
              variant="secondary"
              onPress={() => setEditing(true)}
            />
          </>
        )}
      </View>
    );
  }

  const fill = packFill(trip.luggage, pieces, trip.extras);
  const over = fill.free < 0;
  const pct = (n: number) => `${Math.min(100, Math.max(0, (n / fill.capacity) * 100))}%` as const;
  const percent = Math.round(fill.ratio * 100);
  const legend = [
    { key: 'clothes', label: t('Kleidung'), value: fill.clothes },
    { key: 'shoes', label: t('Schuhe'), value: fill.shoes },
    { key: 'extras', label: t('Wäsche & Extras'), value: fill.extras },
    { key: 'other', label: t('Kosmetik & Co.'), value: fill.other },
  ] as const;

  return (
    <View style={styles.card} testID="luggage-card">
      <View style={styles.head}>
        <Ionicons name="briefcase-outline" size={20} color={colors.text} />
        <Txt variant="title" style={{ flex: 1 }} numberOfLines={1} testID="luggage-title">
          {t('{luggage} · {liters}', {
            luggage: luggageLabel(trip.luggage.size),
            liters: liters(LUGGAGE_LITERS[trip.luggage.size]),
          })}
        </Txt>
        <TextLink testID="luggage-edit" label={editing ? t('Fertig') : t('Ändern')} onPress={() => setEditing((e) => !e)} />
      </View>

      <View
        style={[styles.bar, over && styles.barOver]}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('Gepäck zu {percent} % voll', { percent })}
        testID="luggage-bar">
        <View style={[styles.seg, { width: pct(fill.other), backgroundColor: SEGMENT.other }]} />
        <View style={[styles.seg, { width: pct(fill.extras), backgroundColor: SEGMENT.extras }]} />
        <View style={[styles.seg, { width: pct(fill.shoes), backgroundColor: SEGMENT.shoes }]} />
        <View style={[styles.seg, { width: pct(fill.clothes), backgroundColor: SEGMENT.clothes }]} />
      </View>

      <Txt variant="small" style={over ? styles.overText : undefined} testID="luggage-status">
        {over
          ? t('Etwa {liters} zu viel. Wir wiederholen schon, was geht. Lass ein Teil zu Hause, trag mehr am Reisetag oder nimm größeres Gepäck.', {
              liters: liters(-fill.free),
            })
          : fill.free < fill.capacity * 0.08
            ? t('Zu {percent} % voll, passt knapp.', { percent })
            : t('Zu {percent} % voll, noch etwa {liters} frei.', {
                percent,
                liters: liters(fill.free),
              })}
      </Txt>

      <View style={styles.legend}>
        {legend.map((l) => (
          <View key={l.key} style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: SEGMENT[l.key] }]} />
            <Txt variant="caption">
              {l.label} {liters(l.value)}
            </Txt>
          </View>
        ))}
      </View>

      {fill.worn.length ? (
        <View style={styles.worn} testID="luggage-worn">
          <Ionicons name="walk-outline" size={16} color={colors.highlight} />
          <Txt variant="caption" style={{ flex: 1 }}>
            {t('Am Reisetag anziehen: {names}. Spart etwa {liters}.', {
              names: fill.worn.map((g) => g.name).join(', '),
              liters: liters(fill.wornLiters),
            })}
          </Txt>
        </View>
      ) : null}

      {editing ? <LuggagePicker value={trip.luggage} onChange={onChange} testPrefix="trip-luggage" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: {
    flexDirection: 'row',
    height: sizes.bar + 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  barOver: { borderWidth: 1.5, borderColor: colors.dislike },
  seg: { height: '100%' },
  overText: { color: colors.dislike },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
  worn: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
});

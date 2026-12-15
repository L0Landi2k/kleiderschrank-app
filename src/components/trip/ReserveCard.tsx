import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { TextLink, Txt, type IconName } from '@/components/ui';
import type { ReserveKind, ReserveSuggestion } from '@/domain/tripReserve';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

const KIND_ICON: Record<ReserveKind, IconName> = {
  rain: 'umbrella-outline',
  shoes: 'water-outline',
  warm: 'thermometer-outline',
};

/** Wie im Füllstand: ganze Liter, mindestens 1 („1 L“, „3 L“). */
const liters = (n: number) => t('{n} L', { n: Math.max(1, Math.round(n)) });

/**
 * „Für alle Fälle“: ein bis zwei Vorschläge, falls das Wetter umschlägt (Regen, kühler), jeweils mit
 * Begründung aus der Vorhersage. Einpacken legt das Teil als Reserve in den Koffer, „Nicht nötig“ blendet aus.
 */
export function ReserveCard({
  suggestions,
  onAccept,
  onSkip,
}: {
  suggestions: ReserveSuggestion[];
  onAccept: (s: ReserveSuggestion) => void;
  onSkip: (s: ReserveSuggestion) => void;
}) {
  if (!suggestions.length) return null;
  return (
    <View style={styles.card} testID="trip-reserve">
      <View style={styles.head}>
        <Ionicons name="shield-checkmark-outline" size={18} color={colors.highlight} />
        <Txt variant="title" style={{ flex: 1 }}>
          {t('Für alle Fälle')}
        </Txt>
      </View>
      <Txt variant="small" muted>
        {t('Falls das Wetter anders kommt als vorhergesagt. Wird nicht fest eingeplant, nur eingepackt.')}
      </Txt>
      {suggestions.map((s) => (
        <View key={s.kind} style={styles.row} testID={`trip-reserve-${s.kind}`}>
          <View style={styles.thumb}>
            {s.garment ? (
              <GarmentImage garment={s.garment} aspect={1} padding="10%" />
            ) : (
              <Ionicons name={KIND_ICON[s.kind]} size={24} color={colors.textMuted} />
            )}
          </View>
          <View style={styles.text}>
            <View style={styles.titleLine}>
              <Ionicons name={KIND_ICON[s.kind]} size={14} color={colors.textMuted} />
              <Txt variant="label" style={styles.kind}>
                {s.title}
              </Txt>
            </View>
            <Txt numberOfLines={1}>{s.garment?.name ?? s.extra?.label}</Txt>
            <Txt variant="caption" testID={`trip-reserve-reason-${s.kind}`}>
              {s.reason}
            </Txt>
            <Txt variant="caption" style={s.fits === false ? styles.tight : styles.size}>
              {s.fits === false
                ? t('+{liters}, passt nicht mehr ganz ins Gepäck. Eine Jacke lässt sich am Reisetag tragen.', { liters: liters(s.liters) })
                : t('+{liters} im Gepäck', { liters: liters(s.liters) })}
            </Txt>
            <View style={styles.actions}>
              <TextLink
                testID={`trip-reserve-accept-${s.kind}`}
                label={t('Einpacken')}
                accessibilityLabel={t('{name} für alle Fälle einpacken', { name: s.garment?.name ?? s.extra?.label ?? '' })}
                onPress={() => onAccept(s)}
              />
              <TextLink testID={`trip-reserve-skip-${s.kind}`} label={t('Nicht nötig')} color={colors.textMuted} onPress={() => onSkip(s)} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingTop: spacing.sm,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  text: { flex: 1, gap: spacing.xxs },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  kind: { color: colors.textMuted },
  size: { color: colors.textFaint },
  tight: { color: colors.warningText },
  actions: { flexDirection: 'row', gap: spacing.lg, paddingTop: spacing.xs },
});

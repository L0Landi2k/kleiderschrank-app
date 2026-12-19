import { StyleSheet, View } from 'react-native';

import { IconButton, Txt } from '@/components/ui';
import { setupProgress } from '@/domain/setup';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useAccount, useIsFree } from '@/store/account';
import { colors, radius, spacing } from '@/theme';

/**
 * Schmales Banner „Schrank-Aufbau“ über dem Raster: Stand, Fortschritt und was die
 * nächste Stufe bringt. Verschwindet, sobald die letzte Stufe erreicht ist.
 */
export function SetupCard({ garments, onAdd }: { garments: Garment[]; onAdd: () => void }) {
  const p = setupProgress(garments);
  // Kostenlose Stufe: kein Ziel zeigen, das über dem Platz im Schrank liegt (dann zählt der Platz).
  const free = useIsFree();
  const room = useAccount((s) => s.status?.quotas.find((q) => q.key === 'items')?.limit ?? null);
  if (!p.next) return null;
  const capped = free && room != null && p.next.count > room;
  if (capped && p.count >= room) return null;
  const total = capped ? room : p.next.count;
  const toNext = capped ? room - p.count : p.toNext;
  const progress = capped ? Math.min(1, p.count / room) : p.progress;
  const pieces = tp(toNext, '1 Teil', '{count} Teile');
  const gap = p.gaps[0];

  return (
    <View testID="setup-card" style={styles.card}>
      <View style={styles.body}>
        <View style={styles.head}>
          <Txt variant="label" style={styles.label}>
            {t('Schrank-Aufbau')}
          </Txt>
          <Txt variant="small" style={styles.count} numberOfLines={1}>
            {t('{count} von {total} Teilen', { count: p.count, total })}
          </Txt>
        </View>
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityLabel={t('Schrank-Aufbau: {count} von {total} Teilen', { count: p.count, total })}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
          <View style={[styles.fill, { width: `${Math.max(2, Math.round(progress * 100))}%` }]} />
        </View>
        <Txt variant="caption" numberOfLines={2} style={styles.next}>
          {capped ? t('Noch Platz für {pieces}. Mit Plus passt dein ganzer Schrank hinein.', { pieces }) : t('Noch {pieces} bis „{title}“', { pieces, title: p.next.title })}
        </Txt>
        {gap ? (
          <Txt variant="caption" numberOfLines={1}>
            {gap}
          </Txt>
        ) : null}
      </View>
      <IconButton testID="setup-add" icon="add" size={22} label={t('Teile hinzufügen')} filled onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    marginBottom: spacing.xs,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  body: { flex: 1, gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  label: { color: colors.highlight, flexShrink: 1 },
  count: { fontWeight: '600', flexShrink: 0 },
  track: { height: 3, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden', marginVertical: spacing.xxs },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.highlight },
  next: { color: colors.text },
});

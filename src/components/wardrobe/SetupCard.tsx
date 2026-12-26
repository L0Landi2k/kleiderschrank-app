import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { setupProgress } from '@/domain/setup';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useAccount, useIsFree } from '@/store/account';
import { colors, radius, spacing, tones } from '@/theme';

/**
 * Schmales Banner „Schrank-Aufbau“ über dem Raster: Stand, Fortschritt und was die
 * nächste Stufe bringt. Verschwindet, sobald die letzte Stufe erreicht ist.
 */
export function SetupCard({ garments }: { garments: Garment[] }) {
  const p = setupProgress(garments);
  // Kostenlose Stufe: kein Ziel zeigen, das über dem Platz im Schrank liegt (dann zählt der Platz).
  const free = useIsFree();
  const room = useAccount((s) => s.status?.quotas.find((q) => q.key === 'items')?.limit ?? null);
  if (!p.next) return null;
  const capped = free && room != null && p.next.count > room;
  if (capped && p.count >= room) return null;
  const total = capped ? room : p.next.count;
  const progress = capped ? Math.min(1, p.count / room) : p.progress;
  const pieces = capped ? tp(room - p.count, '1 Teil', '{count} Teile') : '';
  const gap = p.gaps[0];

  return (
    <View testID="setup-card" style={styles.card}>
      <View style={styles.body}>
        <View style={styles.head}>
          <Txt variant="small" style={styles.count} numberOfLines={1}>
            {t('{count} von {total} Teilen', { count: p.count, total })}
          </Txt>
          {capped ? null : (
            <Txt variant="caption" numberOfLines={1} style={styles.goal}>
              {t('Ziel: {title}', { title: p.next.title })}
            </Txt>
          )}
        </View>
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityLabel={t('Schrank-Aufbau: {count} von {total} Teilen', { count: p.count, total })}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
          <View style={[styles.fill, { width: `${Math.max(2, Math.round(progress * 100))}%` }]} />
        </View>
        {capped ? (
          <Txt variant="caption" numberOfLines={2} style={styles.next}>
            {t('Noch Platz für {pieces}. Mit Plus passt dein ganzer Schrank hinein.', { pieces })}
          </Txt>
        ) : null}
        {gap ? (
          <Txt variant="caption" numberOfLines={1}>
            {gap}
          </Txt>
        ) : null}
      </View>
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
  count: { fontWeight: '600', flexShrink: 0 },
  goal: { flexShrink: 1 },
  track: { height: 3, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden', marginVertical: spacing.xxs },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: tones.closet.mid },
  next: { color: colors.text },
});

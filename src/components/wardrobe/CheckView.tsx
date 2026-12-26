import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { gapImage } from '@/components/gaps/gapImages';
import { Chevron, PieceRow, Ring, ToneCard, ToneHead } from '@/components/tone';
import { Badge, Button, Txt } from '@/components/ui';
import { formatPrice, isoDate } from '@/domain/catalog';
import { USAGE_DAYS, wardrobeInsights } from '@/domain/habit';
import { laundryOn } from '@/domain/laundry';
import { wardrobeValue } from '@/domain/resale';
import { activeGarments, addDays, archivedGarments, staleGarments } from '@/domain/rotation';
import { GAPS_MIN_GARMENTS, wardrobeGaps } from '@/domain/wardrobeGaps';
import { locale, t, tp } from '@/i18n';
import { useFeature } from '@/store/account';
import { useReminders } from '@/store/reminders';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing, tones } from '@/theme';

import { Stat } from './NumbersScreen';

/** Zahl am Reiter „Check“: Teile, die auf eine Entscheidung warten. */
export function useCheckCount(): number {
  const garments = useWardrobe((s) => s.garments);
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const staleDays = useReminders((s) => s.staleDays);
  return staleGarments(garments, { staleDays, lastSuggested }).length;
}

/** Schrank → Check: pflegen, Wäsche, was fehlt, Zahlen, Aussortiertes. Alles auf dem Gerät gerechnet. */
export function CheckView({ onAdd }: { onAdd: () => void }) {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const profile = useWardrobe((s) => s.profile);
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const staleDays = useReminders((s) => s.staleDays);
  const valueIncluded = useFeature('value');

  const today = isoDate();
  const active = activeGarments(garments);
  const stale = staleGarments(garments, { today, staleDays, lastSuggested });
  // Stand für morgen, damit auch erscheint, was heute an war.
  const laundry = laundryOn(active, wearLog, addDays(today, 1), profile.laundryDays);
  const inLaundry = active.filter((g) => laundry.has(g.id));
  const archived = archivedGarments(garments).length;
  const gaps = wardrobeGaps(garments, profile.wardrobeType, 3, { hidden: profile.gapsHidden, saved: profile.gapsSaved });
  const insights = wardrobeInsights(garments, wearLog, today);
  const value = wardrobeValue(active);
  const favorite = [...active].filter((g) => g.wearCount > 0).sort((a, b) => b.wearCount - a.wearCount)[0];
  const small = active.length < GAPS_MIN_GARMENTS;
  const missing = GAPS_MIN_GARMENTS - active.length;
  const care = () => router.push('/shelf' as never);

  return (
    <ScrollView contentContainerStyle={styles.content} testID="check-scroll">
      {small ? (
        <ToneCard tone="closet" testID="check-start">
          <View style={styles.ringRow}>
            <Ring value={active.length / GAPS_MIN_GARMENTS} label={`${active.length} / ${GAPS_MIN_GARMENTS}`} tone="closet" />
            <View style={styles.ringText}>
              <Txt variant="title">{tp(missing, 'Noch 1 Teil bis zum Check', 'Noch {count} Teile bis zum Check')}</Txt>
              <Txt variant="small" style={styles.closetInk}>
                {t('Ab {count} Teilen siehst du, was deinem Schrank fehlt.', { count: GAPS_MIN_GARMENTS })}
              </Txt>
            </View>
          </View>
          <Button testID="check-add" icon="camera" label={t('Teile hinzufügen')} onPress={onAdd} />
        </ToneCard>
      ) : null}

      {stale.length ? (
        <ToneCard tone={small ? undefined : 'closet'} testID="check-care">
          <ToneHead
            tone="closet"
            colored={!small}
            icon="leaf"
            title={t('Schrank pflegen')}
            text={tp(stale.length, 'Ein Teil hängt seit über {days} Tagen', '{count} Teile hängen seit über {days} Tagen', { days: staleDays })}
          />
          <PieceRow garments={stale.map((s) => s.garment)} />
          <Button testID="check-care-start" label={stale.length <= 6 ? t('Jetzt durchgehen, 1 Minute') : t('Jetzt durchgehen')} onPress={care} />
        </ToneCard>
      ) : (
        <ToneCard
          tone={small ? undefined : 'closet'}
          testID="check-care"
          onPress={care}
          label={t('Schrank pflegen')}>
          <ToneHead
            tone="closet"
            colored={!small}
            icon={small ? 'leaf' : 'checkmark'}
            title={small ? t('Schrank pflegen') : t('Alles in Bewegung')}
            text={small ? t('Teile, die {days} Tage hängen, landen hier.', { days: staleDays }) : t('Kein Teil hängt länger als {days} Tage.', { days: staleDays })}
            right={<Chevron />}
          />
        </ToneCard>
      )}

      {inLaundry.length ? (
        <ToneCard testID="check-laundry" onPress={() => router.push('/shelf?tab=laundry' as never)} label={t('In der Wäsche, {count} Teile', { count: inLaundry.length })}>
          <ToneHead
            tone="closet"
            icon="water"
            title={t('In der Wäsche')}
            text={tp(inLaundry.length, 'Ein Teil pausiert in Vorschlägen', '{count} Teile pausieren in Vorschlägen')}
            right={
              <>
                <View style={{ width: LAUNDRY_WIDTH[Math.min(inLaundry.length, 3) - 1] }}>
                  <PieceRow garments={inLaundry} max={Math.min(inLaundry.length, 3)} />
                </View>
                <Chevron />
              </>
            }
          />
        </ToneCard>
      ) : null}

      {gaps.length ? (
        <ToneCard
          tone="tryOn"
          testID="check-gaps"
          onPress={() => router.push('/gaps' as never)}
          label={`${t('Was dir fehlt')}. ${t('{name}, passt zu {count} deiner Teile. Ansehen', { name: gaps[0].label, count: gaps[0].partners })}`}>
          <View style={styles.gap}>
            <View style={styles.gapText}>
              <Txt variant="small" style={styles.gapEyebrow}>
                {t('Was dir fehlt')}
              </Txt>
              <Txt variant="headline">{gaps[0].label}</Txt>
              <Txt variant="small" style={{ color: tones.tryOn.ink }}>
                {t('passt zu {count} deiner Teile', { count: gaps[0].partners })}
              </Txt>
              <View style={styles.gapButton}>
                <Txt variant="button">{gaps.length > 1 ? t('Alle {count} Ideen', { count: gaps.length }) : t('Idee ansehen')}</Txt>
              </View>
            </View>
            <View style={styles.gapImageBox}>
              <Image source={gapImage(gaps[0].id, profile.wardrobeType).source} style={styles.gapImage} contentFit="contain" transition={120} accessibilityLabel={t('Beispielbild: {name}', { name: gaps[0].label })} />
              <Badge label={t('Beispielbild')} style={styles.example} />
            </View>
          </View>
        </ToneCard>
      ) : null}

      <ToneCard testID="check-numbers" onPress={() => router.push('/numbers' as never)} label={t('Dein Schrank in Zahlen')}>
        {wearLog.length === 0 ? (
          <ToneHead tone="closet" icon="pie-chart" title={t('Dein Schrank in Zahlen')} text={t('Füllt sich ab dem ersten getragenen Outfit.')} right={<Chevron />} />
        ) : (
          <>
            <View style={styles.ringRow}>
              <Ring value={insights.usage} label={`${Math.round(insights.usage * 100)} %`} tone="closet" />
              <View style={styles.ringText}>
                <Txt variant="title">{t('Dein Schrank in Zahlen')}</Txt>
                <Txt variant="small" muted>
                  {t('{used} von {total} Teilen in den letzten {days} Tagen getragen', { used: insights.usedRecently, total: insights.total, days: USAGE_DAYS })}
                </Txt>
              </View>
              <Chevron />
            </View>
            <View style={styles.statRow}>
              {valueIncluded && value.high > 0 ? <Stat wide value={t('rund {value}', { value: roundedEuro(value.mid) })} label={t('Schrankwert')} /> : <Stat value={insights.neverWorn} label={t('Nie getragen')} />}
              {insights.costPerWear != null ? <Stat value={formatPrice(insights.costPerWear)} label={t('Ø pro Tragen')} /> : <Stat value={insights.wears} label={t('Einsätze')} />}
              {favorite ? <Stat value={favorite.subcategory || favorite.name} label={t('am häufigsten')} /> : null}
            </View>
          </>
        )}
      </ToneCard>

      {archived ? (
        <ToneCard testID="check-archived" onPress={() => router.push('/shelf?tab=archived' as never)} label={t('Aussortiert, {count} Teile', { count: archived })}>
          <ToneHead
            tone="closet"
            icon="archive"
            title={t('Aussortiert')}
            right={
              <>
                <Txt variant="small" muted>
                  {tp(archived, '{count} Teil', '{count} Teile')}
                </Txt>
                <Chevron />
              </>
            }
          />
        </ToneCard>
      ) : null}
    </ScrollView>
  );
}

/** Auf zehn Euro gerundet: Die Schätzung soll nicht genauer aussehen, als sie ist. */
function roundedEuro(value: number): string {
  return Math.max(10, Math.round(value / 10) * 10).toLocaleString(locale(), { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
}

/** Breite der kleinen Bilder bei ein, zwei und drei Teilen. */
const LAUNDRY_WIDTH = [40, 84, 112] as const;

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  ringRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  ringText: { flex: 1, gap: spacing.xxs },
  closetInk: { color: tones.closet.ink },
  gap: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md },
  gapText: { flex: 1.2, gap: spacing.xs, alignItems: 'flex-start' },
  gapEyebrow: { fontWeight: '600', color: tones.tryOn.ink },
  gapButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg, marginTop: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.bg },
  gapImageBox: { flex: 1, minHeight: 150, gap: spacing.xs, alignItems: 'center' },
  gapImage: { flex: 1, width: '100%' },
  example: { backgroundColor: colors.bg },
  statRow: { flexDirection: 'row', gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderStrong, paddingTop: spacing.md },
});

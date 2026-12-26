import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Ring, ToneCard, ToneHead } from '@/components/tone';
import { TripTopBar } from '@/components/trip/TripTopBar';
import { Button, Card, Screen, SectionTitle, Txt } from '@/components/ui';
import { paidFor } from '@/domain/quantity';
import { formatPrice, isoDate } from '@/domain/catalog';
import { USAGE_DAYS, wardrobeInsights, wearStreak } from '@/domain/habit';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, opacity, radius, spacing } from '@/theme';

import { ValueSection } from './RotationSection';

const TOP = 5;
const TILE = 112;

/** „Dein Schrank in Zahlen“: Nutzung, Wert, Lieblinge und Kosten pro Tragen. Nur aus Bestand und Trage-Log gerechnet. */
export function NumbersScreen() {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const today = isoDate();
  const insights = wardrobeInsights(garments, wearLog, today);
  const streak = wearStreak(wearLog, today);
  const topWorn = garments
    .filter((g) => g.wearCount > 0)
    .sort((a, b) => b.wearCount - a.wearCount)
    .slice(0, TOP);
  const costPerWear = topWorn.filter((g) => g.price != null && g.price > 0);
  const openGarment = (g: Garment) => router.push(`/garment/${g.id}` as never);
  const pct = `${Math.round(insights.usage * 100)} %`;

  return (
    <Screen>
      <TripTopBar title={t('Dein Schrank in Zahlen')} fallback="/?view=check" />
      <ScrollView contentContainerStyle={styles.content} testID="numbers-scroll">
        {wearLog.length === 0 ? (
          <ToneCard tone="closet" testID="numbers-intro">
            <ToneHead tone="closet" colored icon="pie-chart" title={t('Füllt sich ab dem ersten Outfit')} text={t('Trag ein, was du anhast. Dann siehst du deine Lieblingsteile, die Kosten pro Tragen und was nur hängt.')} />
            <Button testID="numbers-start" label={t('Zum heutigen Vorschlag')} onPress={() => router.navigate('/(tabs)/today' as never)} />
          </ToneCard>
        ) : (
          <ToneCard tone="closet" testID="usage-card">
            <View style={styles.usage}>
              <Ring value={insights.usage} label={pct} tone="closet" />
              <Txt style={{ flex: 1 }}>
                {t('{used} von {total} Teilen in den letzten {days} Tagen getragen', { used: insights.usedRecently, total: insights.total, days: USAGE_DAYS })}
              </Txt>
            </View>
            <View style={styles.statRow}>
              <Stat value={streak.daysLogged} label={t('Tage erfasst')} />
              <Stat value={insights.neverWorn} label={t('Nie getragen')} />
              {insights.costPerWear != null ? (
                <Stat value={formatPrice(insights.costPerWear)} label={t('Ø pro Tragen')} />
              ) : insights.topColor ? (
                <Stat value={insights.topColor.label} label={t('Lieblingsfarbe')} />
              ) : (
                <Stat value={insights.wears} label={t('Einsätze')} />
              )}
            </View>
          </ToneCard>
        )}

        <SectionTitle style={styles.flush}>{t('Schrankwert')}</SectionTitle>
        <Card soft>
          <ValueSection />
        </Card>

        {topWorn.length ? (
          <>
            <SectionTitle style={styles.flush}>{t('Am häufigsten getragen')}</SectionTitle>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow} style={styles.bleed}>
              {topWorn.map((g) => (
                <Pressable key={g.id} testID={`top-${g.id}`} accessibilityRole="button" accessibilityLabel={g.name} onPress={() => openGarment(g)} style={({ pressed }) => [styles.tile, pressed && { opacity: opacity.pressed }]}>
                  <GarmentImage garment={g} style={styles.tileImage} />
                  <Txt variant="small" numberOfLines={1} style={styles.tileName}>
                    {g.name}
                  </Txt>
                  <Txt variant="caption" numberOfLines={1}>
                    {t('{count}× getragen', { count: g.wearCount })}
                  </Txt>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {costPerWear.length ? (
          <>
            <SectionTitle style={styles.flush}>{t('Kosten pro Tragen')}</SectionTitle>
            <View>
              {costPerWear.map((g) => (
                <Pressable
                  key={g.id}
                  testID={`cpw-${g.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('{name}: {price} pro Tragen', { name: g.name, price: formatPrice(paidFor(g) / g.wearCount) })}
                  onPress={() => openGarment(g)}
                  style={({ pressed }) => [styles.cpwRow, pressed && { opacity: opacity.pressed }]}>
                  <View style={styles.cpwThumb}>
                    <GarmentImage garment={g} aspect={1} padding="10%" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt variant="small" numberOfLines={1}>
                      {g.name}
                    </Txt>
                    <Txt variant="caption">{t('{price} · {count}× getragen', { price: formatPrice(paidFor(g)), count: g.wearCount })}</Txt>
                  </View>
                  <Txt variant="button">{formatPrice(paidFor(g) / g.wearCount)}</Txt>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** Kennzahl: Serifen-Zahl, darunter eine kurze Beschriftung in einer Zeile. */
export function Stat({ value, label, wide }: { value: number | string; label: string; wide?: boolean }) {
  return (
    <View style={[styles.stat, wide && styles.statWide]}>
      <Txt variant="headline" numberOfLines={1} adjustsFontSizeToFit style={styles.statValue}>
        {value}
      </Txt>
      <Txt variant="caption" numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxl, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  flush: { paddingHorizontal: 0 },
  usage: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  statRow: { flexDirection: 'row', gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderStrong, paddingTop: spacing.md },
  stat: { flex: 1, minWidth: 0 },
  statWide: { flex: 1.35 },
  statValue: { fontSize: 20, lineHeight: 26 },
  bleed: { marginHorizontal: -spacing.lg },
  tileRow: { paddingHorizontal: spacing.lg, gap: spacing.md },
  tile: { width: TILE },
  tileImage: { borderRadius: radius.md },
  tileName: { marginTop: spacing.sm },
  cpwRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  cpwThumb: { width: 44, borderRadius: radius.sm, overflow: 'hidden' },
});

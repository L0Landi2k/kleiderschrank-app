import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Button, EmptyState, IconButton, Screen, Txt } from '@/components/ui';
import { formatPrice, isoDate } from '@/domain/catalog';
import { LAUNDRY_DAYS, LAUNDRY_RHYTHMS, laundryOn } from '@/domain/laundry';
import { quantityOf } from '@/domain/quantity';
import { estimateResale, formatRange, soldTotal, wardrobeValue } from '@/domain/resale';
import { activeGarments, addDays, archivedGarments } from '@/domain/rotation';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { CareScreen } from './CareScreen';
import { formatDay } from './GarmentDetail';
import { confirmAction } from './confirm';
import { Segmented } from './fields';

type Tab = 'laundry' | 'archived';

/** `/shelf`: „Schrank pflegen“ (ohne Angabe), Wäsche (`tab=laundry`) oder Aussortiertes (`tab=archived`). */
export function ShelfScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return tab === 'laundry' || tab === 'archived' ? <ShelfList tab={tab} /> : <CareScreen />;
}

function ShelfList({ tab }: { tab: Tab }) {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  const laundryDays = useWardrobe((s) => s.profile.laundryDays) ?? LAUNDRY_DAYS;
  const wearLog = useWardrobe((s) => s.wearLog);

  const today = isoDate();
  // Stand für morgen, damit auch erscheint, was heute an war.
  const laundry = laundryOn(activeGarments(garments), wearLog, addDays(today, 1), laundryDays);
  const inLaundry = garments.filter((g) => laundry.has(g.id)).sort((a, b) => (laundry.get(a.id)!.backOn < laundry.get(b.id)!.backOn ? -1 : 1));
  const archived = archivedGarments(garments);
  const unsold = archived.filter((g) => g.soldPrice == null);
  const value = wardrobeValue(unsold);
  const sold = soldTotal(archived);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/?view=check' as never));
  const open = (g: Garment) => router.push(`/garment/${g.id}`);
  const store = useWardrobe.getState;

  const remove = async (g: Garment) => {
    const ok = await confirmAction(t('Endgültig löschen?'), t('„{name}“ wird mit allen Daten entfernt.', { name: g.name }), t('Löschen'));
    if (ok) store().removeGarment(g.id);
  };

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="shelf-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} style={styles.iconBtn} />
        <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
          {tab === 'laundry' ? t('In der Wäsche') : t('Aussortiert')}
        </Txt>
        <View style={styles.iconBtn} />
      </View>
      {tab === 'laundry' ? (
        <View style={[styles.tabs, styles.rhythm]}>
          <Txt variant="label">{t('Ich wasche etwa alle')}</Txt>
          <Segmented
            testIDPrefix="laundry-rhythm"
            options={LAUNDRY_RHYTHMS.map((days) => ({ value: days as number, label: t('{days} Tage', { days }) }))}
            value={laundryDays}
            onChange={(days) => store().setProfile({ laundryDays: days })}
          />
        </View>
      ) : null}

      {tab === 'laundry' ? (
        inLaundry.length === 0 ? (
          <EmptyState
            icon="water-outline"
            title={t('Alles sauber')}
            text={t('Was du als getragen markierst und nach dem Tragen gewaschen wird, wartet hier ein paar Tage, bis es wieder vorgeschlagen wird.')}
          />
        ) : (
          <ScrollView contentContainerStyle={styles.list} testID="shelf-laundry-list">
            <Txt variant="small" muted style={styles.listIntro}>
              {t('So lange pausieren Hemden, Shirts und Kleider nach dem Tragen, Hosen und Strick erst nach mehrmals.')}
            </Txt>
            <Button
              testID="laundry-all-clean"
              small
              variant="secondary"
              label={t('Alles wieder sauber')}
              icon="checkmark"
              onPress={() => store().markClean(inLaundry.map((g) => g.id))}
              style={styles.allClean}
            />
            {inLaundry.map((g) => (
              <View key={g.id} style={[styles.row, styles.item]} testID={`shelf-laundry-${g.id}`}>
                <Thumb garment={g} onPress={() => open(g)} />
                <View style={styles.rowBody}>
                  <Txt variant="small" style={styles.name} numberOfLines={2}>
                    {g.name}
                  </Txt>
                  <Txt variant="caption">{t('Wieder da ab {date}', { date: formatDay(laundry.get(g.id)!.backOn) })}</Txt>
                  <View style={styles.actions}>
                    <Button testID={`laundry-clean-${g.id}`} small variant="secondary" label={quantityOf(g) > 1 ? t('Alle wieder sauber') : t('Ist wieder sauber')} onPress={() => store().markClean([g.id])} style={styles.action} />
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>
        )
      ) : archived.length === 0 ? (
        <EmptyState
          icon="archive-outline"
          title={t('Nichts aussortiert')}
          text={t('Aussortierte Teile bleiben hier gespeichert, mit Wertschätzung und fertigem Anzeigentext für Vinted, eBay und Kleinanzeigen.')}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.list} testID="shelf-archived-list">
          <View style={styles.summary}>
            <View style={styles.summaryItem}>
              <Txt variant="label" muted>
                {t('Geschätzter Verkaufswert')}
              </Txt>
              <Txt variant="headline" testID="shelf-value">
                {unsold.length ? formatRange(value) : '–'}
              </Txt>
            </View>
            {sold.count ? (
              <View style={styles.summaryItem}>
                <Txt variant="label" muted>
                  {t('Schon verkauft')}
                </Txt>
                <Txt variant="headline" testID="shelf-sold">
                  {formatPrice(sold.sum)}
                </Txt>
              </View>
            ) : null}
          </View>
          {archived.map((g) => (
            <View key={g.id} style={[styles.row, styles.item]} testID={`shelf-archived-${g.id}`}>
              <Thumb garment={g} onPress={() => open(g)} />
              <View style={styles.rowBody}>
                <View style={styles.rowHead}>
                  <View style={{ flex: 1, gap: spacing.xxs }}>
                    <Txt variant="small" style={styles.name} numberOfLines={2}>
                      {g.name}
                    </Txt>
                    <Txt variant="caption" numberOfLines={1}>
                      {g.soldPrice != null
                        ? t('Verkauft für {price}', { price: formatPrice(g.soldPrice) })
                        : t('Wert {range}', { range: formatRange(estimateResale(g)) })}
                    </Txt>
                  </View>
                  {/* Löschen leise oben rechts, damit die Hauptaktionen in eine Zeile passen. */}
                  <IconButton
                    testID={`shelf-delete-${g.id}`}
                    icon="trash-outline"
                    size={18}
                    color={colors.textMuted}
                    label={t('{name} endgültig löschen', { name: g.name })}
                    onPress={() => void remove(g)}
                    style={styles.delete}
                  />
                </View>
                <View style={styles.actions}>
                  <Button
                    testID={`shelf-restore-${g.id}`}
                    small
                    variant="secondary"
                    label={t('Zurückholen')}
                    onPress={() => store().restoreGarment(g.id)}
                    style={styles.action}
                  />
                  {g.soldPrice == null ? (
                    <Button testID={`shelf-sell-${g.id}`} small variant="secondary" label={t('Verkaufshilfe')} onPress={() => open(g)} style={styles.action} />
                  ) : null}
                </View>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </Screen>
  );
}

function Thumb({ garment, onPress }: { garment: Garment; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('{name} öffnen', { name: garment.name })} onPress={onPress} style={styles.thumb}>
      <GarmentImage garment={garment} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52, gap: spacing.xs },
  iconBtn: { width: 44, height: 44 },
  tabs: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  list: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxl * 2, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  summary: {
    flexDirection: 'row',
    gap: spacing.lg,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.canvas,
    borderRadius: radius.lg,
  },
  summaryItem: { flex: 1, gap: spacing.xs },
  listIntro: { paddingBottom: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  // Einträge als ruhige Liste mit Haarlinien statt einzelner Karten.
  item: { gap: spacing.md, paddingVertical: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rhythm: { gap: spacing.sm, paddingTop: spacing.sm },
  allClean: { alignSelf: 'flex-start', marginTop: spacing.sm },
  action: { flex: 1, paddingHorizontal: spacing.sm },
  thumb: { width: 84, borderRadius: radius.xs, overflow: 'hidden' },
  rowBody: { flex: 1, gap: spacing.xxs, paddingTop: spacing.xxs },
  name: { fontWeight: '600' },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  delete: { marginTop: -spacing.sm, marginRight: -spacing.sm },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
});

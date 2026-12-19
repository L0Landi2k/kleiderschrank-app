import { useState } from 'react';
import { FlatList, ScrollView, StyleSheet, View } from 'react-native';

import { FeatureGate } from '@/components/account/FeatureGate';
import { GarmentImage } from '@/components/GarmentImage';
import { TopBar } from '@/components/market/parts';
import { Chip, EmptyState, Screen, Txt } from '@/components/ui';
import { CATEGORY_LABEL } from '@/domain/catalog';
import { CATEGORIES, type Category } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useHousehold, usePartnerWardrobe } from '@/services/household';
import { MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

/** Schrank des Partners ansehen (nur lesen): die geteilten Teile nach Kategorie. */
export function PartnerWardrobeScreen() {
  return (
    <FeatureGate feature="partner" title={t('Partner & Familie')} icon="people-outline" back>
      <Inner />
    </FeatureGate>
  );
}

function Inner() {
  const partner = useHousehold()?.partner;
  const name = partner?.name ?? '';
  const { garments, progress } = usePartnerWardrobe();
  const [category, setCategory] = useState<Category | null>(null);
  const present = CATEGORIES.filter((c) => garments.some((g) => g.category === c));
  const shown = category ? garments.filter((g) => g.category === category) : garments;
  return (
    <Screen>
      <TopBar title={partner ? t('{name}s Schrank', { name }) : t('Partner & Familie')} testID="partner-wardrobe" fallback="/household" />
      {!partner?.shareWardrobe || !partner.wardrobe ? (
        <EmptyState icon="time-outline" title={t('{name} teilt gerade nichts', { name })} />
      ) : !garments.length ? (
        <EmptyState
          icon="cloud-download-outline"
          title={t('{name}s Schrank wird geladen', { name })}
          text={progress ? t('{done} von {total} Bildern', { done: progress.done, total: progress.total }) : undefined}
        />
      ) : (
        <FlatList
          testID="partner-wardrobe-list"
          data={shown}
          keyExtractor={(g) => g.id}
          numColumns={3}
          contentContainerStyle={styles.list}
          columnWrapperStyle={styles.rowGap}
          ListHeaderComponent={
            <View style={styles.head}>
              <Txt variant="caption">
                {tp(garments.length, 'Ein geteiltes Teil. Nur zum Ansehen.', '{count} geteilte Teile. Nur zum Ansehen.')}
                {progress ? ` ${t('{done} von {total} Bildern', { done: progress.done, total: progress.total })}` : ''}
              </Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsScroll}>
                <Chip testID="partner-cat-all" label={t('Alle')} selected={!category} onPress={() => setCategory(null)} />
                {present.map((c) => (
                  <Chip key={c} testID={`partner-cat-${c}`} label={CATEGORY_LABEL[c]} selected={category === c} onPress={() => setCategory(c)} />
                ))}
              </ScrollView>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.cell} testID={`partner-garment-${item.id}`}>
              <GarmentImage garment={item} style={styles.tile} />
              <Txt variant="caption" numberOfLines={1}>
                {item.name}
              </Txt>
            </View>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  rowGap: { gap: spacing.sm },
  head: { gap: spacing.md, marginBottom: spacing.xs },
  chipsScroll: { marginHorizontal: -spacing.lg, flexGrow: 0 },
  chips: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  cell: { flex: 1 / 3, maxWidth: '32%', gap: spacing.xs },
  tile: { borderRadius: radius.md },
});

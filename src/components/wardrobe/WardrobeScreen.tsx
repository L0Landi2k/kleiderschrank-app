import { PersonSwitcher } from '@/components/family/PersonSwitcher';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ProductCard } from '@/components/ProductCard';
import { Button, EmptyState, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { isAiConfigured, useSettings } from '@/store/settings';
import { isoDate } from '@/domain/catalog';
import { laundryOn } from '@/domain/laundry';
import { addDays, staleGarments } from '@/domain/rotation';
import { useReminders } from '@/store/reminders';
import { useShopTryOns } from '@/services/shop/tryOn';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, GUTTER, MAX_CONTENT_WIDTH, radius, shadow, spacing } from '@/theme';

import { LimitNotice } from '@/components/account/LimitNotice';
import { BackupOffer } from '@/components/backup/BackupOffer';
import { SeasonSwapNotice } from './SeasonSwapNotice';

import { CategoryTabs } from './CategoryTabs';
import { EmptyWardrobe } from './EmptyWardrobe';
import { SearchField } from './fields';
import { FilterButton, FilterPanel } from './FilterPanel';
import { MailPendingBanner } from '@/components/mail/MailPendingBanner';
import { QuickImportStatus } from './QuickImportStatus';
import { SetupCard } from './SetupCard';
import { applyFilter, presentColors, useWardrobeFilter } from './useWardrobeFilter';

const COLUMN_GAP = spacing.md;
const FAB_SIZE = 52;

export function WardrobeScreen() {
  const router = useRouter();
  const garments = useActiveGarments();
  const archivedCount = useWardrobe((s) => s.garments.length) - garments.length;
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const staleDays = useReminders((s) => s.staleDays);
  const hydrated = useWardrobe((s) => s.hydrated);
  const toggleFavorite = useWardrobe((s) => s.toggleFavorite);
  const apiKey = useSettings((s) => s.apiKey);
  const settingsLoaded = useSettings((s) => s.loaded);
  const wearLog = useWardrobe((s) => s.wearLog);
  const laundryDays = useWardrobe((s) => s.profile.laundryDays);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const { width } = useWindowDimensions();
  const { filter, update, activeCount, reset } = useWardrobeFilter();
  const [filterOpen, setFilterOpen] = useState(false);
  const [showStored, setShowStored] = useState(false);
  const listRef = useRef<FlatList<Garment>>(null);
  const prevCount = useRef(garments.length);

  // Neu hinzugefügte Teile stehen oben: nach dem Hinzufügen nach oben scrollen.
  useEffect(() => {
    if (garments.length > prevCount.current) listRef.current?.scrollToOffset({ offset: 0, animated: false });
    prevCount.current = garments.length;
  }, [garments.length]);

  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH);
  const columns = contentWidth >= 600 ? 3 : 2;
  const itemWidth = Math.floor((contentWidth - GUTTER * 2 - COLUMN_GAP * (columns - 1)) / columns);

  // Eingelagertes (Saisonwechsel) nur auf Wunsch; die Zeile unter dem Raster schaltet um.
  const storedCount = garments.filter((g) => g.storedAt).length;
  // Stand für morgen, wie in der Wäsche-Liste und am Teil.
  const laundry = laundryOn(garments, wearLog, addDays(isoDate(), 1), laundryDays);
  const visible = showStored ? garments : garments.filter((g) => !g.storedAt);
  const { items, counts } = applyFilter(visible, filter, customOccasions);
  // Shop-Anproben: Einstieg nur, wenn es welche gibt; Zahl = Merkliste.
  const shopCount = useShopTryOns((s) => s.items.length);
  const savedCount = useShopTryOns((s) => s.items.filter((i) => i.saved && !i.adoptedId).length);
  const openShop = shopCount ? () => router.push('/shop' as never) : undefined;
  const staleCount = staleGarments(garments, { staleDays, lastSuggested }).length;
  const colorsPresent = presentColors(garments);
  const add = () => router.push('/add');
  // Aufbau-Karte nur in der ungefilterten Ansicht, damit sie Suchergebnisse nicht nach unten schiebt.
  const unfiltered = !filter.query.trim() && filter.category === 'all' && activeCount === 0;

  const aiNotice =
    settingsLoaded && !isAiConfigured({ apiKey }) ? (
      <View>
        <Notice
          style={styles.notice}
          icon="key-outline"
          text={t('Für die automatische Erkennung fehlt noch der API-Schlüssel.')}
          action={
            <TextLink
              testID="notice-open-profile"
              accessibilityLabel={t('Zum Profil, API-Schlüssel eintragen')}
              label={t('Einrichten')}
              color={colors.warningText}
              onPress={() => router.navigate('/profile')}
            />
          }
        />
      </View>
    ) : null;

  if (!hydrated) {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  if (garments.length === 0) {
    return (
      <Screen>
        <TopBar count={0} onAdd={add} onShelf={archivedCount ? () => router.push('/shelf') : undefined} onShop={openShop} shopBadge={savedCount} />
        {aiNotice ? <View style={styles.chrome}>{aiNotice}</View> : null}
        <QuickImportStatus />
        <MailPendingBanner />
        <EmptyWardrobe onAdd={add} />
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar
        count={garments.length}
        shown={items.length}
        onShelf={() => router.push('/shelf')}
        shelfBadge={staleCount}
        onShop={openShop}
        shopBadge={savedCount}
      />
      <View style={styles.chrome}>
        <PersonSwitcher />
        {aiNotice}
        {!wardrobeType ? (
          <View>
            <Notice
              style={styles.notice}
              icon="people-outline"
              text={t('Schranktyp noch nicht gewählt: Damen, Herren oder Individuell.')}
              action={
                <TextLink
                  testID="notice-wardrobe-type"
                  accessibilityLabel={t('Zum Profil, Schranktyp wählen')}
                  label={t('Wählen')}
                  color={colors.warningText}
                  onPress={() => router.navigate('/profile')}
                />
              }
            />
          </View>
        ) : null}
        <LimitNotice />
        <SeasonSwapNotice />
        <BackupOffer />
        <View style={styles.searchRow}>
          <View style={{ flex: 1 }}>
            <SearchField testID="search-input" value={filter.query} onChangeText={(query) => update({ query })} placeholder={t('Suchen: Name, Marke, Art, Tag')} />
          </View>
          <FilterButton activeCount={activeCount} open={filterOpen} onToggle={() => setFilterOpen((o) => !o)} />
        </View>
      </View>
      <CategoryTabs value={filter.category} counts={counts} onChange={(category) => update({ category })} />
      {filterOpen ? (
        <FilterPanel filter={filter} update={update} colorsPresent={colorsPresent} activeCount={activeCount} reset={reset} />
      ) : null}
      <QuickImportStatus />
      <MailPendingBanner />

      <FlatList
        key={`cols-${columns}`}
        ref={listRef}
        testID="wardrobe-grid"
        data={items}
        numColumns={columns}
        keyExtractor={(g) => g.id}
        columnWrapperStyle={{ gap: COLUMN_GAP }}
        contentContainerStyle={styles.grid}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={8}
        windowSize={7}
        ListHeaderComponent={unfiltered ? <SetupCard garments={garments} onAdd={add} /> : undefined}
        ListFooterComponent={
          storedCount ? (
            <View style={styles.storedRow} testID="stored-row">
              <Ionicons name="archive-outline" size={16} color={colors.textMuted} />
              <Txt variant="caption">{tp(storedCount, 'Ein Teil eingelagert', '{count} Teile eingelagert')}</Txt>
              <TextLink
                testID="stored-toggle"
                accessibilityLabel={showStored ? t('Eingelagerte Teile ausblenden') : t('Eingelagerte Teile zeigen')}
                label={showStored ? t('Ausblenden') : t('Zeigen')}
                onPress={() => setShowStored((v) => !v)}
              />
            </View>
          ) : undefined
        }
        renderItem={({ item }: { item: Garment }) => (
          <View style={{ width: itemWidth }}>
            <ProductCard
              garment={item}
              inLaundry={laundry.has(item.id)}
              onPress={() => router.push(`/garment/${item.id}`)}
              onToggleFavorite={() => toggleFavorite(item.id)}
            />
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="search-outline"
            title={t('Keine Teile gefunden')}
            text={t('Passe die Suche oder die Filter an.')}
            action={
              <Button
                testID="filter-reset-empty"
                variant="secondary"
                small
                label={t('Alles anzeigen')}
                onPress={() => {
                  reset();
                  update({ query: '', category: 'all' });
                }}
              />
            }
          />
        }
      />

      <Pressable
        testID="add-fab"
        accessibilityRole="button"
        accessibilityLabel={t('Teil hinzufügen')}
        onPress={add}
        style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.96 }] }]}>
        <Ionicons name="add" size={28} color={colors.onAccent} />
      </Pressable>
    </Screen>
  );
}

function TopBar({
  count,
  shown = count,
  onAdd,
  onShelf,
  shelfBadge = 0,
  onShop,
  shopBadge = 0,
}: {
  count: number;
  /** Anzahl nach Suche/Filter; weicht sie ab, steht „12 von 31“ unter dem Titel. */
  shown?: number;
  /** Nur im leeren Schrank: sonst übernimmt der schwebende Knopf unten rechts. */
  onAdd?: () => void;
  onShelf?: () => void;
  shelfBadge?: number;
  /** Merkliste und zuletzt anprobierte Shop-Teile. */
  onShop?: () => void;
  shopBadge?: number;
}) {
  return (
    <View style={styles.topBar}>
      <View style={{ flex: 1 }}>
        <Txt variant="display" numberOfLines={1}>
          {t('Kleiderschrank')}
        </Txt>
        <View style={styles.subRow}>
          <Txt variant="caption" testID="result-count">
            {shown !== count ? t('{shown} von {count}', { shown, count }) : tp(count, '{count} Teil', '{count} Teile')}
          </Txt>
          {onShop ? (
            <Pressable
              testID="open-shop-list"
              accessibilityRole="button"
              accessibilityLabel={shopBadge ? t('Merkliste und Shop-Anproben, {count} gemerkt', { count: shopBadge }) : t('Merkliste und Shop-Anproben')}
              hitSlop={12}
              onPress={onShop}
              style={({ pressed }) => [styles.shopLink, pressed && { opacity: 0.6 }]}>
              <Ionicons name={shopBadge ? 'bookmark' : 'bookmark-outline'} size={13} color={colors.highlight} />
              <Txt variant="caption" style={styles.shopLinkText}>
                {shopBadge ? t('Merkliste · {count}', { count: shopBadge }) : t('Shop-Anproben')}
              </Txt>
            </Pressable>
          ) : null}
        </View>
      </View>
      {onShelf ? (
        <View>
          <IconButton
            testID="open-shelf"
            icon="time-outline"
            size={22}
            label={shelfBadge ? t('Ladenhüter und Aussortiertes, {shelfBadge} Teile lange nicht getragen', { shelfBadge }) : t('Ladenhüter und Aussortiertes')}
            filled
            onPress={onShelf}
          />
          {shelfBadge ? (
            <View style={styles.badge} pointerEvents="none">
              <Txt variant="caption" style={styles.badgeText}>
                {shelfBadge > 99 ? '99+' : shelfBadge}
              </Txt>
            </View>
          ) : null}
        </View>
      ) : null}
      {onAdd ? <IconButton testID="add-header" icon="add" size={24} label={t('Teil hinzufügen')} filled onPress={onAdd} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xxs },
  shopLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  shopLinkText: { color: colors.highlight, fontWeight: '600' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  // Hinweise und Suche: eng gestaffelt, damit die Produkte früh beginnen.
  chrome: { gap: spacing.sm, paddingBottom: spacing.xs },
  storedRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  notice: { paddingVertical: spacing.sm },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.highlight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.onAccent, fontSize: 11, lineHeight: 14, fontWeight: '700' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: GUTTER },
  grid: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.md,
    // Platz für den schwebenden Knopf über der Tab-Leiste.
    paddingBottom: FAB_SIZE + spacing.xxl,
    rowGap: spacing.xl,
    flexGrow: 1,
  },
  fab: {
    position: 'absolute',
    right: GUTTER,
    bottom: GUTTER,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.md,
  },
});

import { PersonSwitcher } from '@/components/family/PersonSwitcher';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ProductCard } from '@/components/ProductCard';
import { Button, EmptyState, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { isAiConfigured, useSettings } from '@/store/settings';
import { isoDate } from '@/domain/catalog';
import { laundryOn } from '@/domain/laundry';
import { addDays } from '@/domain/rotation';
import { useShopTryOns } from '@/services/shop/tryOn';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, GUTTER, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { LimitNotice } from '@/components/account/LimitNotice';
import { BackupOffer } from '@/components/backup/BackupOffer';
import { SeasonSwapNotice } from './SeasonSwapNotice';

import { CategoryTabs } from './CategoryTabs';
import { CheckView, useCheckCount } from './CheckView';
import { EmptyWardrobe } from './EmptyWardrobe';
import { SearchField } from './fields';
import { FilterButton, FilterPanel } from './FilterPanel';
import { OutfitsView } from './OutfitsView';
import { ViewSwitch, type WardrobeView } from './ViewSwitch';
import { MailPendingBanner } from '@/components/mail/MailPendingBanner';
import { QuickImportStatus } from './QuickImportStatus';
import { SetupCard } from './SetupCard';
import { applyFilter, presentColors, useWardrobeFilter } from './useWardrobeFilter';

const COLUMN_GAP = spacing.md;

export function WardrobeScreen() {
  const router = useRouter();
  const garments = useActiveGarments();
  const archivedCount = useWardrobe((s) => s.garments.length) - garments.length;
  const checkCount = useCheckCount();
  // Deep Link „/?view=check“ (z. B. „Zurück“ aus einer Idee) öffnet den passenden Bereich.
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<WardrobeView>(() => toView(params.view) ?? 'items');
  useEffect(() => {
    const next = toView(params.view);
    if (next) setView(next);
  }, [params.view]);
  const customOccasions = useWardrobe((s) => s.customOccasions);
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
  const [searchOpen, setSearchOpen] = useState(false);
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
        <TopBar count={0} onAdd={add} onShelf={archivedCount ? () => router.push('/shelf?tab=archived' as never) : undefined} onShop={openShop} shopBadge={savedCount} />
        {aiNotice ? <View style={styles.chrome}>{aiNotice}</View> : null}
        <QuickImportStatus />
        <MailPendingBanner />
        <EmptyWardrobe onAdd={add} />
      </Screen>
    );
  }

  const isItems = view === 'items';
  const showSearch = searchOpen || !!filter.query;
  const choose = (next: WardrobeView) => {
    setView(next);
    // Sonst öffnet derselbe Link den Bereich beim zweiten Mal nicht mehr.
    if (params.view) router.setParams({ view: undefined });
  };
  const toggleSearch = () => {
    if (showSearch) update({ query: '' });
    setSearchOpen(!showSearch);
  };

  return (
    <Screen>
      <TopBar
        count={garments.length}
        shown={isItems ? items.length : undefined}
        onAdd={add}
        onSearch={isItems ? toggleSearch : undefined}
        searchOpen={showSearch}
        filter={isItems ? <FilterButton activeCount={activeCount} open={filterOpen} onToggle={() => setFilterOpen((o) => !o)} /> : undefined}
        onShop={openShop}
        shopBadge={savedCount}
      />
      <ViewSwitch value={view} onChange={choose} checkCount={checkCount} />
      {view === 'outfits' ? (
        <OutfitsView />
      ) : view === 'check' ? (
        <CheckView onAdd={add} />
      ) : (
        <>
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
            {showSearch ? (
              <View style={styles.searchRow}>
                <SearchField testID="search-input" autoFocus={searchOpen} value={filter.query} onChangeText={(query) => update({ query })} placeholder={t('Suchen: Name, Marke, Art, Tag')} />
              </View>
            ) : null}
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
        </>
      )}
    </Screen>
  );
}

/** Bereich aus dem Link, nur bekannte Werte. */
function toView(value: string | undefined): WardrobeView | undefined {
  return value === 'items' || value === 'outfits' || value === 'check' ? value : undefined;
}

function TopBar({
  count,
  shown = count,
  onAdd,
  onShelf,
  onSearch,
  searchOpen,
  filter,
  onShop,
  shopBadge = 0,
}: {
  count: number;
  /** Anzahl nach Suche/Filter; weicht sie ab, steht „12 von 31“ unter dem Titel. */
  shown?: number;
  onAdd: () => void;
  /** Nur im leeren Schrank: Weg zu Aussortiertem (sonst unter „Check“). */
  onShelf?: () => void;
  onSearch?: () => void;
  searchOpen?: boolean;
  filter?: ReactNode;
  /** Merkliste und zuletzt anprobierte Shop-Teile. */
  onShop?: () => void;
  shopBadge?: number;
}) {
  return (
    <View style={styles.topBar}>
      <View style={{ flex: 1 }}>
        <Txt variant="display" numberOfLines={1}>
          {t('Schrank')}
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
      <View style={styles.topActions}>
        {onShelf ? <IconButton testID="open-shelf" icon="archive-outline" label={t('Aussortiertes')} filled onPress={onShelf} /> : null}
        {onSearch ? <IconButton testID="search-toggle" icon={searchOpen ? 'close' : 'search-outline'} size={20} label={searchOpen ? t('Suche schließen') : t('Suchen')} filled onPress={onSearch} /> : null}
        {filter}
        <IconButton testID="add-header" icon="add" size={24} label={t('Teil hinzufügen')} solid onPress={onAdd} />
      </View>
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
  topActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  searchRow: { paddingHorizontal: GUTTER },
  grid: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    rowGap: spacing.xl,
    flexGrow: 1,
  },
});

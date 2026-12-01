import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ProductCard } from '@/components/ProductCard';
import { Button, EmptyState, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { isAiConfigured, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, GUTTER, MAX_CONTENT_WIDTH, shadow, spacing } from '@/theme';

import { CategoryTabs } from './CategoryTabs';
import { EmptyWardrobe } from './EmptyWardrobe';
import { SearchField } from './fields';
import { FilterBar, FilterPanel } from './FilterPanel';
import { QuickImportStatus } from './QuickImportStatus';
import { SetupCard } from './SetupCard';
import { applyFilter, presentColors, useWardrobeFilter } from './useWardrobeFilter';

const COLUMN_GAP = spacing.md;
const FAB_SIZE = 56;

export function WardrobeScreen() {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  const hydrated = useWardrobe((s) => s.hydrated);
  const toggleFavorite = useWardrobe((s) => s.toggleFavorite);
  const apiKey = useSettings((s) => s.apiKey);
  const settingsLoaded = useSettings((s) => s.loaded);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const { width } = useWindowDimensions();
  const { filter, update, activeCount, reset } = useWardrobeFilter();
  const [filterOpen, setFilterOpen] = useState(false);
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

  const { items, counts } = applyFilter(garments, filter);
  const colorsPresent = presentColors(garments);
  const add = () => router.push('/add');
  // Aufbau-Karte nur in der ungefilterten Ansicht, damit sie Suchergebnisse nicht nach unten schiebt.
  const unfiltered = !filter.query.trim() && filter.category === 'all' && activeCount === 0;

  const aiNotice =
    settingsLoaded && !isAiConfigured({ apiKey }) ? (
      <View style={{ marginBottom: spacing.sm }}>
        <Notice
          icon="key-outline"
          text="Für die automatische Erkennung fehlt noch der API-Schlüssel."
          action={
            <TextLink
              testID="notice-open-profile"
              accessibilityLabel="Zum Profil, API-Schlüssel eintragen"
              label="Einrichten"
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
        <TopBar count={0} onAdd={add} />
        {aiNotice}
        <QuickImportStatus />
        <EmptyWardrobe onAdd={add} />
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar count={garments.length} onAdd={add} />
      {aiNotice}
      {!wardrobeType ? (
        <View style={{ marginBottom: spacing.sm }}>
          <Notice
            icon="people-outline"
            text="Schranktyp noch nicht gewählt: Damen, Herren oder Individuell."
            action={
              <TextLink
                testID="notice-wardrobe-type"
                accessibilityLabel="Zum Profil, Schranktyp wählen"
                label="Wählen"
                color={colors.warningText}
                onPress={() => router.navigate('/profile')}
              />
            }
          />
        </View>
      ) : null}
      <View style={styles.searchWrap}>
        <SearchField testID="search-input" value={filter.query} onChangeText={(query) => update({ query })} placeholder="Suchen: Name, Marke, Art, Tag" />
      </View>
      <CategoryTabs value={filter.category} counts={counts} onChange={(category) => update({ category })} />
      <FilterBar filter={filter} activeCount={activeCount} open={filterOpen} onToggle={() => setFilterOpen((o) => !o)} resultCount={items.length} total={garments.length} />
      {filterOpen ? (
        <FilterPanel filter={filter} update={update} colorsPresent={colorsPresent} activeCount={activeCount} reset={reset} />
      ) : null}
      <QuickImportStatus />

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
        renderItem={({ item }: { item: Garment }) => (
          <View style={{ width: itemWidth }}>
            <ProductCard
              garment={item}
              onPress={() => router.push(`/garment/${item.id}`)}
              onToggleFavorite={() => toggleFavorite(item.id)}
            />
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="search-outline"
            title="Keine Teile gefunden"
            text="Passe die Suche oder die Filter an."
            action={
              <Button
                testID="filter-reset-empty"
                variant="secondary"
                small
                label="Alles anzeigen"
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
        accessibilityLabel="Teil hinzufügen"
        onPress={add}
        style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.96 }] }]}>
        <Ionicons name="add" size={28} color={colors.onAccent} />
      </Pressable>
    </Screen>
  );
}

function TopBar({ count, onAdd }: { count: number; onAdd: () => void }) {
  return (
    <View style={styles.topBar}>
      <View style={{ flex: 1 }}>
        <Txt variant="display" numberOfLines={1}>
          Kleiderschrank
        </Txt>
        <Txt variant="caption" style={{ marginTop: spacing.xxs }}>
          {count === 1 ? '1 Teil' : `${count} Teile`}
        </Txt>
      </View>
      <IconButton testID="add-header" icon="add" size={24} label="Teil hinzufügen" filled onPress={onAdd} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: GUTTER,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    minHeight: 72,
  },
  searchWrap: { paddingHorizontal: GUTTER, paddingBottom: spacing.xs },
  grid: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
    // Platz für den schwebenden Knopf über der Tab-Leiste.
    paddingBottom: FAB_SIZE + spacing.xxl,
    rowGap: spacing.xl + spacing.xs,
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

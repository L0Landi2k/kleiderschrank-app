import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ProductCard } from '@/components/ProductCard';
import { Button, EmptyState, IconButton, Notice, Screen, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { isAiConfigured, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { CategoryTabs } from './CategoryTabs';
import { EmptyWardrobe } from './EmptyWardrobe';
import { SearchField } from './fields';
import { FilterBar, FilterPanel } from './FilterPanel';
import { applyFilter, presentColors, useWardrobeFilter } from './useWardrobeFilter';

const GUTTER = spacing.lg;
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

  const aiNotice =
    settingsLoaded && !isAiConfigured({ apiKey }) ? (
      <View style={{ marginBottom: spacing.sm }}>
        <Notice
          icon="key-outline"
          text="Für die automatische Erkennung fehlt noch der API-Schlüssel."
          action={
            <Pressable
              testID="notice-open-profile"
              accessibilityRole="button"
              accessibilityLabel="Zum Profil, API-Schlüssel eintragen"
              hitSlop={10}
              onPress={() => router.navigate('/profile')}>
              <Txt variant="label" style={{ color: colors.warningText, textDecorationLine: 'underline' }}>
                Einrichten
              </Txt>
            </Pressable>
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
              <Pressable
                testID="notice-wardrobe-type"
                accessibilityRole="button"
                accessibilityLabel="Zum Profil, Schranktyp wählen"
                hitSlop={10}
                onPress={() => router.navigate('/profile')}>
                <Txt variant="label" style={{ color: colors.warningText, textDecorationLine: 'underline' }}>
                  Wählen
                </Txt>
              </Pressable>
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
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.8 }]}>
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
        <Txt variant="caption">{count === 1 ? '1 Teil' : `${count} Teile`}</Txt>
      </View>
      <IconButton testID="add-header" icon="add" size={26} label="Teil hinzufügen" onPress={onAdd} style={styles.headerAdd} />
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
  },
  headerAdd: { width: 44, height: 44 },
  searchWrap: { paddingHorizontal: GUTTER, paddingBottom: spacing.sm },
  grid: {
    paddingHorizontal: GUTTER,
    paddingTop: spacing.sm,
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
  },
});

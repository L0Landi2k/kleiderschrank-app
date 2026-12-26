import { type ComponentRef, useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView as PlainScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';

import { GarmentImage } from '@/components/GarmentImage';
import { Txt } from '@/components/ui';
import { CATEGORY_LABEL_SHORT } from '@/domain/catalog';
import { CATEGORIES, type Category, type Garment } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

export const TRAY_TILE = { width: 60, height: 80 } as const;

export interface TrayDragHandlers {
  onDragStart: (garment: Garment, absX: number, absY: number) => void;
  onDragMove: (absX: number, absY: number) => void;
  onDragEnd: (garment: Garment, absX: number, absY: number, cancelled: boolean) => void;
}

interface Props extends TrayDragHandlers {
  active: Category;
  /** Teile der aktiven Kategorie. */
  garments: Garment[];
  counts: Record<Category, number>;
  selectedId?: string;
  /** Das gewählte Teil wird gerade angezogen (Ladering auf der Kachel). */
  loading?: boolean;
  /** IDs der Kategorien, die gerade auf dem Mannequin liegen (Punkt am Reiter). */
  filled: Partial<Record<Category, string>>;
  onSelectCategory: (category: Category) => void;
  onPick: (garment: Garment) => void;
}

/** Kategorie-Reiter und die Leiste mit den Teilen der aktiven Kategorie. */
export function CategoryTray({ active, garments, counts, selectedId, loading, filled, onSelectCategory, onPick, ...drag }: Props) {
  const tabsRef = useRef<ComponentRef<typeof PlainScrollView>>(null);
  const tabX = useRef<Partial<Record<Category, number>>>({});

  // Aktiven Reiter sichtbar halten (z. B. nach Tippen auf ein Teil auf dem Mannequin).
  useEffect(() => {
    const x = tabX.current[active];
    if (x != null) tabsRef.current?.scrollTo({ x: Math.max(0, x - 48), animated: true });
  }, [active]);

  return (
    <View style={styles.root}>
      <PlainScrollView
        ref={tabsRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
        style={styles.tabsScroll}>
        {CATEGORIES.map((category) => {
          const selected = category === active;
          return (
            <Pressable
              key={category}
              testID={`studio-tab-${category}`}
              accessibilityRole="tab"
              accessibilityLabel={t('{label}, {count} Teile', { label: CATEGORY_LABEL_SHORT[category], count: counts[category] })}
              accessibilityState={{ selected }}
              onPress={() => onSelectCategory(category)}
              onLayout={(e) => {
                tabX.current[category] = e.nativeEvent.layout.x;
              }}
              style={[styles.tab, selected && styles.tabSelected]}>
              <Txt variant="label" style={{ color: selected ? colors.text : colors.textMuted }}>
                {CATEGORY_LABEL_SHORT[category]}
              </Txt>
              {/* Wie im Schrank: Anzahl daneben; Camel-Punkt = liegt gerade auf dem Mannequin. */}
              <Txt variant="caption" style={[styles.count, selected && { color: colors.text }]}>
                {counts[category]}
              </Txt>
              {filled[category] ? <View style={styles.dot} /> : null}
            </Pressable>
          );
        })}
      </PlainScrollView>
      <View style={styles.tray}>
        {garments.length === 0 ? (
          <View style={styles.trayEmpty}>
            <Txt variant="caption">
              {active === 'jewelry'
                ? t('Noch kein Schmuck im Kleiderschrank.')
                : t('Noch keine {category} im Kleiderschrank.', { category: CATEGORY_LABEL_SHORT[active] })}
            </Txt>
          </View>
        ) : (
          <ScrollView
            key={active}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.trayContent}
            testID="studio-tray">
            {garments.map((garment) => (
              <TrayItem key={garment.id} garment={garment} selected={garment.id === selectedId} loading={loading && garment.id === selectedId} onPick={onPick} {...drag} />
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function TrayItem({
  garment,
  selected,
  loading,
  onPick,
  onDragStart,
  onDragMove,
  onDragEnd,
}: { garment: Garment; selected: boolean; loading?: boolean; onPick: (garment: Garment) => void } & TrayDragHandlers) {
  // Lange drücken, dann ziehen: Das Teil folgt dem Finger auf das Mannequin.
  const drag = usePanGesture({
    runOnJS: true,
    activateAfterLongPress: 220,
    maxPointers: 1,
    onActivate: (e) => onDragStart(garment, e.absoluteX, e.absoluteY),
    onUpdate: (e) => onDragMove(e.absoluteX, e.absoluteY),
    onDeactivate: (e) => onDragEnd(garment, e.absoluteX, e.absoluteY, e.canceled),
  });

  return (
    <GestureDetector gesture={drag} userSelect="none" enableContextMenu={false}>
      <Pressable
        testID={`tray-item-${garment.id}`}
        accessibilityRole="button"
        accessibilityLabel={t('{name} anziehen', { name: garment.name })}
        accessibilityHint={t('Tippen zum Anziehen, lange drücken und ziehen zum Ablegen auf dem Mannequin')}
        accessibilityState={{ selected, busy: !!loading }}
        onPress={() => onPick(garment)}
        style={({ pressed }) => [styles.item, selected && styles.itemSelected, pressed && { opacity: 0.7 }]}>
        <View pointerEvents="none" style={styles.itemImage}>
          <GarmentImage garment={garment} aspect={null} padding={6} style={styles.itemImage} />
          {loading ? (
            <View style={styles.itemLoading} testID={`tray-loading-${garment.id}`}>
              <ActivityIndicator size="small" color={colors.text} />
            </View>
          ) : null}
        </View>
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: {},
  // Reiter wie `CategoryTabs` im Schrank: gleiche Abstände, Haarlinie darunter.
  tabsScroll: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  tabs: { paddingHorizontal: spacing.lg, gap: spacing.xl, alignItems: 'stretch' },
  tab: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabSelected: { borderBottomColor: colors.text },
  count: { fontSize: 11, lineHeight: 14, color: colors.textFaint },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.highlight },
  tray: { height: TRAY_TILE.height + spacing.md * 2 },
  trayContent: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  trayEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  item: { width: TRAY_TILE.width, height: TRAY_TILE.height, borderWidth: 1.5, borderColor: 'transparent', borderRadius: radius.xs, overflow: 'hidden' },
  itemSelected: { borderColor: colors.text },
  itemLoading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlayLight },
  itemImage: { width: '100%', height: '100%' },
});

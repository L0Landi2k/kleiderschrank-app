import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GarmentImage } from '@/components/GarmentImage';
import { Badge, Chip, EmptyState, IconButton, Screen, Txt, type IconName } from '@/components/ui';
import { CategoryTabs } from '@/components/wardrobe/CategoryTabs';
import { SearchField } from '@/components/wardrobe/fields';
import { applyFilter, useWardrobeFilter } from '@/components/wardrobe/useWardrobeFilter';
import { accessoryKind } from '@/domain/tripAccessories';
import { tripPieces } from '@/domain/trip';
import type { Garment, Trip } from '@/domain/types';
import { t } from '@/i18n';
import { tripSwapScores } from '@/services/trip';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, GUTTER, MAX_CONTENT_WIDTH, opacity, radius, shadow, spacing } from '@/theme';

import { shortDate } from './format';
import { useTripLaundry } from './useTripLaundry';

/** Was gerade bearbeitet wird: ein Teil (aus der Packliste oder an einem Tag) oder ein zusätzliches. */
export type PieceTarget = { kind: 'piece'; garment: Garment; date?: string; /** Ohne Menü direkt zur Auswahl. */ pick?: boolean } | { kind: 'add' };

/** So viele Vorschläge bekommen in der Auswahl das Etikett „Passt gut“. */
const TOP_PICKS = 3;
/** … aber nur, wenn sie höchstens so viele Punkte hinter dem Besten liegen. */
const TOP_RANGE = 8;

/**
 * Teil im Koffer bearbeiten. Erst ein kleines Menü (austauschen, an welchen Tagen, nicht mitnehmen), dann die
 * freie Auswahl aus dem ganzen Schrank. Ein einziges Modal für beide Schritte: Zwei nacheinander verschluckt iOS.
 */
export function PieceSheet({
  trip,
  target,
  onClose,
  onSwap,
  onRemove,
  onPlan,
  onAdd,
  onOpenGarment,
}: {
  trip: Trip;
  target: PieceTarget | null;
  onClose: () => void;
  /** `date` gesetzt = nur an diesem Tag. */
  onSwap: (old: Garment, next: Garment, date?: string) => void;
  onRemove: (g: Garment) => void;
  onPlan: (g: Garment, date: string) => void;
  onAdd: (g: Garment) => void;
  onOpenGarment: (g: Garment) => void;
}) {
  return (
    <Modal visible={!!target} transparent animationType="fade" onRequestClose={onClose}>
      {target ? (
        <Content
          trip={trip}
          target={target}
          onClose={onClose}
          onSwap={onSwap}
          onRemove={onRemove}
          onPlan={onPlan}
          onAdd={onAdd}
          onOpenGarment={onOpenGarment}
        />
      ) : null}
    </Modal>
  );
}

type ContentProps = Omit<Parameters<typeof PieceSheet>[0], 'target'> & { target: PieceTarget };

function Content({ trip, target, onClose, onSwap, onRemove, onPlan, onAdd, onOpenGarment }: ContentProps) {
  /** Auswahl offen: `date` = nur für diesen Tag, `all` = ganze Reise. */
  const [pick, setPick] = useState<{ date?: string } | null>(target.kind === 'add' || target.pick ? {} : null);

  if (pick) {
    const old = target.kind === 'piece' ? target.garment : undefined;
    return (
      <Picker
        trip={trip}
        old={old}
        date={pick.date}
        onBack={() => (target.kind === 'piece' && !target.pick ? setPick(null) : onClose())}
        onPick={(g) => (old ? onSwap(old, g, pick.date) : onAdd(g))}
      />
    );
  }
  if (target.kind === 'add') return null;
  return (
    <Menu
      trip={trip}
      garment={target.garment}
      date={target.date}
      onClose={onClose}
      onPickFor={(date) => setPick({ date })}
      onRemove={() => onRemove(target.garment)}
      onPlan={(date) => onPlan(target.garment, date)}
      onOpen={() => onOpenGarment(target.garment)}
    />
  );
}

function dayName(trip: Trip, date: string): string {
  return t('Tag {day} · {date}', { day: trip.days.findIndex((d) => d.date === date) + 1, date: shortDate(date) });
}

function MenuRow({ icon, label, hint, tone, testID, onPress }: { icon: IconName; label: string; hint?: string; tone?: string; testID: string; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
      <View style={styles.menuIcon}>
        <Ionicons name={icon} size={20} color={tone ?? colors.text} />
      </View>
      <View style={styles.flex}>
        <Txt variant="button" style={tone ? { color: tone } : undefined}>
          {label}
        </Txt>
        {hint ? <Txt variant="caption">{hint}</Txt> : null}
      </View>
    </Pressable>
  );
}

function Menu({
  trip,
  garment,
  date,
  onClose,
  onPickFor,
  onRemove,
  onPlan,
  onOpen,
}: {
  trip: Trip;
  garment: Garment;
  date?: string;
  onClose: () => void;
  onPickFor: (date?: string) => void;
  onRemove: () => void;
  onPlan: (date: string) => void;
  onOpen: () => void;
}) {
  const insets = useSafeAreaInsets();
  const inLaundry = useTripLaundry(trip).has(garment.id);
  const worn = trip.days.filter((d) => d.garmentIds.includes(garment.id));
  const single = !!date && worn.some((d) => d.date === date) && worn.length > 1;
  // Mütze und Schal kommen je nach Wetter dazu, ein fester Tag ergibt dort keinen Sinn.
  const otherDays = accessoryKind(garment) ? [] : trip.days.filter((d) => !d.garmentIds.includes(garment.id));
  return (
    <View style={styles.backdropWrap}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Schließen')} testID="piece-sheet-backdrop" />
      <View style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]} testID="piece-sheet" accessibilityViewIsModal>
        <View style={styles.sheetHead}>
          <View style={styles.sheetThumb}>
            <GarmentImage garment={garment} aspect={1} padding="10%" />
          </View>
          <View style={styles.flex}>
            <Txt variant="title" numberOfLines={2}>
              {garment.name}
            </Txt>
            {date ? <Txt variant="caption">{dayName(trip, date)}</Txt> : null}
            {inLaundry ? (
              <Txt variant="caption" style={styles.laundry} testID="piece-laundry">
                {t('Am Abreisetag noch in der Wäsche')}
              </Txt>
            ) : null}
          </View>
          <IconButton testID="piece-sheet-close" icon="close" size={22} label={t('Schließen')} onPress={onClose} />
        </View>
        {single ? (
          <>
            <MenuRow testID="piece-swap-day" icon="swap-horizontal" label={t('Nur an diesem Tag austauschen')} onPress={() => onPickFor(date)} />
            <MenuRow
              testID="piece-swap"
              icon="repeat"
              label={t('Auf der ganzen Reise austauschen')}
              hint={t('Alle Outfits mit diesem Teil passen sich an.')}
              onPress={() => onPickFor()}
            />
          </>
        ) : (
          <MenuRow
            testID="piece-swap"
            icon="swap-horizontal"
            label={t('Kleidungsstück austauschen')}
            hint={t('Du wählst frei aus deinem Schrank, die Outfits passen sich an.')}
            onPress={() => onPickFor()}
          />
        )}
        {inLaundry ? (
          <MenuRow testID="piece-clean" icon="water-outline" label={t('Ist wieder sauber')} onPress={() => useWardrobe.getState().markClean([garment.id])} />
        ) : null}
        <MenuRow
          testID="piece-remove"
          icon="trash-outline"
          tone={colors.dislike}
          label={t('Nicht mitnehmen')}
          hint={worn.length ? t('Zum Beispiel in der Wäsche. Wir suchen Ersatz für die Outfits.') : t('Kommt aus dem Koffer.')}
          onPress={onRemove}
        />
        <MenuRow testID="piece-open" icon="information-circle-outline" label={t('Teil ansehen')} onPress={onOpen} />
        {otherDays.length ? (
          <View style={styles.dayPick}>
            <View style={styles.dayLabel}>
              <Txt variant="button">{worn.length ? t('An weiteren Tagen anziehen') : t('In ein Tagesoutfit aufnehmen')}</Txt>
              <Txt variant="caption">{t('Tippe auf einen Tag. Dort ersetzt es das bisher geplante Teil.')}</Txt>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayChips}>
              {otherDays.map((d) => (
                <Chip key={d.date} testID={`piece-plan-${d.date}`} icon="add" label={dayName(trip, d.date)} onPress={() => onPlan(d.date)} />
              ))}
            </ScrollView>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Der ganze Schrank zum Antippen: startet in der passenden Kategorie, Passendes zuerst. */
function Picker({ trip, old, date, onBack, onPick }: { trip: Trip; old?: Garment; date?: string; onBack: () => void; onPick: (g: Garment) => void }) {
  const garments = useActiveGarments();
  const { width } = useWindowDimensions();
  const { filter, update } = useWardrobeFilter({ category: old?.category ?? 'all' });
  // Einmal beim Öffnen gerechnet: Die Reise ändert sich erst mit der Auswahl.
  const [scores] = useState(() => (old ? tripSwapScores(trip, old.id, date) : new Map<string, number>()));

  const packed = new Set(tripPieces(trip));
  const laundry = useTripLaundry(trip);
  const candidates = garments.filter((g) => g.id !== old?.id && (old || !packed.has(g.id)));
  const { items, counts } = applyFilter(candidates, filter);
  const sorted = [...items].sort((a, b) => (scores.get(b.id) ?? -Infinity) - (scores.get(a.id) ?? -Infinity) || 0);
  const ranked = [...scores].sort((a, b) => b[1] - a[1]);
  const top = new Set(
    ranked
      .slice(0, TOP_PICKS)
      .filter(([, score]) => score >= ranked[0][1] - TOP_RANGE)
      .map(([id]) => id),
  );

  const contentWidth = Math.min(width, MAX_CONTENT_WIDTH);
  const columns = contentWidth >= 600 ? 4 : 3;
  const itemWidth = Math.floor((contentWidth - GUTTER * 2 - spacing.sm * (columns - 1)) / columns);

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.pickHead}>
        <IconButton testID="piece-picker-back" icon={old ? 'chevron-back' : 'close'} size={26} label={old ? t('Zurück') : t('Schließen')} onPress={onBack} />
        <View style={styles.flex}>
          <Txt variant="title" center numberOfLines={1}>
            {old ? t('Was kommt stattdessen mit?') : t('Was kommt noch mit?')}
          </Txt>
          {old ? (
            <Txt variant="caption" center numberOfLines={1}>
              {date ? t('Statt {name}, nur {day}', { name: old.name, day: dayName(trip, date) }) : t('Statt {name}', { name: old.name })}
            </Txt>
          ) : null}
        </View>
        <View style={styles.headSide} />
      </View>
      <View style={styles.search}>
        <SearchField testID="piece-picker-search" value={filter.query} onChangeText={(query) => update({ query })} placeholder={t('Suchen: Name, Marke, Art, Tag')} />
      </View>
      <CategoryTabs value={filter.category} counts={counts} onChange={(category) => update({ category })} />
      <FlatList
        key={`cols-${columns}`}
        testID="piece-picker"
        data={sorted}
        numColumns={columns}
        keyExtractor={(g) => g.id}
        columnWrapperStyle={{ gap: spacing.sm }}
        contentContainerStyle={styles.grid}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        ListEmptyComponent={
          <EmptyState
            icon="shirt-outline"
            title={t('Hier ist nichts weiter')}
            text={t('In dieser Kategorie hast du kein anderes Teil. Schau in einer anderen nach oder füge im Schrank etwas hinzu.')}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            testID={`piece-pick-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={[packed.has(item.id) ? t('{name}, schon im Koffer', { name: item.name }) : item.name, laundry.has(item.id) ? t('Am Abreisetag noch in der Wäsche') : ''].filter(Boolean).join(', ')}
            onPress={() => onPick(item)}
            style={({ pressed }) => [{ width: itemWidth }, styles.pickItem, pressed && styles.pressed]}>
            <GarmentImage garment={item} aspect={1} padding="10%" style={styles.pickImage} />
            {top.has(item.id) ? <Badge label={t('Passt gut')} tone="highlight" style={styles.badge} /> : null}
            <Txt variant="caption" numberOfLines={2} style={styles.pickName}>
              {item.name}
            </Txt>
            {packed.has(item.id) ? (
              <Txt variant="caption" numberOfLines={1} style={styles.packed}>
                {t('Schon im Koffer')}
              </Txt>
            ) : null}
            {laundry.has(item.id) ? (
              <Txt variant="caption" numberOfLines={2} style={styles.laundry} testID={`piece-pick-laundry-${item.id}`}>
                {t('Am Abreisetag noch in der Wäsche')}
              </Txt>
            ) : null}
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: opacity.pressed },
  laundry: { color: colors.warningText },
  backdropWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  sheet: {
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.lg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    backgroundColor: colors.bg,
    ...shadow.md,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  sheetThumb: { width: 64, height: 64, borderRadius: radius.md, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  menuIcon: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  dayPick: { gap: spacing.sm, paddingTop: spacing.md },
  dayLabel: { paddingHorizontal: spacing.lg },
  dayChips: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  pickHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 56 },
  headSide: { width: 44 },
  search: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  grid: { paddingHorizontal: GUTTER, paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  pickItem: { gap: spacing.xs },
  pickImage: { borderRadius: radius.md },
  badge: { position: 'absolute', top: spacing.xs, left: spacing.xs },
  pickName: { color: colors.text },
  packed: { color: colors.highlight },
});

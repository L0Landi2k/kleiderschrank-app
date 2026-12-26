import { Ionicons } from '@expo/vector-icons';
import { type ComponentRef, useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView as PlainScrollView, StyleSheet, View } from 'react-native';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';

import { GarmentImage } from '@/components/GarmentImage';
import { Txt } from '@/components/ui';
import { CATEGORY_LABEL_SHORT } from '@/domain/catalog';
import type { Tuck } from '@/domain/styling';
import type { Category, Garment } from '@/domain/types';
import { t } from '@/i18n';
import { colors, iconSize, radius, spacing, stroke, studioSizes, tones } from '@/theme';

export interface TrayDragHandlers {
  onDragStart: (garment: Garment, absX: number, absY: number) => void;
  onDragMove: (absX: number, absY: number) => void;
  onDragEnd: (garment: Garment, absX: number, absY: number, cancelled: boolean) => void;
}

interface Props extends TrayDragHandlers {
  active: Category;
  /** Teile der aktiven Kategorie. */
  garments: Garment[];
  /** Was gerade am Modell ist, je Platz. */
  worn: Partial<Record<Category, Garment>>;
  /** Das gewählte Teil wird gerade angezogen (Ladering auf der Kachel). */
  loading?: boolean;
  /** Kleine Handys: niedrigere Kacheln, damit das Modell Platz behält. */
  compact?: boolean;
  /** Kleinstes Handy: Teile-Reihe zugeklappt, bis ein Platz angetippt wird. */
  open?: boolean;
  /** Oberteil über oder in der Hose; fehlt, wenn es nichts zu stecken gibt. */
  tuck?: { value: Tuck; skirt: boolean; onChange: (value: Tuck) => void };
  onSelectCategory: (category: Category) => void;
  onPick: (garment: Garment) => void;
  onTakeOff: () => void;
}

/** Plätze am Körper in der Reihenfolge, in der man sich anschaut: außen nach innen, dann nach unten. */
const SLOTS: readonly { category: Category; label: string }[] = [
  { category: 'outerwear', label: t('Jacke') },
  { category: 'tops', label: t('Oberteil') },
  { category: 'bottoms', label: t('Hose/Rock') },
  { category: 'dresses', label: t('Kleid') },
  { category: 'shoes', label: t('Schuhe') },
  { category: 'bags', label: t('Tasche') },
  { category: 'jewelry', label: t('Schmuck') },
  { category: 'accessories', label: t('Accessoire') },
];
const SLOT_STEP = studioSizes.slot + spacing.sm * 2;

/** Plätze mit dem, was das Modell trägt, darunter die Teile des gewählten Platzes. */
export function CategoryTray({ active, garments, worn, loading, compact = false, open = true, tuck, onSelectCategory, onPick, onTakeOff, ...drag }: Props) {
  const slotsRef = useRef<ComponentRef<typeof PlainScrollView>>(null);
  const trayRef = useRef<ComponentRef<typeof PlainScrollView>>(null);
  const tile = compact ? studioSizes.tileCompact : studioSizes.tile;
  const selected = worn[active];

  // Gewählten Platz sichtbar halten (z. B. nach Tippen auf ein Teil am Modell).
  useEffect(() => {
    const at = SLOTS.findIndex((s) => s.category === active);
    slotsRef.current?.scrollTo({ x: Math.max(0, (at - 1.5) * SLOT_STEP), animated: true });
  }, [active]);

  // Beim Wischen am Modell wandert die Leiste mit.
  const index = selected ? garments.findIndex((g) => g.id === selected.id) : -1;
  useEffect(() => {
    if (index < 0) return;
    trayRef.current?.scrollTo({ x: Math.max(0, (index - 1) * (tile.width + spacing.sm)), animated: true });
  }, [index, active, tile.width]);

  return (
    <View style={styles.root}>
      <PlainScrollView ref={slotsRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.slots} style={styles.scroll}>
        {SLOTS.map(({ category, label }) => {
          const g = worn[category];
          const on = category === active;
          return (
            <Pressable
              key={category}
              testID={`studio-tab-${category}`}
              accessibilityRole="tab"
              accessibilityLabel={g ? t('{label}: {name}', { label, name: g.name }) : t('{label}: noch frei', { label })}
              accessibilityState={{ selected: on }}
              onPress={() => onSelectCategory(category)}
              style={({ pressed }) => [styles.slot, pressed && { opacity: 0.7 }]}>
              <View style={[styles.slotBox, !g && styles.slotEmpty, on && styles.slotOn]}>
                {g ? <GarmentImage garment={g} background="transparent" aspect={null} padding={6} style={styles.fill} /> : <Ionicons name="add" size={iconSize.md} color={on ? tones.tryOn.ink : colors.textMuted} />}
              </View>
              <Txt variant="caption" numberOfLines={1} style={[styles.slotLabel, on && styles.slotLabelOn]}>
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </PlainScrollView>
      {open ? <View style={[styles.trayRow, { height: tile.height }]}>
        {active === 'tops' && tuck ? (
          <>
            <TuckTile {...tuck} />
            <View style={styles.divider} />
          </>
        ) : null}
        {garments.length === 0 ? (
          <View style={styles.trayEmpty}>
            <Txt variant="caption" center>
              {active === 'jewelry'
                ? t('Noch kein Schmuck im Kleiderschrank.')
                : t('Noch keine {category} im Kleiderschrank.', { category: CATEGORY_LABEL_SHORT[active] })}
            </Txt>
          </View>
        ) : (
          <ScrollView key={active} ref={trayRef as never} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.trayContent} testID="studio-tray">
            {selected ? (
              <Pressable
                testID="studio-remove"
                accessibilityRole="button"
                accessibilityLabel={t('{name} ausziehen', { name: selected.name })}
                onPress={onTakeOff}
                style={({ pressed }) => [styles.off, tile, pressed && { opacity: 0.6 }]}>
                <Ionicons name="close" size={iconSize.sm} color={colors.textMuted} />
                <Txt variant="caption" center numberOfLines={1} adjustsFontSizeToFit style={[styles.offText, compact && styles.offCompact]}>
                  {t('Ausziehen')}
                </Txt>
              </Pressable>
            ) : null}
            {garments.map((garment) => (
              <TrayItem key={garment.id} garment={garment} tile={tile} selected={garment.id === selected?.id} loading={loading && garment.id === selected?.id} onPick={onPick} {...drag} />
            ))}
          </ScrollView>
        )}
      </View> : null}
    </View>
  );
}

/** Oberteil über oder in der Hose: steht fest neben den Oberteilen, dort sucht man es. */
function TuckTile({ value, skirt, onChange }: { value: Tuck; skirt: boolean; onChange: (value: Tuck) => void }) {
  const options = [
    { id: 'out' as const, label: skirt ? t('Über dem Rock') : t('Über der Hose') },
    { id: 'in' as const, label: skirt ? t('Im Rock') : t('In der Hose') },
  ];
  return (
    <View style={styles.tuck} accessibilityRole="radiogroup" accessibilityLabel={t('Oberteil tragen')} testID="studio-tuck-toggle">
      {options.map(({ id, label }) => {
        const on = id === value;
        return (
          <Pressable key={id} testID={`studio-tuck-${id}`} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on }} onPress={() => (on ? undefined : onChange(id))} style={[styles.tuckOption, on && styles.tuckOn]}>
            <Txt variant="caption" center numberOfLines={2} adjustsFontSizeToFit style={[styles.tuckText, on && { color: colors.onAccent }]}>
              {label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

function TrayItem({
  garment,
  tile,
  selected,
  loading,
  onPick,
  onDragStart,
  onDragMove,
  onDragEnd,
}: { garment: Garment; tile: { width: number; height: number }; selected: boolean; loading?: boolean; onPick: (garment: Garment) => void } & TrayDragHandlers) {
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
        style={({ pressed }) => [styles.item, tile, selected && styles.itemSelected, pressed && { opacity: 0.7 }]}>
        <View pointerEvents="none" style={styles.fill}>
          <GarmentImage garment={garment} background="transparent" aspect={null} padding={6} style={styles.fill} />
          {loading ? (
            <View style={styles.itemLoading} testID={`tray-loading-${garment.id}`}>
              <ActivityIndicator size="small" color={tones.tryOn.ink} />
            </View>
          ) : selected ? (
            <View style={styles.check}>
              <Ionicons name="checkmark" size={13} color={colors.onAccent} />
            </View>
          ) : null}
        </View>
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  scroll: { flexGrow: 0 },
  slots: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  slot: { width: studioSizes.slot + spacing.sm, alignItems: 'center', gap: spacing.xs },
  slotBox: {
    width: studioSizes.slot,
    height: studioSizes.slot,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: studioSizes.slotRadius,
    borderWidth: stroke.thick,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  slotEmpty: { backgroundColor: 'transparent', borderWidth: stroke.thin, borderStyle: 'dashed', borderColor: colors.borderStrong },
  slotOn: { borderWidth: stroke.thick, borderStyle: 'solid', borderColor: tones.tryOn.ink, backgroundColor: tones.tryOn.bg },
  slotLabel: { fontSize: 11 },
  slotLabelOn: { color: tones.tryOn.ink, fontWeight: '600' },
  trayRow: { flexDirection: 'row' },
  divider: { width: stroke.thin, marginLeft: spacing.md, marginVertical: spacing.sm, backgroundColor: colors.border },
  tuck: { width: studioSizes.tuck, marginLeft: spacing.lg, padding: 3, borderRadius: radius.lg, backgroundColor: tones.tryOn.bg },
  tuckOption: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs, borderRadius: radius.lg - 3 },
  tuckOn: { backgroundColor: tones.tryOn.ink },
  tuckText: { lineHeight: 15, fontWeight: '500', color: tones.tryOn.ink },
  trayContent: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  trayEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  off: { alignItems: 'center', justifyContent: 'center', gap: spacing.xs, paddingHorizontal: spacing.xxs, borderRadius: radius.lg, borderWidth: stroke.thin, borderStyle: 'dashed', borderColor: colors.borderStrong },
  offCompact: { fontSize: 10 },
  offText: { fontSize: 11, lineHeight: 13 },
  item: { borderWidth: stroke.thick, borderColor: 'transparent', borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.canvas },
  itemSelected: { borderColor: tones.tryOn.ink, backgroundColor: tones.tryOn.bg },
  itemLoading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlayLight },
  check: { position: 'absolute', right: spacing.xs, top: spacing.xs, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: tones.tryOn.ink },
  fill: { width: '100%', height: '100%' },
});

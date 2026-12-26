import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { GarmentImage } from '@/components/GarmentImage';
import { TextField } from '@/components/wardrobe/fields';
import { Button, IconButton, Notice, Txt, type IconName } from '@/components/ui';
import { categoryLabel } from '@/domain/catalog';
import { accessoryMatches, packGroups, packProgress, type PackItem } from '@/domain/trip';
import { copiesToPack } from '@/domain/laundry';
import { extraGroupLabel, groupExtras, travelDayPieces } from '@/domain/packing';
import type { Garment, Trip, WardrobeType } from '@/domain/types';
import { t, tp } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

import { daysLabel } from './format';
import { useTripLaundry } from './useTripLaundry';

/** So lange nach einer Wischbewegung zählt ein Loslassen auf der Zeile nicht als Abhaken. */
const SWIPE_GUARD_MS = 400;

/** Abhak-Kreis: leer = noch nicht gepackt, schwarz mit Haken = gepackt. */
function Check({ on }: { on: boolean }) {
  return <View style={[styles.check, on && styles.checkOn]}>{on ? <Ionicons name="checkmark" size={16} color={colors.onAccent} /> : null}</View>;
}

/** Knopf hinter der Zeile, beim Wischen nach links sichtbar. */
function SwipeAction({ icon, label, danger, testID, onPress }: { icon: IconName; label: string; danger?: boolean; testID: string; onPress: () => void }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, danger ? styles.actionDanger : undefined, pressed && styles.rowPressed]}>
      <Ionicons name={icon} size={20} color={danger ? colors.dislike : colors.text} />
      <Txt variant="caption" center numberOfLines={2} style={{ color: danger ? colors.dislike : colors.text }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** „9 Teile + 4 Extras“ – passt sichtbar zu „0 von 13 gepackt“. */
function packSummary(pieces: number, extras: number): string {
  const p = tp(pieces, '1 Teil', '{count} Teile');
  if (!extras) return p;
  return t('{p} + {extras}', {
    p,
    extras: tp(extras, '1 Extra', '{count} Extras'),
  });
}

/**
 * Packliste einer Reise: Fortschritt, Teile nach Kategorie (mit „an 3 Tagen“) und „Außerdem“
 * (vorgeschlagen, abhakbar, löschbar, eigene Einträge).
 */
export function PackList({
  trip,
  garments,
  wardrobeType,
  onTogglePiece,
  onToggleExtra,
  onAddExtra,
  onRemoveExtra,
  onEditPiece,
  onSwapPiece,
  onRemovePiece,
  onAddPiece,
}: {
  trip: Trip;
  garments: Garment[];
  wardrobeType?: WardrobeType;
  onTogglePiece: (id: string) => void;
  onToggleExtra: (id: string) => void;
  onAddExtra: (label: string) => void;
  onRemoveExtra: (id: string) => void;
  /** Drei Punkte bzw. langes Drücken: austauschen, einplanen, nicht mitnehmen. */
  onEditPiece: (g: Garment) => void;
  /** Wischen nach links: direkt zur Auswahl bzw. direkt heraus. */
  onSwapPiece: (g: Garment) => void;
  onRemovePiece: (g: Garment) => void;
  /** Weiteres Teil aus dem Schrank einpacken. */
  onAddPiece: () => void;
}) {
  const [draft, setDraft] = useState('');
  const groups = packGroups(trip, garments);
  const progress = packProgress(trip);
  const all = progress.total > 0 && progress.done === progress.total;
  const n = trip.days.length;
  // Mit Gepäckangabe: sperrigste Jacke und Schuhe am Reisetag anziehen (siehe Füllstand).
  const worn = new Set(trip.luggage ? travelDayPieces(groups.flatMap((g) => g.items.map((i) => i.garment))).map((g) => g.id) : []);
  const extraGroups = groupExtras(trip.extras);
  const laundry = useTripLaundry(trip);

  /** Zuletzt bewegte Zeile: Wischen und das Zuklappen per Tipp dürfen nichts abhaken. */
  const swipe = useRef<{ open: string | null; at: number }>({ open: null, at: 0 });
  const swiped = (open: string | null) => {
    swipe.current = { open, at: Date.now() };
  };
  const toggle = (id: string) => {
    if (swipe.current.open === id || Date.now() - swipe.current.at < SWIPE_GUARD_MS) return;
    onTogglePiece(id);
  };

  const add = () => {
    if (!draft.trim()) return;
    onAddExtra(draft);
    setDraft('');
  };

  /** Zeile unter dem Namen: wann getragen, warum dabei, ob selbst gewählt. */
  const noteFor = ({ garment, days, layer, reserve, accessory, own }: PackItem): string => {
    if (garment.archivedAt) return t('Aussortiert');
    const parts: string[] = [];
    if (layer) parts.push(t('Zum Drüberziehen, passt über deine Oberteile'));
    else if (reserve) parts.push(t('Für alle Fälle, falls das Wetter umschlägt'));
    else if (days === 0) parts.push(t('Zusätzlich dabei, ohne festen Tag'));
    else parts.push(days === n && n > 1 ? tp(n, 'Alle {count} Tage', 'Alle {count} Tage') : daysLabel(days));
    if (own && days > 0) parts.push(t('von dir gewählt'));
    else if (accessory && accessoryMatches(trip, garment, garments)) parts.push(t('passt farblich zu deinen Outfits'));
    const copies = copiesToPack(garment, days);
    if (copies > 1) parts.push(t('{count} Stück einpacken', { count: copies }));
    const base = parts.join(' · ');
    return worn.has(garment.id) ? t('{note} · am Reisetag anziehen', { note: base }) : base;
  };

  return (
    <View style={styles.wrap} testID="pack-list">
      <View style={styles.progress}>
        <View style={styles.progressHead}>
          <Txt variant="title" testID="pack-progress">
            {t('{done} von {total} gepackt', {
              done: progress.done,
              total: progress.total,
            })}
          </Txt>
          <Txt variant="caption" testID="pack-summary">
            {packSummary(
              groups.reduce((a, g) => a + g.items.length, 0),
              trip.extras.length,
            )}
          </Txt>
        </View>
        <View style={styles.bar}>
          <View
            style={[
              styles.barFill,
              {
                width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`,
              },
            ]}
          />
        </View>
      </View>
      {!all ? (
        <Txt variant="small" muted testID="pack-edit-hint">
          {t('Etwas ist in der Wäsche oder gefällt dir nicht? Wische nach links oder tippe auf die drei Punkte.')}
        </Txt>
      ) : null}
      {all ? (
        <View testID="pack-all-done">
          <Notice tone="success" icon="checkmark-circle" text={t('Alles gepackt. Gute Reise.')} style={styles.flush} />
        </View>
      ) : null}

      {groups.map((group) => (
        <View key={group.category} style={styles.group}>
          <Txt variant="label" style={styles.groupTitle}>
            {categoryLabel(group.category, wardrobeType)}
          </Txt>
          {group.items.map((item) => {
            const { garment, packed } = item;
            const note = noteFor(item);
            // Schon Abgehaktes liegt im Koffer, dann ist der Hinweis überholt.
            const inLaundry = !packed && !garment.archivedAt && laundry.has(garment.id);
            return (
              <Swipeable
                key={garment.id}
                friction={1.5}
                rightThreshold={40}
                overshootRight={false}
                onSwipeableOpenStartDrag={() => swiped(garment.id)}
                onSwipeableCloseStartDrag={() => swiped(garment.id)}
                onSwipeableWillOpen={() => swiped(garment.id)}
                onSwipeableWillClose={() => swiped(null)}
                childrenContainerStyle={styles.pieceRow}
                renderRightActions={(_progress, _translation, methods) => (
                  <View style={styles.actions}>
                    <SwipeAction
                      testID={`pack-swipe-swap-${garment.id}`}
                      icon="swap-horizontal"
                      label={t('Austauschen')}
                      onPress={() => {
                        methods.close();
                        onSwapPiece(garment);
                      }}
                    />
                    <SwipeAction
                      testID={`pack-swipe-remove-${garment.id}`}
                      icon="trash-outline"
                      danger
                      label={t('Nicht mitnehmen')}
                      onPress={() => {
                        methods.close();
                        onRemovePiece(garment);
                      }}
                    />
                  </View>
                )}>
                <Pressable
                  testID={`pack-item-${garment.id}`}
                  accessibilityRole="checkbox"
                  accessibilityLabel={t('{name}, {note}', {
                    name: garment.name,
                    note: inLaundry ? `${note}, ${t('Am Abreisetag noch in der Wäsche')}` : note,
                  })}
                  accessibilityState={{ checked: packed }}
                  onPress={() => toggle(garment.id)}
                  onLongPress={() => onEditPiece(garment)}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                  <Check on={packed} />
                  <View style={[styles.thumb, packed && styles.thumbDone]}>
                    <GarmentImage garment={garment} aspect={1} padding="10%" />
                  </View>
                  <View style={styles.rowText}>
                    <Txt numberOfLines={2} style={packed && styles.doneText}>
                      {garment.name}
                    </Txt>
                    <Txt variant="caption" style={garment.archivedAt ? styles.archived : undefined}>
                      {note}
                    </Txt>
                    {inLaundry ? (
                      <View style={styles.laundry} testID={`pack-laundry-${garment.id}`}>
                        <Ionicons name="water-outline" size={13} color={colors.warningText} />
                        <Txt variant="caption" style={styles.laundryText}>
                          {t('Am Abreisetag noch in der Wäsche')}
                        </Txt>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
                <IconButton
                  testID={`pack-edit-${garment.id}`}
                  icon="ellipsis-horizontal"
                  size={18}
                  color={colors.textMuted}
                  label={t('{name} austauschen oder herausnehmen', { name: garment.name })}
                  onPress={() => onEditPiece(garment)}
                />
              </Swipeable>
            );
          })}
        </View>
      ))}
      <Button testID="pack-add-piece" label={t('Teil aus dem Schrank einpacken')} icon="add" variant="secondary" onPress={onAddPiece} />

      <View style={styles.group}>
        <Txt variant="label" style={styles.groupTitle}>
          {t('Nichts vergessen')}
        </Txt>
        {extraGroups.map(({ group, items }) => (
          <View key={group ?? 'own'} style={styles.extraGroup} testID={`pack-extras-${group ?? 'own'}`}>
            <Txt variant="caption" style={styles.extraGroupTitle}>
              {extraGroupLabel(group)}
            </Txt>
            {items.map((e) => (
              <View key={e.id} style={styles.extraRow}>
                <Pressable
                  testID={`pack-extra-${e.id}`}
                  accessibilityRole="checkbox"
                  accessibilityLabel={e.label}
                  accessibilityState={{ checked: e.packed }}
                  onPress={() => onToggleExtra(e.id)}
                  style={({ pressed }) => [styles.extraMain, pressed && styles.rowPressed]}>
                  <Check on={e.packed} />
                  <Txt style={[{ flex: 1 }, e.packed && styles.doneText]} numberOfLines={2}>
                    {e.label}
                  </Txt>
                </Pressable>
                <IconButton
                  testID={`pack-extra-remove-${e.id}`}
                  icon="close"
                  size={16}
                  color={colors.textFaint}
                  label={t('{label} entfernen', { label: e.label })}
                  onPress={() => onRemoveExtra(e.id)}
                />
              </View>
            ))}
          </View>
        ))}
        <TextField
          testID="pack-extra-input"
          accessibilityLabel={t('Eigenes zur Packliste hinzufügen')}
          value={draft}
          onChangeText={setDraft}
          placeholder={t('Eigenes hinzufügen, z. B. Ladekabel')}
          returnKeyType="done"
          onSubmitEditing={add}
          style={styles.addField}
          right={draft.trim() ? <IconButton testID="pack-extra-add" icon="add-circle" size={22} label={t('Hinzufügen')} onPress={add} /> : null}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  flush: { marginHorizontal: 0 },
  progress: { gap: spacing.sm },
  progressHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  bar: {
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  barFill: {
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.highlight,
  },
  group: { gap: spacing.xxs },
  groupTitle: { paddingBottom: spacing.xs, color: colors.textMuted },
  pieceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: colors.bg },
  actions: { flexDirection: 'row', gap: spacing.xs, paddingLeft: spacing.sm, paddingVertical: spacing.xs },
  action: {
    width: 88,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  actionDanger: { backgroundColor: colors.dislikeBg },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  rowPressed: { opacity: 0.6 },
  thumb: { width: 52, height: 52, borderRadius: radius.sm, overflow: 'hidden' },
  rowText: { flex: 1, minWidth: 0, gap: spacing.xxs },
  doneText: { color: colors.textMuted },
  thumbDone: { opacity: 0.45 },
  laundry: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  laundryText: { flex: 1, color: colors.warningText },
  archived: { color: colors.warningText },
  check: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  extraRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  extraMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
  },
  addField: { marginTop: spacing.sm },
  extraGroup: { gap: spacing.xxs, paddingBottom: spacing.sm },
  extraGroupTitle: { fontWeight: '600', color: colors.text },
});

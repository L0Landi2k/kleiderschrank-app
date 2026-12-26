import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { TextField } from '@/components/wardrobe/fields';
import { Button, IconButton, Notice, Txt } from '@/components/ui';
import { categoryLabel } from '@/domain/catalog';
import { accessoryMatches, packGroups, packProgress, type PackItem } from '@/domain/trip';
import { extraGroupLabel, groupExtras, travelDayPieces } from '@/domain/packing';
import type { Garment, Trip, WardrobeType } from '@/domain/types';
import { t, tp } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

import { daysLabel } from './format';

/** Abhak-Kreis: leer = noch nicht gepackt, schwarz mit Haken = gepackt. */
function Check({ on }: { on: boolean }) {
  return <View style={[styles.check, on && styles.checkOn]}>{on ? <Ionicons name="checkmark" size={16} color={colors.onAccent} /> : null}</View>;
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
      {progress.done === 0 ? (
        <Txt variant="small" muted testID="pack-edit-hint">
          {t('Etwas ist in der Wäsche oder gefällt dir nicht? Über die drei Punkte tauschst du es aus.')}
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
            return (
              <View key={garment.id} style={styles.pieceRow}>
                <Pressable
                  testID={`pack-item-${garment.id}`}
                  accessibilityRole="checkbox"
                  accessibilityLabel={t('{name}, {note}', {
                    name: garment.name,
                    note,
                  })}
                  accessibilityState={{ checked: packed }}
                  onPress={() => onTogglePiece(garment.id)}
                  onLongPress={() => onEditPiece(garment)}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                  <Check on={packed} />
                  <View style={[styles.thumb, packed && styles.thumbDone]}>
                    <GarmentImage garment={garment} aspect={1} padding="10%" />
                  </View>
                  <View style={styles.rowText}>
                    <Txt numberOfLines={1} style={packed && styles.doneText}>
                      {garment.name}
                    </Txt>
                    <Txt variant="caption" style={garment.archivedAt ? styles.archived : undefined}>
                      {note}
                    </Txt>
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
              </View>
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
  pieceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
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

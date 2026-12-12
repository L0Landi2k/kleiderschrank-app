import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Notice, Txt } from '@/components/ui';
import { categoryLabel } from '@/domain/catalog';
import type { GroupItem } from '@/domain/groupPhoto';
import { t, tp } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

import { ScanBar } from './ProcessingStep';

/** Gruppenfoto wird nach Teilen durchsucht. */
export function GroupDetectingStep({ photoUri, onCancel }: { photoUri: string; onCancel: () => void }) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Txt variant="display">{t('Teile werden gesucht')}</Txt>
      <Txt muted>{t('Die App sucht jedes einzelne Teil auf deinem Foto.')}</Txt>
      <View style={[styles.photoWrap, { aspectRatio: 3 / 4 }]}>
        <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={t('Ausgewähltes Foto')} />
        <View style={styles.veil} />
        <ScanBar />
      </View>
      <Button testID="group-cancel" variant="ghost" label={t('Abbrechen')} onPress={onCancel} />
    </ScrollView>
  );
}

/**
 * Gefundene Teile prüfen: Foto mit nummerierten Rahmen und Liste zum An- und Abwählen.
 * Abgeschnittene oder gestapelte Teile sind zunächst abgewählt.
 */
export function GroupPhotoStep({
  photoUri,
  aspect,
  items,
  room,
  busy,
  onConfirm,
  onRetake,
}: {
  photoUri: string;
  aspect: number;
  items: GroupItem[];
  /** Freie Plätze im Schrank (Abo-Stufe). */
  room: number;
  busy?: boolean;
  onConfirm: (items: GroupItem[]) => void;
  onRetake: () => void;
}) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set(items.filter((i) => i.complete).slice(0, room).map((i) => i.n)));
  const toggle = (n: number) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(n)) next.delete(n);
      else if (next.size < room) next.add(n);
      return next;
    });
  const chosen = items.filter((i) => selected.has(i.n));

  if (!items.length) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Txt variant="display">{t('Keine Teile gefunden')}</Txt>
        <Txt muted>{t('Leg die Teile mit etwas Abstand nebeneinander auf eine ruhige Fläche und fotografiere sie von oben.')}</Txt>
        <Button testID="group-retake" label={t('Anderes Foto')} icon="camera-outline" onPress={onRetake} />
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content}>
        <Txt variant="display">{tp(items.length, '1 Teil gefunden', '{count} Teile gefunden')}</Txt>
        <Txt muted>{t('Tippe Teile an, die nicht in den Schrank sollen.')}</Txt>

        <View style={[styles.photoWrap, { aspectRatio: aspect }]} testID="group-photo">
          <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFill} contentFit="fill" accessibilityLabel={t('Dein Foto')} />
          {items.map((item) => {
            const on = selected.has(item.n);
            return (
              <Pressable
                key={item.n}
                testID={`group-box-${item.n}`}
                accessibilityRole="checkbox"
                accessibilityLabel={item.label}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(item.n)}
                style={[
                  styles.box,
                  on ? styles.boxOn : styles.boxOff,
                  {
                    left: `${item.box.x0 * 100}%`,
                    top: `${item.box.y0 * 100}%`,
                    width: `${(item.box.x1 - item.box.x0) * 100}%`,
                    height: `${(item.box.y1 - item.box.y0) * 100}%`,
                  },
                ]}>
                <View style={[styles.number, !on && styles.numberOff]}>
                  <Txt variant="caption" style={{ color: on ? colors.onAccent : colors.text, fontWeight: '700' }}>
                    {item.n}
                  </Txt>
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.list}>
          {items.map((item) => {
            const on = selected.has(item.n);
            return (
              <Pressable
                key={item.n}
                testID={`group-item-${item.n}`}
                accessibilityRole="checkbox"
                accessibilityLabel={item.label}
                accessibilityState={{ checked: on }}
                onPress={() => toggle(item.n)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
                <View style={[styles.number, styles.numberRow, !on && styles.numberOff]}>
                  <Txt variant="caption" style={{ color: on ? colors.onAccent : colors.text, fontWeight: '700' }}>
                    {item.n}
                  </Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt variant="body" numberOfLines={1} style={!on && { color: colors.textMuted }}>
                    {item.label}
                  </Txt>
                  <Txt variant="caption" numberOfLines={1}>
                    {item.complete ? categoryLabel(item.category) : t('Nur teilweise zu sehen, besser einzeln fotografieren')}
                  </Txt>
                </View>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.text : colors.borderStrong} />
              </Pressable>
            );
          })}
        </View>

        {items.length > room ? (
          <Notice text={tp(room, 'In deinem Schrank ist noch Platz für 1 Teil.', 'In deinem Schrank ist noch Platz für {count} Teile.')} />
        ) : null}
        <Txt variant="caption">{t('Die Teile kommen im Hintergrund in deinen Schrank, jedes einzeln freigestellt. Du kannst sie danach prüfen.')}</Txt>
      </ScrollView>
      <View style={styles.footer}>
        <Button
          testID="group-confirm"
          label={chosen.length ? tp(chosen.length, '1 Teil hinzufügen', '{count} Teile hinzufügen') : t('Nichts ausgewählt')}
          icon="add"
          disabled={!chosen.length}
          loading={busy}
          onPress={() => onConfirm(chosen)}
        />
        <Button testID="group-retake" variant="ghost" label={t('Anderes Foto')} onPress={onRetake} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  photoWrap: { width: '100%', backgroundColor: colors.tile, overflow: 'hidden', borderRadius: radius.md, marginTop: spacing.sm },
  veil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlayLight, opacity: 0.4 },
  box: { position: 'absolute', borderRadius: radius.sm, borderWidth: 2 },
  boxOn: { borderColor: colors.accent },
  boxOff: { borderColor: colors.overlayLight, borderStyle: 'dashed', backgroundColor: colors.overlayLight },
  number: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    minWidth: 24,
    height: 24,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  numberRow: { position: 'relative', top: 0, left: 0 },
  numberOff: { backgroundColor: colors.surface },
  list: { gap: spacing.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52 },
  footer: {
    padding: spacing.lg,
    gap: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
});

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { TopBar } from '@/components/market/parts';
import { Button, Card, Chip, EmptyState, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { CHILD_KIND_INFO, CHILD_KINDS, CHILD_LIMITS, CHILD_SIZES, childKindLabel, childKindName, warmthLabel, type ChildItemKind, type ChildSlot, type Warmth } from '@/domain/children';
import { t } from '@/i18n';
import { addItem, archiveItems, removeItem, updateItem, useChildren } from '@/services/family';
import { useFamilyStore } from '@/store/family';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { errorText, Stepper } from './shared';

const GROUPS: { slots: ChildSlot[]; title: () => string }[] = [
  { slots: ['base', 'onepiece'], title: () => t('Drunter und Einteiler') },
  { slots: ['top', 'bottom'], title: () => t('Oberteile und Hosen') },
  { slots: ['outer'], title: () => t('Für draußen') },
  { slots: ['head', 'hands', 'feet', 'extra'], title: () => t('Kopf, Hände, Füße') },
  { slots: ['sleep'], title: () => t('Schlafen') },
];
const WARMTHS: Warmth[] = [1, 2, 3, 4];
const TOGS = [0.5, 1, 2.5, 3.5];

/** Teil eintragen oder ändern: Art, Größe, Wärme, Anzahl. Ohne Foto, in wenigen Sekunden. */
export function ChildItemScreen() {
  const { child: childId, item: itemId, size: sizeParam } = useLocalSearchParams<{ child?: string; item?: string; size?: string }>();
  const child = useChildren().find((c) => c.id === childId);
  const existing = useFamilyStore((s) => s.doc.items.find((i) => i.id === itemId && !i.deletedAt));
  const [kind, setKind] = useState<ChildItemKind | null>(existing?.kind ?? null);
  const [size, setSize] = useState<number>(existing?.size ?? (Number(sizeParam) || child?.size || 62));
  const [warmth, setWarmth] = useState<Warmth | null>(existing?.warmth ?? null);
  const [tog, setTog] = useState<number | null>(existing?.tog ?? null);
  const [count, setCount] = useState(existing?.count ?? 1);
  const [label, setLabel] = useState(existing?.label ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [added, setAdded] = useState<string | null>(null);

  if (!child) {
    return (
      <Screen background={colors.canvas}>
        <TopBar title={t('Teil eintragen')} testID="child-item" fallback="/household" />
        <EmptyState icon="alert-circle-outline" title={t('Profil nicht gefunden')} />
      </Screen>
    );
  }
  const w = warmth ?? (kind ? CHILD_KIND_INFO[kind].warmth : null);
  const cleanLabel = label.replace(/\s+/g, ' ').trim();

  const run = async (fn: () => Promise<void>, after: () => void) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      after();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = (again: boolean) => {
    if (!kind || !w) return;
    const input = { kind, size, warmth: w, count, ...(kind === 'sleeping_bag' && tog != null ? { tog } : {}), ...(cleanLabel ? { label: cleanLabel } : {}) };
    if (existing) return void run(() => updateItem(existing.id, { size, warmth: w, count, tog: input.tog, label: input.label }), () => router.back());
    void run(
      () => addItem(child.id, input),
      () => {
        if (!again) return router.back();
        setAdded(t('Eingetragen: {count} × {what} in Größe {size}', { count, what: childKindLabel(kind, count), size }));
        setKind(null);
        setWarmth(null);
        setTog(null);
        setCount(1);
        setLabel('');
      },
    );
  };

  return (
    <Screen background={colors.canvas}>
      <TopBar title={existing ? t('Teil ändern') : t('Teile für {name}', { name: child.name })} testID="child-item" fallback="/household" />
      <KeyboardScroll contentContainerStyle={styles.content} testID="child-item-scroll">
        {added ? <Notice tone="success" icon="checkmark-circle-outline" text={added} /> : null}
        {existing ? (
          <Txt variant="headline">{childKindName(existing.kind)}</Txt>
        ) : (
          <Card style={styles.card}>
            {GROUPS.map((g) => (
              <View key={g.slots.join()} style={styles.group}>
                <Txt variant="caption">{g.title()}</Txt>
                <View style={styles.chips}>
                  {CHILD_KINDS.filter((k) => g.slots.includes(CHILD_KIND_INFO[k].slot)).map((k) => (
                    <Chip
                      key={k}
                      testID={`child-kind-${k}`}
                      label={childKindName(k)}
                      selected={kind === k}
                      onPress={() => {
                        setKind(k);
                        setWarmth(null);
                        setAdded(null);
                      }}
                    />
                  ))}
                </View>
              </View>
            ))}
          </Card>
        )}

        {kind ? (
          <>
            <Card style={styles.card}>
              <Txt variant="label">{t('Größe')}</Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                {CHILD_SIZES.map((s) => (
                  <Chip key={s.size} testID={`item-size-${s.size}`} label={String(s.size)} selected={size === s.size} onPress={() => setSize(s.size)} accessibilityLabel={t('Größe {size}', { size: s.size })} />
                ))}
              </ScrollView>
              <Txt variant="label" style={styles.gap}>
                {t('Wie warm?')}
              </Txt>
              <View style={styles.chips}>
                {WARMTHS.map((v) => (
                  <Chip key={v} testID={`item-warmth-${v}`} label={warmthLabel(v)} selected={w === v} onPress={() => setWarmth(v)} />
                ))}
              </View>
              {kind === 'sleeping_bag' ? (
                <>
                  <Txt variant="label" style={styles.gap}>
                    {t('TOG-Wert laut Etikett')}
                  </Txt>
                  <View style={styles.chips}>
                    {TOGS.map((v) => (
                      <Chip key={v} testID={`item-tog-${v}`} label={v.toLocaleString(undefined, { minimumFractionDigits: 1 })} selected={tog === v} onPress={() => setTog(tog === v ? null : v)} accessibilityLabel={t('TOG {tog}', { tog: v })} />
                    ))}
                  </View>
                  <Txt variant="caption">{t('Wenn du ihn nicht kennst, lass das Feld leer.')}</Txt>
                </>
              ) : null}
              <View style={[styles.countRow, styles.gap]}>
                <Txt variant="label" style={{ flex: 1 }}>
                  {t('Anzahl')}
                </Txt>
                <Stepper testID="item-count" label={t('Anzahl')} value={count} max={CHILD_LIMITS.countMax} onChange={setCount} />
              </View>
              <TextField testID="item-label" accessibilityLabel={t('Notiz')} placeholder={t('Notiz, z. B. „von Oma“ (freiwillig)')} value={label} onChangeText={setLabel} maxLength={CHILD_LIMITS.labelMax} />
            </Card>
            {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
            {existing ? (
              <>
                <Button testID="item-save" label={t('Speichern')} loading={busy} onPress={() => save(false)} />
                <View style={styles.links}>
                  <TextLink
                    testID="item-archive"
                    label={existing.archivedAt ? t('Zurück in den Bestand') : t('Aussortieren')}
                    onPress={() => void run(() => archiveItems([existing.id], !existing.archivedAt), () => router.back())}
                  />
                  <TextLink testID="item-remove" label={t('Löschen')} onPress={() => void run(() => removeItem(existing.id), () => router.back())} />
                </View>
              </>
            ) : (
              <>
                <Button testID="item-save-more" label={t('Eintragen und weiter')} icon="add" loading={busy} onPress={() => save(true)} />
                <Button testID="item-save" variant="outline" label={t('Eintragen und fertig')} disabled={busy} onPress={() => save(false)} />
              </>
            )}
          </>
        ) : added ? (
          <Button testID="item-done" variant="outline" label={t('Fertig')} onPress={() => router.back()} />
        ) : (
          <Txt variant="caption" center>
            {t('Wähle, was du eintragen möchtest. Ein Foto braucht es nicht.')}
          </Txt>
        )}
      </KeyboardScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  card: { gap: spacing.sm },
  group: { gap: spacing.xs, marginBottom: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { gap: spacing.sm, paddingVertical: spacing.xs },
  gap: { marginTop: spacing.sm },
  countRow: { flexDirection: 'row', alignItems: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl },
});

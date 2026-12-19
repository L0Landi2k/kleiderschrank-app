import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TopBar } from '@/components/market/parts';
import { Button, Card, EmptyState, type IconName, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { ageLabel, ageMonths, CHILD_KIND_INFO, childItems, childKindLabel, gapLabel, growthCheck, pieceCount, warmthLabel, type ChildItem, type ChildProfile, type NeedGap } from '@/domain/children';
import { isBabyAge } from '@/domain/babyDress';
import { t, tp } from '@/i18n';
import { archiveItems, refreshFamily, updateChild, useChildren, useFamilyInfo } from '@/services/family';
import { useFamilyStore } from '@/store/family';
import { colors, MAX_CONTENT_WIDTH, radius, sizes, spacing } from '@/theme';

import { BabyCard } from './BabyCard';
import { errorText, Initial, localToday } from './shared';

/** Profil eines Kindes: Mitwachsen (zu klein, nächste Größe, was fehlt) und der Bestand als Stückliste. */
export function ChildScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const child = useChildren().find((c) => c.id === id);
  const info = useFamilyInfo();
  const doc = useFamilyStore((s) => s.doc);
  const [showArchive, setShowArchive] = useState(false);

  useEffect(() => {
    void refreshFamily();
  }, []);

  if (!child) {
    return (
      <Screen background={colors.canvas}>
        <TopBar title={t('Kind')} testID="child" fallback="/household" />
        <EmptyState icon="alert-circle-outline" title={t('Profil nicht gefunden')} />
      </Screen>
    );
  }
  const today = localToday();
  const all = childItems(doc, child.id);
  const stock = all.filter((i) => !i.archivedAt);
  const archived = all.filter((i) => i.archivedAt);
  const canEdit = (info?.maxChildren ?? 0) > 0;
  const check = growthCheck(child, stock, today);
  // Größen mit Bestand: aktuelle zuerst, dann größere, dann kleinere.
  const sizesInStock = [...new Set(stock.map((i) => i.size))].sort((a, b) => (a === child.size ? -1 : b === child.size ? 1 : a > child.size !== b > child.size ? (a > child.size ? -1 : 1) : a - b));
  const add = (size?: number) => router.push({ pathname: '/household/child/item', params: { child: child.id, ...(size ? { size: String(size) } : {}) } } as never);

  return (
    <Screen background={colors.canvas}>
      <TopBar title={child.name} testID="child" fallback="/household" />
      <KeyboardScroll contentContainerStyle={styles.content} testID="child-scroll">
        <View style={styles.head}>
          <Initial name={child.name} />
          <View style={{ flex: 1 }}>
            <Txt variant="headline" numberOfLines={1}>
              {child.name}
            </Txt>
            <Txt variant="caption" testID="child-meta">
              {t('{age} · Größe {size} · {teile}', { age: ageLabel(child.birth, today), size: child.size, teile: tp(pieceCount(stock), '1 Teil', '{count} Teile') })}
            </Txt>
          </View>
          {canEdit ? <TextLink testID="child-edit-link" label={t('Bearbeiten')} onPress={() => router.push({ pathname: '/household/child/edit', params: { id: child.id } } as never)} /> : null}
        </View>

        {!canEdit ? <Notice tone="info" icon="lock-closed-outline" text={t('Zum Bearbeiten braucht es Familie oder Premium. Eure Liste bleibt erhalten.')} /> : null}

        {info?.baby && isBabyAge(child, today) && stock.length ? <BabyCard child={child} stock={stock} /> : null}

        {stock.length === 0 && archived.length === 0 ? (
          <Card style={styles.card} testID="child-empty">
            <Txt variant="headline">{t('Was hat {name} im Schrank?', { name: child.name })}</Txt>
            <Txt muted>{t('Trag ein, was da ist: Art, Größe, Anzahl. Dann siehst du, was fehlt, und weißt rechtzeitig, wenn die nächste Größe ansteht.')}</Txt>
            {canEdit ? <Button testID="child-add-first" label={t('Teile eintragen')} icon="add" onPress={() => add()} /> : null}
          </Card>
        ) : (
          <Growth child={child} check={check} months={ageMonths(child.birth, today)} canEdit={canEdit} onAdd={add} />
        )}

        {stock.length ? (
          <View style={styles.block}>
            <View style={styles.blockHead}>
              <Txt variant="label" style={{ flex: 1 }}>
                {t('Im Schrank')}
              </Txt>
              {canEdit ? <TextLink testID="child-add-item" label={t('Teile eintragen')} onPress={() => add()} /> : null}
            </View>
            {sizesInStock.map((size) => (
              <Card key={size} style={styles.rows} testID={`child-size-block-${size}`}>
                <Txt variant="caption" style={styles.sizeTitle}>
                  {size === child.size ? t('Größe {size} · passt jetzt', { size }) : size > child.size ? t('Größe {size} · zum Reinwachsen', { size }) : t('Größe {size} · zu klein', { size })}
                </Txt>
                {stock
                  .filter((i) => i.size === size)
                  .sort((a, b) => a.kind.localeCompare(b.kind))
                  .map((i) => (
                    <ItemRow key={i.id} item={i} childId={child.id} canEdit={canEdit} />
                  ))}
              </Card>
            ))}
          </View>
        ) : null}

        {archived.length ? (
          <View style={styles.block}>
            <TextLink testID="child-archive-toggle" label={showArchive ? t('Aussortiertes ausblenden') : tp(pieceCount(archived), 'Aussortiert: 1 Teil', 'Aussortiert: {count} Teile')} onPress={() => setShowArchive(!showArchive)} />
            {showArchive ? (
              <Card style={styles.rows}>
                {archived.map((i) => (
                  <ItemRow key={i.id} item={i} childId={child.id} canEdit={canEdit} showSize />
                ))}
              </Card>
            ) : null}
          </View>
        ) : null}
      </KeyboardScroll>
    </Screen>
  );
}

function GapList({ gaps, testID }: { gaps: NeedGap[]; testID: string }) {
  return (
    <View style={styles.gaps} testID={testID}>
      {gaps.slice(0, 6).map((g) => (
        <View key={g.kinds.join()} style={styles.gap}>
          <Ionicons name={CHILD_KIND_INFO[g.kinds[0]].icon as IconName} size={15} color={colors.textMuted} />
          <Txt variant="small" style={{ flex: 1 }}>
            {gapLabel(g)}
          </Txt>
        </View>
      ))}
    </View>
  );
}

/** „Mitwachsen“: höchstens drei ruhige Hinweise, jeder mit einem Grund und einer Aktion. */
function Growth({ child, check, months, canEdit, onAdd }: { child: ProfileLike; check: ReturnType<typeof growthCheck>; months: number; canEdit: boolean; onAdd: (size?: number) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [keep, setKeep] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const outgrown = pieceCount(check.outgrown);
  const askSize = check.suggestSize && !keep;
  // Steht die nächste Größe an, lohnt Nachkaufen in der alten nicht mehr: nur einen der beiden Hinweise zeigen.
  const gaps = check.upcoming ? [] : check.gaps;
  const nothing = !askSize && !outgrown && !check.upcoming && !gaps.length;
  return (
    <View style={styles.block} testID="child-growth">
      <Txt variant="label" style={styles.blockTitle}>
        {t('Mitwachsen')}
      </Txt>
      {askSize ? (
        <Card style={styles.card} testID="growth-size">
          <Txt variant="button">{t('Passt Größe {size} noch?', { size: child.size })}</Txt>
          <Txt variant="small" muted>
            {months < 24
              ? tp(months, 'Mit einem Monat tragen viele Kinder schon Größe {size}.', 'Mit {count} Monaten tragen viele Kinder schon Größe {size}.', { size: check.suggestSize! })
              : tp(Math.floor(months / 12), 'Mit einem Jahr tragen viele Kinder schon Größe {size}.', 'Mit {count} Jahren tragen viele Kinder schon Größe {size}.', { size: check.suggestSize! })}{' '}
            {t('Das ist nur ein Richtwert, Kinder wachsen unterschiedlich.')}
          </Txt>
          {canEdit ? (
            <View style={styles.buttons}>
              <Button testID="growth-size-up" small label={t('Trägt jetzt {size}', { size: check.suggestSize! })} loading={busy} onPress={() => void run(() => updateChild(child.id, { size: check.suggestSize! }))} style={{ flex: 1 }} />
              <Button testID="growth-size-keep" small variant="ghost" label={t('Passt noch')} disabled={busy} onPress={() => setKeep(true)} />
            </View>
          ) : null}
        </Card>
      ) : null}
      {outgrown ? (
        <Card style={styles.card} testID="growth-outgrown">
          <Txt variant="button">{tp(outgrown, 'Ein Teil ist kleiner als Größe {size}', '{count} Teile sind kleiner als Größe {size}', { size: child.size })}</Txt>
          <Txt variant="small" muted>
            {t('Aussortiertes zählt nicht mehr mit, bleibt aber in der Liste, z. B. zum Weitergeben oder fürs Geschwisterchen.')}
          </Txt>
          {canEdit ? <Button testID="growth-archive" small variant="outline" label={t('Aussortieren')} icon="archive-outline" loading={busy} onPress={() => void run(() => archiveItems(check.outgrown.map((i) => i.id)))} /> : null}
        </Card>
      ) : null}
      {check.upcoming ? (
        <Card style={styles.card} testID="growth-next">
          <Txt variant="button">{t('Größe {size} steht bald an', { size: check.upcoming.size })}</Txt>
          <Txt variant="small" muted>
            {check.upcoming.have ? tp(check.upcoming.have, 'Ein Teil ist schon da.', '{count} Teile sind schon da.') : t('In dieser Größe ist noch nichts eingetragen.')}{' '}
            {check.upcoming.gaps.length ? t('Für die Grundausstattung fehlen noch:') : t('Die Grundausstattung ist komplett.')}
          </Txt>
          {check.upcoming.gaps.length ? <GapList gaps={check.upcoming.gaps} testID="growth-next-gaps" /> : null}
          {canEdit ? <TextLink testID="growth-next-add" label={t('Teile in Größe {size} eintragen', { size: check.upcoming.size })} onPress={() => onAdd(check.upcoming!.size)} /> : null}
        </Card>
      ) : null}
      {gaps.length ? (
        <Card style={styles.card} testID="growth-gaps">
          <Txt variant="button">{t('In Größe {size} fehlt noch', { size: child.size })}</Txt>
          <GapList gaps={gaps} testID="growth-gap-list" />
          <Txt variant="caption">{t('Orientierung für etwa eine Woche ohne tägliches Waschen, passend zur Jahreszeit.')}</Txt>
        </Card>
      ) : null}
      {nothing ? <Notice tone="success" icon="checkmark-circle-outline" text={t('Alles Wichtige in Größe {size} ist da.', { size: child.size })} /> : null}
      {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
    </View>
  );
}

type ProfileLike = Pick<ChildProfile, 'id' | 'size'>;

function ItemRow({ item, childId, canEdit, showSize }: { item: ChildItem; childId: string; canEdit: boolean; showSize?: boolean }) {
  const meta = [showSize ? t('Größe {size}', { size: item.size }) : null, warmthLabel(item.warmth), item.tog != null ? t('TOG {tog}', { tog: item.tog }) : null, item.label].filter(Boolean).join(' · ');
  const label = t('{count} × {what}', { count: item.count, what: childKindLabel(item.kind, item.count) });
  return (
    <Pressable
      testID={`child-item-${item.kind}-${item.size}`}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${meta}`}
      disabled={!canEdit}
      onPress={() => router.push({ pathname: '/household/child/item', params: { child: childId, item: item.id } } as never)}
      style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}>
      <View style={styles.itemIcon}>
        <Ionicons name={CHILD_KIND_INFO[item.kind].icon as IconName} size={18} color={colors.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt variant="small">{label}</Txt>
        <Txt variant="caption" numberOfLines={1}>
          {meta}
        </Txt>
      </View>
      {canEdit ? <Ionicons name="chevron-forward" size={16} color={colors.textFaint} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  card: { gap: spacing.sm },
  block: { gap: spacing.sm },
  blockHead: { flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing.xs },
  blockTitle: { marginLeft: spacing.xs },
  rows: { paddingVertical: spacing.sm, gap: spacing.xs },
  sizeTitle: { marginBottom: spacing.xs },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  gaps: { gap: spacing.xs },
  gap: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizes.icon },
  itemIcon: { width: sizes.iconCircle, height: sizes.iconCircle, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
});

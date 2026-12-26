import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { FeatureGate } from '@/components/account/FeatureGate';
import { TopBar } from '@/components/market/parts';
import { defaultOccasion } from '@/components/outfit/dates';
import { PieceStrip } from '@/components/outfit/PieceStrip';
import { Button, Chip, EmptyState, type IconName, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { Segmented, TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { HOUSEHOLD, rankPairs, type PairScore } from '@/domain/household';
import { allOccasions, resolveOccasion } from '@/domain/occasions';
import { laundryOn } from '@/domain/laundry';
import { missingForOutfits, suggestOutfits } from '@/domain/outfitEngine';
import { EMPTY_PREFS, type Garment, type Occasion, type OutfitSuggestion, type WardrobeType } from '@/domain/types';
import { t } from '@/i18n';
import { ownShareFiles, sendSuggestion, useHousehold, usePartnerWardrobe } from '@/services/household';
import { studioBase } from '@/services/studio/fit';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing, stroke } from '@/theme';

import { Look, onModel } from './Look';
import { pairReasonText } from './pairText';

type Mode = 'free' | 'match';

const bagMode = (type: WardrobeType | undefined) => (type === 'men' ? ('optional' as const) : ('preferred' as const));

/**
 * „Outfit für {Partner}“ und „Passend zu mir“: Vorschläge der Outfit-Engine aus dem geteilten Schrank des Partners,
 * am Modell des Partners gezeigt (sonst als Collage). Alles lokal gerechnet, ohne KI und ohne Kosten.
 */
export function PartnerOutfitScreen() {
  return (
    <FeatureGate feature="partner" title={t('Partner & Familie')} icon="people-outline" back>
      <Inner />
    </FeatureGate>
  );
}

function Inner() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const household = useHousehold();
  const partner = household?.partner;
  const name = partner?.name ?? '';
  const { garments: shared, base: theirBase, wardrobe, progress } = usePartnerWardrobe();
  const mine = useActiveGarments();
  const profile = useWardrobe((s) => s.profile);
  const prefs = useWardrobe((s) => s.prefs);
  const wearLog = useWardrobe((s) => s.wearLog);
  const [mode, setMode] = useState<Mode>(params.mode === 'match' ? 'match' : 'free');
  const [occasion, setOccasion] = useState<Occasion>(() => defaultOccasion());
  const [seed, setSeed] = useState(1);
  const [mineKey, setMineKey] = useState<string | null>(null);
  const [sent, setSent] = useState<string[]>([]);

  const today = isoDate();
  const rule = resolveOccasion(occasion);
  const theirPool = forWardrobe(shared, wardrobe?.wardrobeType);
  const missing = missingForOutfits(theirPool);
  const theirById = new Map(shared.map((g) => [g.id, g]));
  const candidates = missing ? [] : suggestOutfits(theirPool, EMPTY_PREFS, { occasion: rule, seed, today, bagMode: bagMode(wardrobe?.wardrobeType), count: mode === 'match' ? 14 : 6, unavailableIds: new Set(laundryOn(theirPool, [], today).keys()) });
  const itemsOf = (s: OutfitSuggestion, byId: Map<string, Garment>) => s.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);

  // Mein Look (für „Passend zu mir“): die besten Vorschläge aus meinem Schrank zum selben Anlass.
  const myPool = forWardrobe(mine, profile.wardrobeType).filter((g) => !g.storedAt);
  const myById = new Map(mine.map((g) => [g.id, g]));
  const myLooks = mode === 'match' && !missingForOutfits(myPool) ? suggestOutfits(myPool, prefs, { occasion: rule, seed: 1, today, bagMode: bagMode(profile.wardrobeType), count: 4, unavailableIds: new Set(laundryOn(myPool, wearLog, today, profile.laundryDays).keys()) }) : [];
  const myLook = myLooks.find((l) => l.key === mineKey) ?? myLooks[0];
  const myItems = myLook ? itemsOf(myLook, myById) : [];
  const myBase = studioBase(profile);

  const list: { s: OutfitSuggestion; items: Garment[]; pair?: PairScore }[] =
    mode === 'match' && myLook
      ? rankPairs(
          myItems,
          candidates.map((s) => ({ s, items: itemsOf(s, theirById), own: s.score / 100 })),
        ).slice(0, 5)
      : mode === 'match'
        ? []
        : candidates.map((s) => ({ s, items: itemsOf(s, theirById) }));

  const send = async (s: OutfitSuggestion, note: string) => {
    const withFiles = mode === 'match' && myLook ? await ownShareFiles(myLook.garmentIds) : [];
    await sendSuggestion({ garmentIds: s.garmentIds, withFiles, note: note.trim() || undefined });
    setSent((x) => [...x, s.key]);
  };

  let body;
  if (!partner) {
    body = <EmptyState icon="people-outline" title={t('Noch nicht verbunden')} text={t('Verbinde dich zuerst unter Profil → „Partner & Familie“.')} />;
  } else if (!partner.shareWardrobe || !partner.wardrobe) {
    body = <EmptyState icon="time-outline" title={t('{name} teilt gerade nichts', { name })} text={t('Sobald {name} den Schrank teilt, kannst du hier Outfits zusammenstellen.', { name })} />;
  } else if (missing && progress) {
    body = (
      <EmptyState icon="cloud-download-outline" title={t('{name}s Schrank wird geladen', { name })} text={t('{done} von {total} Bildern', { done: progress.done, total: progress.total })} />
    );
  } else if (missing) {
    body = <EmptyState icon="shirt-outline" title={t('Noch zu wenig im geteilten Schrank')} text={t('Für ein Outfit braucht es mindestens ein Oberteil, eine Hose oder einen Rock und Schuhe. Sobald {name} mehr aufgenommen hat, geht es los.', { name })} />;
  } else {
    body = (
      <>
        <Segmented<Mode>
          testIDPrefix="partner-mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'free', label: t('Für {name}', { name }) },
            { value: 'match', label: t('Passend zu mir') },
          ]}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsScroll}>
          {allOccasions().map((o) => (
            <Chip key={o.id} testID={`partner-occasion-${o.id}`} label={o.label} icon={o.icon as IconName} selected={o.id === occasion} onPress={() => setOccasion(o.id as Occasion)} />
          ))}
        </ScrollView>
        {!partner.allowSuggest ? <Notice tone="info" icon="eye-outline" text={t('{name} möchte gerade keine Vorschläge bekommen. Ansehen geht trotzdem.', { name })} /> : null}
        {mode === 'match' ? (
          myLooks.length ? (
            <View style={styles.mine}>
              <Txt variant="label">{t('Dein Look')}</Txt>
              <View style={styles.mineRow}>
                {myLooks.map((l, i) => {
                  const active = l.key === myLook?.key;
                  return (
                    <Pressable
                      key={l.key}
                      testID={`partner-mine-${i}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={t('Mein Look {n}: {title}', { n: i + 1, title: l.title })}
                      onPress={() => setMineKey(l.key)}
                      style={[styles.mineTile, active && styles.mineTileActive]}>
                      <Look base={myBase} garments={itemsOf(l, myById)} style={styles.fill} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : (
            <Notice tone="info" icon="shirt-outline" text={t('Für „Passend zu mir“ braucht dein eigener Schrank genug Teile für ein Outfit.')} />
          )
        ) : null}
        {list.map(({ s, items, pair }, i) => (
          <OutfitCard
            key={s.key}
            index={i}
            name={name}
            title={s.title}
            items={items}
            theirBase={theirBase}
            mine={mode === 'match' ? { items: myItems, base: myBase } : undefined}
            pair={pair}
            canSend={partner.allowSuggest}
            sent={sent.includes(s.key)}
            onSend={(note) => send(s, note)}
          />
        ))}
        {list.length ? (
          <View style={styles.more}>
            <Button testID="partner-reshuffle" variant="secondary" icon="shuffle" label={t('Neue Vorschläge')} onPress={() => setSeed((x) => x + 1)} />
          </View>
        ) : mode === 'free' || myLooks.length ? (
          <Txt muted center>
            {t('Für diesen Anlass findet sich in {name}s Schrank gerade nichts Passendes.', { name })}
          </Txt>
        ) : null}
      </>
    );
  }

  return (
    <Screen>
      <TopBar title={partner ? t('Outfit für {name}', { name }) : t('Partner & Familie')} testID="partner-outfit" fallback="/household" />
      <KeyboardScroll contentContainerStyle={styles.content} testID="partner-outfit-scroll">
        {body}
      </KeyboardScroll>
    </Screen>
  );
}

function OutfitCard({
  index,
  name,
  title,
  items,
  theirBase,
  mine,
  pair,
  canSend,
  sent,
  onSend,
}: {
  index: number;
  name: string;
  title: string;
  items: Garment[];
  theirBase: Parameters<typeof Look>[0]['base'];
  mine?: { items: Garment[]; base: Parameters<typeof Look>[0]['base'] };
  pair?: PairScore;
  canSend: boolean;
  sent: boolean;
  onSend: (note: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await onSend(note);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t('Das hat nicht geklappt. Bitte später erneut versuchen.'));
    } finally {
      setBusy(false);
    }
  };
  const reasons = pair?.reasons.map(pairReasonText) ?? [];
  // Nebeneinander nur dann am Modell, wenn beide Looks es können; sonst beide als Collage.
  const collage = !!mine && !(onModel(mine.base, mine.items) && onModel(theirBase, items));
  return (
    <View style={styles.card} testID={`partner-card-${index}`}>
      {mine ? (
        <View style={styles.pair}>
          <View style={styles.pairSide}>
            <View style={styles.look}>
              <Look base={mine.base} garments={mine.items} collage={collage} style={styles.fill} label={t('Dein Look am Modell')} />
            </View>
            <Txt variant="caption" center>
              {t('Du')}
            </Txt>
          </View>
          <View style={[styles.pairSide, styles.pairSecond]}>
            <View style={styles.look}>
              <Look base={theirBase} garments={items} collage={collage} style={styles.fill} label={t('Look für {name}', { name })} testID={`partner-look-${index}`} />
            </View>
            <Txt variant="caption" center>
              {name}
            </Txt>
          </View>
        </View>
      ) : (
        <View style={styles.single}>
          <Look base={theirBase} garments={items} style={styles.fill} label={t('Look für {name}', { name })} testID={`partner-look-${index}`} />
        </View>
      )}
      <View style={styles.cardBody}>
        <Txt variant="title">{title}</Txt>
        {reasons.length ? (
          <Txt variant="small" muted testID={`partner-reasons-${index}`}>
            {reasons.join(' · ')}
          </Txt>
        ) : null}
        <PieceStrip garments={items} background={colors.bg} />
        {sent ? (
          <Notice tone="success" icon="checkmark-circle-outline" text={t('Vorgeschlagen. {name} sieht es beim nächsten Öffnen der App.', { name })} />
        ) : !canSend ? null : open ? (
          <>
            <TextField
              testID={`partner-note-${index}`}
              accessibilityLabel={t('Nachricht zum Vorschlag')}
              placeholder={t('Nachricht dazu (optional)')}
              value={note}
              onChangeText={setNote}
              maxLength={HOUSEHOLD.noteMax}
            />
            <View style={styles.sendRow}>
              <Button testID={`partner-send-${index}`} small label={t('Senden')} icon="paper-plane-outline" loading={busy} onPress={() => void submit()} style={{ flex: 1 }} />
              <TextLink testID={`partner-cancel-${index}`} label={t('Abbrechen')} onPress={() => setOpen(false)} />
            </View>
            {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
          </>
        ) : (
          <Button testID={`partner-suggest-${index}`} small variant="secondary" icon="heart-outline" label={t('{name} vorschlagen', { name })} onPress={() => setOpen(true)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  chipsScroll: { marginHorizontal: -spacing.lg, flexGrow: 0 },
  chips: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  mine: { gap: spacing.sm },
  mineRow: { flexDirection: 'row', gap: spacing.sm },
  mineTile: { flex: 1, maxWidth: 96, aspectRatio: 0.6, borderRadius: radius.md, overflow: 'hidden', borderWidth: stroke.thick, borderColor: 'transparent', backgroundColor: colors.tile },
  mineTileActive: { borderColor: colors.accent },
  fill: { flex: 1 },
  card: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface },
  pair: { flexDirection: 'row', backgroundColor: colors.tile, paddingBottom: spacing.sm },
  pairSide: { flex: 1, gap: spacing.xs },
  pairSecond: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.borderStrong },
  look: { height: 300 },
  single: { height: 360, backgroundColor: colors.tile },
  cardBody: { padding: spacing.md, gap: spacing.md },
  sendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  more: { alignItems: 'center' },
});

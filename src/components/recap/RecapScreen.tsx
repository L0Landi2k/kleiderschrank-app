import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Share, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { GarmentImage } from '@/components/GarmentImage';
import { openTab } from '@/components/nav';
import { POSTER_ASPECT } from '@/components/share/OutfitPoster';
import { usePosterShare } from '@/components/share/usePosterShare';
import { Button, ColorDot, Divider, EmptyState, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { formatPrice, isoDate } from '@/domain/catalog';
import { isMonth, monthOf, monthRecap, shiftMonth, type MonthRecap } from '@/domain/monthRecap';
import { formatRange } from '@/domain/resale';
import type { Garment } from '@/domain/types';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { RecapPoster } from './RecapPoster';
import { monthLabel, monthName, recapShareText, recapTitle, thinLine } from './recapText';

/** Breite der Lesespalte (wie eine Magazinseite). */
const READING_WIDTH = 560;

/**
 * Monatsrückblick „Dein Monat im Schrank“ (Route `/recap/YYYY-MM`): eine ruhige, redaktionelle Seite.
 * Was gezeigt wird, entscheidet `monthRecap` (Stufe und leere Abschnitte); hier wird nur dargestellt.
 */
export function RecapScreen() {
  const params = useLocalSearchParams<{ month?: string }>();
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const hydrated = useWardrobe((s) => s.hydrated);
  const markRecapSeen = useWardrobe((s) => s.markRecapSeen);

  const today = isoDate();
  const current = monthOf(today);
  // Ungültige oder künftige Monate: laufender Monat.
  const month = isMonth(params.month) && params.month <= current ? params.month : current;
  const recap = monthRecap(garments, wearLog, month, today);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((g): g is Garment => !!g);

  // Geöffnet = gesehen: Der Hinweis auf „Heute“ und im Tagebuch verschwindet.
  const running = recap.running;
  useEffect(() => {
    if (hydrated && !running) markRecapSeen(month);
  }, [hydrated, running, month, markRecapSeen]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/diary' as never));
  const goToday = () => openTab('/(tabs)/today');

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="recap-close" icon="close" size={24} label="Rückblick schließen" onPress={close} />
        <Txt variant="label" muted numberOfLines={1} style={styles.topTitle}>
          {recap.running ? 'Zwischenstand' : 'Monatsrückblick'}
        </Txt>
        <View style={styles.topSpacer} />
      </View>
      {recap.tier === 'empty' ? (
        <EmptyState
          icon="calendar-outline"
          title={recap.running ? `Dein ${monthName(month)} beginnt` : `Noch kein Rückblick für ${monthLabel(month, today)}`}
          text="Trag ein, was du anhast. Schon ab dem ersten Outfit entsteht hier dein Monatsrückblick."
          action={<Button testID="recap-empty-today" label="Zum heutigen Vorschlag" icon="arrow-forward" onPress={goToday} />}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} testID="recap-scroll">
          <Hero recap={recap} today={today} />
          {recap.tier === 'thin' ? (
            <ThinBody recap={recap} pick={pick} today={today} onToday={goToday} />
          ) : (
            <FullBody recap={recap} pick={pick} byId={byId} today={today} />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

/** Abschnitt mit sanftem Einblenden (gestaffelt). */
function Section({ index, children, style }: { index: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View entering={FadeInDown.delay(80 + index * 70).duration(420)} style={[styles.section, style]}>
      {children}
    </Animated.View>
  );
}

function Kicker({ children }: { children: ReactNode }) {
  return (
    <Txt variant="label" style={styles.kicker}>
      {children}
    </Txt>
  );
}

function Hero({ recap, today }: { recap: MonthRecap; today: string }) {
  const sub = recap.running
    ? `Stand ${Number(today.slice(8))}. ${monthName(recap.month)}`
    : recap.daysLogged === 1
      ? '1 Tag eingetragen'
      : `${recap.daysLogged} Tage eingetragen`;
  return (
    <Section index={0} style={styles.hero}>
      <Kicker>{`${monthName(recap.month)} ${recap.month.slice(0, 4)}`}</Kicker>
      <Txt variant="displayLarge" testID="recap-title">
        {recapTitle(recap, today)}
      </Txt>
      <Txt variant="small" muted>
        {sub}
      </Txt>
    </Section>
  );
}

function Figure({ value, label, testID }: { value: number | string; label: string; testID: string }) {
  return (
    <View style={styles.figure} testID={testID}>
      <Txt variant="displayLarge" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt variant="caption" numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

type PickGarments = (ids: string[]) => Garment[];

/** Kurzfassung für 1–3 Tage: was getragen wurde, ohne Quoten und Vergleiche. */
function ThinBody({ recap, pick, today, onToday }: { recap: MonthRecap; pick: PickGarments; today: string; onToday: () => void }) {
  const worn = pick(recap.topPieces.map((p) => p.id));
  const fresh = pick(recap.newPieces);
  return (
    <>
      <Section index={1}>
        <Txt variant="headline" testID="recap-thin-summary">
          {recap.outfits === 1 ? '1 Outfit' : `${recap.outfits} Outfits`}, {recap.piecesWorn === 1 ? '1 Teil' : `${recap.piecesWorn} Teile`} im Einsatz.
        </Txt>
      </Section>
      {worn.length ? (
        <Section index={2}>
          <Kicker>Getragen</Kicker>
          <View style={styles.grid}>
            {worn.map((g) => (
              <View key={g.id} style={styles.gridItem} testID={`recap-worn-${g.id}`}>
                <GarmentImage garment={g} style={styles.tileImage} />
                <Txt variant="caption" numberOfLines={1} style={styles.tileName}>
                  {g.name}
                </Txt>
              </View>
            ))}
          </View>
        </Section>
      ) : null}
      {fresh.length ? (
        <Section index={3}>
          <Kicker>Neu im Schrank</Kicker>
          <MiniRow garments={fresh} prefix="recap-new" />
        </Section>
      ) : null}
      <Section index={4}>
        <View style={styles.outlook} testID="recap-outlook">
          <Ionicons name="sparkles-outline" size={20} color={colors.highlight} />
          <Txt variant="body" style={{ flex: 1 }}>
            {thinLine(recap, today)}
          </Txt>
        </View>
        <Button testID="recap-thin-today" label="Zum heutigen Vorschlag" icon="arrow-forward" variant="secondary" onPress={onToday} />
      </Section>
    </>
  );
}

function FullBody({ recap, pick, byId, today }: { recap: MonthRecap; pick: PickGarments; byId: Map<string, Garment>; today: string }) {
  const top = recap.topPieces.map((p) => ({ g: byId.get(p.id)!, wears: p.wears }));
  const [first, ...rest] = top;
  const podium = rest.slice(0, 2);
  const tail = rest.slice(2);
  const forgotten = pick(recap.forgotten);
  const fresh = pick(recap.newPieces);
  const best = recap.bestValue && byId.get(recap.bestValue.id);
  const prevName = monthName(shiftMonth(recap.month, -1));
  const nextName = recap.running ? 'diesen Monat' : `im ${monthName(shiftMonth(recap.month, 1))}`;
  let i = 1;

  return (
    <>
      <Section index={i++}>
        <View style={styles.figures}>
          <Figure testID="recap-outfits" value={recap.outfits} label={recap.outfits === 1 ? 'Outfit' : 'Outfits'} />
          <Figure testID="recap-pieces" value={recap.piecesWorn} label="verschiedene Teile" />
          {/* Dritte Zahl: Serie; ohne Serie die neuen Teile (nicht noch einmal die Tage aus der Unterzeile), sonst nur zwei. */}
          {recap.longestRun >= 2 ? (
            <Figure testID="recap-run" value={recap.longestRun} label="Tage in Folge" />
          ) : recap.newPieces.length ? (
            <Figure testID="recap-new-count" value={recap.newPieces.length} label={recap.newPieces.length === 1 ? 'neues Teil' : 'neue Teile'} />
          ) : null}
        </View>
        {recap.previous ? (
          <View style={styles.trend} testID="recap-previous">
            <Ionicons name="trending-up" size={16} color={colors.highlight} />
            <Txt variant="small" style={{ flex: 1 }}>
              {recap.daysLogged - recap.previous.daysLogged === 1 ? 'Ein Tag' : `${recap.daysLogged - recap.previous.daysLogged} Tage`} mehr eingetragen als im{' '}
              {prevName}.
            </Txt>
          </View>
        ) : null}
      </Section>

      {first ? (
        <Section index={i++}>
          <Kicker>Am liebsten getragen</Kicker>
          <View style={styles.podium}>
            <View style={styles.podiumMain} testID={`recap-top-${first.g.id}`}>
              <GarmentImage garment={first.g} style={styles.tileImage} />
              <Rank n={1} />
              <Txt variant="small" numberOfLines={1} style={styles.tileName}>
                {first.g.name}
              </Txt>
              <Txt variant="caption">{first.wears}× getragen</Txt>
            </View>
            {podium.length ? (
              <View style={styles.podiumSide}>
                {podium.map((p, k) => (
                  <View key={p.g.id} style={styles.podiumSideItem} testID={`recap-top-${p.g.id}`}>
                    <GarmentImage garment={p.g} aspect={1} style={styles.tileImage} />
                    <Rank n={k + 2} />
                    <Txt variant="caption" numberOfLines={1} style={styles.sideName}>
                      {p.g.name}
                    </Txt>
                    <Txt variant="caption">{p.wears}× getragen</Txt>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
          {tail.map((p, k) => (
            <View key={p.g.id} style={styles.row} testID={`recap-top-${p.g.id}`}>
              <Txt variant="headline" style={styles.rowRank}>
                {k + 4}
              </Txt>
              <View style={styles.rowThumb}>
                <GarmentImage garment={p.g} aspect={1} padding="10%" />
              </View>
              <Txt variant="small" numberOfLines={1} style={{ flex: 1 }}>
                {p.g.name}
              </Txt>
              <Txt variant="caption">{p.wears}×</Txt>
            </View>
          ))}
        </Section>
      ) : null}

      {recap.topColor || recap.usage ? (
        <Section index={i++}>
          <View style={styles.pair}>
            {recap.topColor ? (
              <View style={styles.pairItem} testID="recap-color">
                <Kicker>Deine Farbe</Kicker>
                <View style={styles.colorHead}>
                  <ColorDot hex={recap.topColor.hex} size={28} />
                  <Txt variant="headline" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>
                    {recap.topColor.label}
                  </Txt>
                </View>
                <Txt variant="caption">bei {Math.round(recap.topColor.share * 100)} % von allem, was du getragen hast</Txt>
              </View>
            ) : null}
            {recap.usage && recap.usage.worn > 0 ? (
              <View style={styles.pairItem} testID="recap-usage">
                <Kicker>Im Einsatz</Kicker>
                <Txt variant="headline">{Math.max(1, Math.round(recap.usage.share * 100))} %</Txt>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${Math.max(4, Math.round(recap.usage.share * 100))}%` }]} />
                </View>
                <Txt variant="caption">
                  {recap.usage.worn} von {recap.usage.total} Teilen
                </Txt>
              </View>
            ) : null}
          </View>
        </Section>
      ) : null}

      {best && recap.bestValue ? (
        <Section index={i++}>
          <View style={styles.card} testID="recap-best">
            <View style={styles.cardThumb}>
              <GarmentImage garment={best} aspect={1} padding="10%" background={colors.bg} />
            </View>
            <View style={{ flex: 1, gap: spacing.xxs }}>
              <Kicker>Hat sich gelohnt</Kicker>
              <Txt variant="small" numberOfLines={1} style={styles.strong}>
                {best.name}
              </Txt>
              <Txt variant="caption">
                {formatPrice(recap.bestValue.costPerWear)} pro Tragen bisher · {best.wearCount}× getragen
              </Txt>
            </View>
          </View>
        </Section>
      ) : null}

      {forgotten.length ? (
        <Section index={i++}>
          <Kicker>Lieblinge mit Pause</Kicker>
          <Txt variant="small" muted>
            Diese Teile trägst du sonst gern. Vielleicht {nextName === 'diesen Monat' ? 'noch diesen Monat' : nextName}?
          </Txt>
          <View style={styles.grid}>
            {forgotten.map((g) => (
              <Pressable
                key={g.id}
                testID={`recap-forgotten-${g.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Outfit mit ${g.name} vorschlagen`}
                onPress={() => openTab('/(tabs)/today', { anchor: g.id })}
                style={({ pressed }) => [styles.gridItem, pressed && { opacity: 0.8 }]}>
                <GarmentImage garment={g} style={styles.tileImage} />
                <Txt variant="caption" numberOfLines={1} style={styles.tileName}>
                  {g.name}
                </Txt>
                <Txt variant="caption" style={styles.link}>
                  Outfit damit
                </Txt>
              </Pressable>
            ))}
          </View>
        </Section>
      ) : null}

      {fresh.length ? (
        <Section index={i++}>
          <Kicker>{fresh.length === 1 ? 'Neu im Schrank' : `${fresh.length} neue Teile`}</Kicker>
          <MiniRow garments={fresh} prefix="recap-new" />
        </Section>
      ) : null}

      {recap.value && recap.value.high > 0 ? (
        <Section index={i++}>
          <View style={styles.valueRow} testID="recap-value">
            <View style={{ flex: 1 }}>
              <Kicker>Schrankwert</Kicker>
              <Txt variant="caption">Geschätzt, Stand heute · nur für dich</Txt>
            </View>
            <Txt variant="title">{formatRange(recap.value)}</Txt>
          </View>
        </Section>
      ) : null}

      <Section index={i++}>
        <Divider style={styles.divider} />
        <ShareBlock recap={recap} byId={byId} today={today} top={top.map((t) => t.g)} />
      </Section>
    </>
  );
}

function Rank({ n }: { n: number }) {
  return (
    <View style={styles.rank}>
      <Txt variant="small" style={styles.rankText}>
        {n}
      </Txt>
    </View>
  );
}

function MiniRow({ garments, prefix }: { garments: Garment[]; prefix: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.miniRow} style={styles.miniScroll}>
      {garments.map((g) => (
        <View key={g.id} style={styles.mini} testID={`${prefix}-${g.id}`}>
          <GarmentImage garment={g} style={styles.tileImage} />
          <Txt variant="caption" numberOfLines={1} style={styles.tileName}>
            {g.name}
          </Txt>
        </View>
      ))}
    </ScrollView>
  );
}

/** Karte zum Herzeigen und Text zum Teilen – beides ohne Geldbeträge. */
function ShareBlock({ recap, byId, today, top }: { recap: MonthRecap; byId: Map<string, Garment>; today: string; top: Garment[] }) {
  const [done, setDone] = useState(false);
  const web = Platform.OS === 'web';
  // Neue APK: die Karte selbst als Bild teilen; sonst (alte APK, Web) wie bisher als Text.
  const poster = usePosterShare(POSTER_ASPECT);

  const share = async () => {
    const message = recapShareText(recap, byId, today);
    try {
      if (web && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(message);
      } else {
        await Share.share({ message });
      }
      setDone(true);
    } catch {
      // Abgebrochen: nichts zu tun.
    }
  };

  const textLabel = done ? (web ? 'Text kopiert' : 'Geteilt') : web ? 'Rückblick als Text kopieren' : 'Rückblick als Text teilen';

  return (
    <View style={styles.share}>
      <Kicker>Zum Teilen</Kicker>
      {/* Deckender Rahmen: das Bild bekommt weiße statt durchsichtiger Ecken. */}
      <View ref={poster.ref} collapsable={false} style={styles.posterFrame}>
        <RecapPoster recap={recap} garments={top} />
      </View>
      {poster.available ? (
        <>
          {poster.state === 'error' ? (
            <Notice tone="error" icon="alert-circle-outline" text="Das Bild konnte nicht erstellt werden. Teile den Rückblick als Text." style={styles.flush} />
          ) : null}
          <Button
            testID="recap-share-image"
            label={poster.state === 'done' ? 'Geteilt' : 'Als Bild teilen'}
            icon={poster.state === 'done' ? 'checkmark' : 'share-outline'}
            loading={poster.state === 'busy'}
            onPress={() => void poster.share('Rückblick teilen')}
          />
          <View style={styles.center}>
            <TextLink testID="recap-share" label={textLabel} onPress={() => void share()} />
          </View>
        </>
      ) : (
        <>
          <Txt variant="caption" center>
            Als Bild teilen: einfach einen Screenshot dieser Karte machen.
          </Txt>
          <Button
            testID="recap-share"
            label={textLabel}
            icon={done ? 'checkmark' : web ? 'copy-outline' : 'share-outline'}
            variant="outline"
            onPress={() => void share()}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xs, minHeight: 52 },
  topTitle: { flex: 1, textAlign: 'center' },
  topSpacer: { width: 44 },
  // Lesespalte: auf Tablets keine riesigen Kacheln und Karten.
  scroll: { paddingBottom: spacing.xxl * 2, width: '100%', maxWidth: READING_WIDTH, alignSelf: 'center' },
  section: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.md },
  hero: { paddingTop: spacing.md, gap: spacing.sm },
  kicker: { color: colors.highlight },

  figures: { flexDirection: 'row', paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  figure: { flex: 1, minWidth: 0, gap: spacing.xxs },
  trend: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  podium: { flexDirection: 'row', gap: spacing.md },
  podiumMain: { flex: 3, minWidth: 0 },
  podiumSide: { flex: 2, minWidth: 0, gap: spacing.md },
  podiumSideItem: { minWidth: 0 },
  sideName: { marginTop: spacing.xs, color: colors.text },
  rank: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    minWidth: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  rankText: { fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowRank: { width: 24, color: colors.highlight },
  rowThumb: { width: 40, height: 40, borderRadius: radius.xs, overflow: 'hidden' },

  pair: { flexDirection: 'row', gap: spacing.md },
  pairItem: { flex: 1, minWidth: 0, gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  colorHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { height: 4, borderRadius: radius.pill, backgroundColor: colors.bg, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: radius.pill, backgroundColor: colors.highlight },

  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  cardThumb: { width: 64, height: 64, borderRadius: radius.sm, overflow: 'hidden' },
  strong: { fontWeight: '600' },

  // Feste Drittel (Rand über Innenabstand): eine einzelne Kachel in der letzten Reihe bleibt so breit wie die anderen.
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, marginHorizontal: -spacing.md / 2 },
  gridItem: { width: '33.333%', paddingHorizontal: spacing.md / 2 },
  tileImage: { borderRadius: radius.sm },
  tileName: { marginTop: spacing.xs, color: colors.text },
  link: { color: colors.highlight, fontWeight: '600' },

  miniScroll: { marginHorizontal: -spacing.lg },
  miniRow: { paddingHorizontal: spacing.lg, gap: spacing.md },
  mini: { width: 96 },

  valueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  outlook: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.highlightBg },
  divider: { marginBottom: spacing.lg },
  share: { gap: spacing.md },
  posterFrame: { backgroundColor: colors.bg },
  center: { alignItems: 'center' },
  flush: { marginHorizontal: 0 },
});

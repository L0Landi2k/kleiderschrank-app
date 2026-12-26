import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { openTab } from '@/components/nav';
import { ToneCard, ToneHead } from '@/components/tone';
import { Button, IconButton, Screen, TextLink, Txt } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { estimateResale, formatRange } from '@/domain/resale';
import { idleText, staleGarments } from '@/domain/rotation';
import { locale, t, tp } from '@/i18n';
import { useFeature } from '@/store/account';
import { useReminders } from '@/store/reminders';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, MAX_CONTENT_WIDTH, opacity, radius, spacing, tones } from '@/theme';

import { StaleDaysRow } from './StaleDaysRow';

/**
 * „Schrank pflegen“: lange nicht getragene Teile einzeln durchgehen. Je Teil eine Entscheidung
 * (behalten oder aussortieren), „Später“ überspringt. Die Reihe steht beim Öffnen fest.
 */
export function CareScreen() {
  const router = useRouter();
  const hydrated = useWardrobe((s) => s.hydrated);
  const garments = useWardrobe((s) => s.garments);
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const staleDays = useReminders((s) => s.staleDays);
  const valueIncluded = useFeature('value');
  const stale = staleGarments(garments, { today: isoDate(), staleDays, lastSuggested });

  const [queue, setQueue] = useState<{ days: number; ids: string[] } | null>(null);
  const [index, setIndex] = useState(0);
  const [archived, setArchived] = useState<string[]>([]);
  const [last, setLast] = useState<{ id: string; action: 'keep' | 'archive' } | null>(null);
  // Neue Reihe beim ersten Laden und wenn die Frist geändert wird.
  if (hydrated && queue?.days !== staleDays) {
    setQueue({ days: staleDays, ids: stale.map((s) => s.garment.id) });
    setIndex(0);
    setLast(null);
  }

  const ids = queue?.ids ?? [];
  const garment = garments.find((g) => g.id === ids[index]);
  const item = garment ? stale.find((s) => s.garment.id === garment.id) : undefined;
  const store = useWardrobe.getState;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/?view=check' as never));
  const advance = () => setIndex((i) => i + 1);

  const decide = (action: 'keep' | 'archive') => {
    if (!garment) return;
    if (action === 'keep') store().keepGarment(garment.id);
    else {
      store().archiveGarment(garment.id);
      setArchived((a) => [...a, garment.id]);
    }
    setLast({ id: garment.id, action });
    advance();
  };
  const undo = () => {
    if (!last) return;
    if (last.action === 'archive') {
      store().restoreGarment(last.id);
      setArchived((a) => a.filter((id) => id !== last.id));
    } else store().updateGarment(last.id, { keepUntil: undefined });
    setLast(null);
    setIndex((i) => Math.max(0, i - 1));
  };

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="shelf-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} />
        <Txt variant="title" style={styles.title} numberOfLines={1}>
          {t('Schrank pflegen')}
        </Txt>
        <View style={styles.side}>
          {garment ? (
            <Button
              testID="care-later"
              small
              variant="ghost"
              label={t('Überspringen')}
              onPress={() => {
                setLast(null);
                advance();
              }}
            />
          ) : null}
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="care-scroll">
        {ids.length > 1 && index < ids.length ? <Progress index={index} total={ids.length} /> : null}
        {garment ? (
          <>
            <ToneCard tone="closet" style={styles.stage} testID={`care-item-${garment.id}`}>
              <View style={styles.pill}>
                <Txt variant="small" style={styles.pillText}>
                  {item?.neverWorn ? t('Noch nie getragen, {idle} im Schrank', { idle: idleText(item.idle) }) : item ? capitalize(t('{idle} nicht getragen', { idle: idleText(item.idle) })) : t('Lange nicht getragen')}
                </Txt>
              </View>
              <Pressable testID="care-open" accessibilityRole="button" accessibilityLabel={t('{name} öffnen', { name: garment.name })} onPress={() => router.push(`/garment/${garment.id}`)} style={({ pressed }) => [styles.imageBox, pressed && { opacity: opacity.pressed }]}>
                <GarmentImage garment={garment} aspect={null} background="transparent" padding={0} style={styles.image} />
              </Pressable>
              <View style={styles.names}>
                <Txt variant="headline" center numberOfLines={2}>
                  {garment.name}
                </Txt>
                <Txt variant="small" center style={{ color: tones.closet.ink }}>
                  {[
                    garment.wearCount ? tp(garment.wearCount, 'einmal getragen', '{count}-mal getragen') : '',
                    valueIncluded ? t('Wert {range}', { range: formatRange(estimateResale(garment)) }) : '',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </Txt>
              </View>
              <Pressable
                testID="care-outfit"
                accessibilityRole="button"
                accessibilityLabel={t('Outfits damit zeigen')}
                onPress={() => openTab('/(tabs)/today', { anchor: garment.id })}
                style={({ pressed }) => [styles.outfits, pressed && { opacity: opacity.pressed }]}>
                <Ionicons name="sparkles" size={iconSize.sm} color={tones.closet.mid} />
                <Txt variant="button">{t('Outfits damit zeigen')}</Txt>
              </Pressable>
            </ToneCard>
            <View style={styles.actions}>
              <Button testID="care-archive" variant="secondary" icon="archive-outline" label={t('Aussortieren')} onPress={() => decide('archive')} style={styles.action} />
              <Button testID="care-keep" icon="heart" label={t('Behalten')} onPress={() => decide('keep')} style={styles.action} />
            </View>
            <Txt variant="small" muted center>
              {t('Aussortiertes bleibt gespeichert, du kannst es jederzeit zurückholen.')}
            </Txt>
          </>
        ) : hydrated ? (
          <>
            <ToneCard tone="closet" testID="care-done">
              <ToneHead
                tone="closet"
                colored
                icon="checkmark"
                title={ids.length ? t('Fertig für heute') : t('Alles in Bewegung')}
                text={
                  archived.length
                    ? tp(archived.length, 'Ein Teil aussortiert. Du findest es unter „Aussortiert“.', '{count} Teile aussortiert. Du findest sie unter „Aussortiert“.')
                    : ids.length
                      ? t('Die behaltenen Teile schlägt Tuckly dir jetzt öfter vor.')
                      : t('Kein Teil hängt länger als {staleDays} Tage ungetragen im Schrank. Sobald eines liegen bleibt, erscheint es hier.', { staleDays })
                }
              />
              <Button testID="care-finish" label={t('Zurück zum Schrank')} onPress={back} />
            </ToneCard>
            {archived.length ? (
              <Button testID="care-open-archived" variant="secondary" label={t('Aussortiertes ansehen')} icon="archive-outline" onPress={() => router.push('/shelf?tab=archived' as never)} />
            ) : null}
          </>
        ) : null}
        {last ? (
          <View style={styles.undo}>
            <TextLink
              testID="care-undo"
              label={last.action === 'archive' ? t('Aussortieren rückgängig') : t('Behalten rückgängig')}
              color={colors.textMuted}
              onPress={undo}
            />
          </View>
        ) : null}
        {/* Die Einstellung stört beim Durchgehen; sie steht am Ende. */}
        {garment ? null : <StaleDaysRow divider />}
      </ScrollView>
    </Screen>
  );
}

const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);

/** Balken je Teil; ab vielen Teilen ein durchgehender Balken. */
function Progress({ index, total }: { index: number; total: number }) {
  const many = total > 8;
  return (
    <View style={styles.progress} accessible accessibilityLabel={t('{step} von {total}', { step: index + 1, total })}>
      {many ? (
        <>
          <View style={[styles.bar, styles.barOn, { flex: index + 1 }]} />
          <View style={[styles.bar, { flex: total - index - 1 }]} />
        </>
      ) : (
        Array.from({ length: total }, (_, i) => <View key={i} style={[styles.bar, i <= index && styles.barOn]} />)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  title: { flex: 1, textAlign: 'center' },
  side: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  progress: { flexDirection: 'row', gap: spacing.xs },
  bar: { flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: colors.border },
  barOn: { backgroundColor: tones.closet.mid },
  stage: { alignItems: 'center' },
  pill: { alignSelf: 'flex-start', borderRadius: radius.pill, backgroundColor: colors.bg, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  pillText: { fontWeight: '600', color: tones.closet.ink },
  imageBox: { width: '100%', height: 240 },
  image: { flex: 1 },
  names: { gap: spacing.xs },
  outfits: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.bg },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1, paddingHorizontal: spacing.sm },
  undo: { alignItems: 'center' },
});

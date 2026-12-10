import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { Button, Chip, IconButton, Txt } from '@/components/ui';
import { planDayLabel, planDays, type ChatOutfit } from '@/domain/styleChat';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/**
 * Ein Look aus der Antwort der Stylistin: Collage, Titel, ein Satz warum, dazu
 * „Anziehen“ (Studio), „Planen“ (Tag wählen) und Merken (Lesezeichen).
 */
export function ChatOutfitCard({
  outfit,
  garments,
  today,
  plannedOn,
  saved,
  onPressGarment,
  onWear,
  onPlan,
  onToggleSave,
  testID,
}: {
  outfit: ChatOutfit;
  /** Noch vorhandene Teile des Looks (in Reihenfolge der Antwort). */
  garments: Garment[];
  today: string;
  /** Tag, für den genau dieser Look schon geplant ist. */
  plannedOn?: string;
  saved: boolean;
  onPressGarment: (g: Garment) => void;
  onWear: () => void;
  onPlan: (date: string) => void;
  onToggleSave: () => void;
  testID: string;
}) {
  const [planning, setPlanning] = useState(false);

  // Teile gelöscht oder aussortiert: Ein Look aus weniger als zwei Teilen ist keiner mehr.
  if (garments.length < 2) {
    return (
      <View testID={`${testID}-gone`} style={[styles.card, styles.gone]}>
        <Ionicons name="remove-circle-outline" size={18} color={colors.textMuted} />
        <Txt variant="small" muted style={{ flex: 1 }}>
          {t('{title}: Teil nicht mehr im Schrank', { title: outfit.title })}
        </Txt>
      </View>
    );
  }

  return (
    <View testID={testID} style={styles.card}>
      <View style={styles.collageWrap}>
        <OutfitCollage garments={garments} aspect={4 / 3} onPressGarment={onPressGarment} testID={`${testID}-collage`} />
        <IconButton
          testID={`${testID}-save`}
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          label={saved ? t('Gemerkt, nicht mehr merken') : t('Look merken')}
          floating
          size={20}
          onPress={onToggleSave}
          style={styles.save}
        />
      </View>
      <View style={styles.body}>
        <Txt variant="headline">{outfit.title}</Txt>
        {outfit.why ? (
          <Txt variant="small" muted>
            {outfit.why}
          </Txt>
        ) : null}
        {saved ? (
          <View style={styles.note} testID={`${testID}-saved-note`}>
            <Ionicons name="bookmark" size={13} color={colors.highlight} />
            <Txt variant="caption" style={{ color: colors.highlight }}>
              {t('In deinen Outfits gemerkt')}
            </Txt>
          </View>
        ) : null}
        {plannedOn ? (
          <View style={styles.note} testID={`${testID}-planned-note`}>
            <Ionicons name="calendar" size={13} color={colors.highlight} />
            <Txt variant="caption" style={{ color: colors.highlight }}>
              {planDayLabel(plannedOn, today) === t('Morgen')
                ? t('Geplant für morgen')
                : t('Geplant für {day}', { day: planDayLabel(plannedOn, today) })}
            </Txt>
          </View>
        ) : null}
        <View style={styles.actions}>
          <Button testID={`${testID}-wear`} label={t('Anziehen')} icon="body-outline" small onPress={onWear} style={styles.action} />
          <Button
            testID={`${testID}-plan`}
            label={planning ? t('Tag wählen') : t('Planen')}
            icon="calendar-outline"
            variant="outline"
            small
            onPress={() => setPlanning((p) => !p)}
            style={styles.action}
          />
        </View>
        {planning ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days} testID={`${testID}-days`}>
            {planDays(today).map((d) => (
              <Chip
                key={d}
                testID={`${testID}-day-${d}`}
                label={planDayLabel(d, today)}
                selected={plannedOn === d}
                onPress={() => {
                  onPlan(d);
                  setPlanning(false);
                }}
              />
            ))}
          </ScrollView>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Breite begrenzt die Lesespalte des Chats (READING_WIDTH), damit Karte, Kopf und Eingabe bündig stehen.
  card: {
    width: '100%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
    backgroundColor: colors.bg,
  },
  gone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderColor: colors.surface,
  },
  collageWrap: { backgroundColor: colors.tile },
  save: { position: 'absolute', top: spacing.sm, right: spacing.sm },
  body: { padding: spacing.md, gap: spacing.sm },
  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  action: { flex: 1, paddingHorizontal: spacing.md },
  days: { gap: spacing.sm, paddingTop: spacing.xs },
});

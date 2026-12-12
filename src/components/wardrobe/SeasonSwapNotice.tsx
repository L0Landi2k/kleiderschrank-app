import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { TextLink, Txt, type IconName } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { seasonSwapOffer, seasonWelcome } from '@/domain/seasonSwap';
import type { Season } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

const ICON: Record<Season, IconName> = { spring: 'flower-outline', summer: 'sunny-outline', autumn: 'leaf-outline', winter: 'snow-outline' };

/**
 * Saisonwechsel: einmal je Jahreszeit eine schmale, wegklickbare Zeile im Schrank – kein Dialog,
 * nichts auf „Heute“. Erst Zurückholen (wenn Eingelagertes wieder passt), dann Einlagern.
 */
export function SeasonSwapNotice() {
  const garments = useWardrobe((s) => s.garments);
  const answered = useWardrobe((s) => s.profile.seasonPromptDone);
  const offer = seasonSwapOffer(garments, new Date(), answered);
  if (!offer) return null;

  const done = () => useWardrobe.getState().setProfile({ seasonPromptDone: offer.key });
  const returning = offer.returnIds.length > 0;
  const count = returning ? offer.returnIds.length : offer.storeIds.length;
  const text = returning
    ? tp(count, 'Ein eingelagertes Teil passt wieder. Zurück in den Schrank holen?', '{count} eingelagerte Teile passen wieder. Zurück in den Schrank holen?')
    : tp(
        count,
        'Ein Teil passt gerade nicht zur Jahreszeit. Einlagern? Es bleibt gespeichert, nur nicht mehr in Schrank und Vorschlägen.',
        '{count} Teile passen gerade nicht zur Jahreszeit. Einlagern? Sie bleiben gespeichert, nur nicht mehr in Schrank und Vorschlägen.',
      );

  const act = () => {
    const store = useWardrobe.getState();
    if (returning) {
      store.setStored(offer.returnIds, undefined);
      // Gibt es nichts einzulagern, ist die Nachfrage erledigt; sonst folgt das Einlagern.
      if (!offer.storeIds.length) done();
    } else {
      store.setStored(offer.storeIds, isoDate());
      done();
    }
  };

  return (
    <View style={styles.box} testID="season-swap">
      <Ionicons name={ICON[offer.season]} size={18} color={colors.highlight} />
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Txt variant="small">
          {seasonWelcome(offer.season)} {text}
        </Txt>
        <View style={{ flexDirection: 'row' }}>
          <TextLink
            testID={returning ? 'season-swap-return' : 'season-swap-store'}
            label={returning ? t('Zurückholen') : t('Einlagern')}
            color={colors.highlight}
            onPress={act}
          />
        </View>
      </View>
      <Pressable
        testID="season-swap-dismiss"
        accessibilityRole="button"
        accessibilityLabel={t('Nicht jetzt')}
        hitSlop={14}
        onPress={done}
        style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}>
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.highlightBg,
  },
  close: { padding: spacing.xs },
});

import { View, StyleSheet } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { STORE_TRIAL_DAYS } from '@/domain/plans';
import { t, tp } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

import { useOpenPlans } from './FeatureGate';

/**
 * Unter dem einen Vorschlag der kostenlosen Stufe: was es mit Plus mehr gibt. Die einzige Abo-Fläche auf „Heute“,
 * bewusst unter dem Outfit, damit der Vorschlag selbst oben bleibt.
 */
export function MoreWithPlus({ more }: { more: number }) {
  const openPlans = useOpenPlans();
  return (
    <View style={styles.box} testID="more-with-plus">
      <Txt variant="headline">
        {more > 0 ? tp(more, 'Noch {count} Outfit wartet auf dich', 'Noch {count} Outfits warten auf dich') : t('Mehr Outfits für jeden Tag')}
      </Txt>
      <Txt variant="small" muted>
        {t('Mit Plus siehst du alle Vorschläge, passend zum Wetter von heute, und ziehst sie im Studio an deinem Modell an.')}
      </Txt>
      <Button
        testID="more-with-plus-open"
        icon="sparkles-outline"
        label={t('{days} Tage gratis testen', { days: STORE_TRIAL_DAYS })}
        onPress={() => openPlans('moreSuggestions')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.canvas },
});

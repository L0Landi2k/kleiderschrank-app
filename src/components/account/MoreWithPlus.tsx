import { View, StyleSheet } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { STORE_TRIAL_DAYS } from '@/domain/plans';
import { t, tp } from '@/i18n';
import { useTrackSeen } from '@/services/metrics';
import { colors, radius, spacing } from '@/theme';

import { useOpenPlans } from './FeatureGate';

/**
 * Unter dem einen Vorschlag der kostenlosen Stufe: was es mit Plus mehr gibt. Die einzige Abo-Fläche auf „Heute“,
 * bewusst unter dem Outfit, damit der Vorschlag selbst oben bleibt.
 */
export function MoreWithPlus({ more, tasting, onTaster }: { more: number; tasting?: boolean; onTaster?: () => void }) {
  const openPlans = useOpenPlans();
  useTrackSeen('offer_seen', tasting ? 'today_tasting' : 'today_more');
  if (tasting) {
    // Kostprobe läuft (heute alle Vorschläge): sagen, was es ist und wie es weitergeht.
    return (
      <View style={styles.box} testID="more-with-plus-tasting">
        <Txt variant="headline">{t('Heute gratis: drei Vorschläge')}</Txt>
        <Txt variant="small" muted>
          {t('Mit Plus jeden Tag, passend zum Wetter.')}
        </Txt>
        <Button testID="more-with-plus-open" icon="sparkles-outline" variant="secondary" label={t('{days} Tage gratis testen', { days: STORE_TRIAL_DAYS })} onPress={() => openPlans('moreSuggestions')} />
      </View>
    );
  }
  return (
    <View style={styles.box} testID="more-with-plus">
      <Txt variant="headline">
        {more > 0 ? tp(more, 'Noch {count} Outfit wartet auf dich', 'Noch {count} Outfits warten auf dich') : t('Mehr Outfits für jeden Tag')}
      </Txt>
      <Txt variant="small" muted>
        {t('Mit Plus siehst du alle Vorschläge, passend zum Wetter von heute, und ziehst sie im Studio an deinem Modell an.')}
      </Txt>
      {onTaster ? <Button testID="more-with-plus-taster" icon="gift-outline" label={t('Heute drei Vorschläge ansehen')} onPress={onTaster} /> : null}
      <Button
        testID="more-with-plus-open"
        icon="sparkles-outline"
        variant={onTaster ? 'secondary' : undefined}
        label={t('{days} Tage gratis testen', { days: STORE_TRIAL_DAYS })}
        onPress={() => openPlans('moreSuggestions')}
      />
      {onTaster ? (
        <Txt variant="caption" center>
          {t('Einmal gratis, ganz ohne Abo')}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.canvas },
});

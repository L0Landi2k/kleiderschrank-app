import { ScrollView, StyleSheet } from 'react-native';

import { TripTopBar } from '@/components/trip/TripTopBar';
import { EmptyState, Screen } from '@/components/ui';
import { GAPS_MIN_GARMENTS, wardrobeGaps } from '@/domain/wardrobeGaps';
import { t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { spacing } from '@/theme';

import { GapsSection } from './GapsSection';

/** „Was dir fehlt“ als eigene Seite: alle Ideen aus Schrank → Check. */
export function GapsScreen() {
  const garments = useWardrobe((s) => s.garments);
  const type = useWardrobe((s) => s.profile.wardrobeType);
  const any = wardrobeGaps(garments, type).length > 0;
  return (
    <Screen>
      <TripTopBar title={t('Ideen für deinen Schrank')} fallback="/?view=check" />
      <ScrollView contentContainerStyle={styles.content} testID="gaps-scroll">
        {any ? (
          <GapsSection />
        ) : (
          <EmptyState
            icon="checkmark-circle-outline"
            title={t('Dir fehlt gerade nichts')}
            text={t('Ab {count} Teilen siehst du hier, welche Basics die meisten neuen Outfits ergeben.', { count: GAPS_MIN_GARMENTS })}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({ content: { paddingBottom: spacing.xxl } });

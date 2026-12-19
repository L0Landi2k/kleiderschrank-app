import { router } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { Chip } from '@/components/ui';
import { t } from '@/i18n';
import { useChildren } from '@/services/family';
import { useHousehold } from '@/services/household';
import { spacing } from '@/theme';

/**
 * Wechsel zwischen den Schränken im Haushalt (ich, Partner, Kinder). Erscheint nur, wenn es außer dem eigenen
 * Schrank etwas zu sehen gibt: Wer allein ist, sieht hier nichts.
 */
export function PersonSwitcher() {
  const household = useHousehold();
  const children = useChildren();
  const partner = household?.partner && household.canAct && household.partner.shareWardrobe && household.partner.wardrobe ? household.partner : null;
  if (!partner && !children.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.wrap} testID="person-switcher">
      <Chip testID="person-me" label={t('Ich')} selected accessibilityLabel={t('Mein Schrank')} />
      {partner ? <Chip testID="person-partner" label={partner.name} icon="person-outline" onPress={() => router.push('/household/wardrobe' as never)} accessibilityLabel={t('{name}s Schrank', { name: partner.name })} /> : null}
      {children.map((c, i) => (
        <Chip key={c.id} testID={`person-child-${i}`} label={c.name} onPress={() => router.push({ pathname: '/household/child/[id]', params: { id: c.id } } as never)} accessibilityLabel={t('Schrank von {name}', { name: c.name })} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 0, marginBottom: spacing.sm },
  row: { gap: spacing.sm, alignItems: 'center' },
});

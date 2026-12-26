import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { EmptyState, Screen } from '@/components/ui';
import { t } from '@/i18n';
import { useFreshFriends } from '@/services/friends';
import { useFriendsStore } from '@/store/friends';
import { colors } from '@/theme';

import { AskAnswerView } from './AskAnswerView';
import { AskResultView } from './AskResultView';
import { FriendsBar } from './shared';

/** Eine Frage: eigene mit Ergebnis, fremde zum Antworten. */
export function AskScreen() {
  const { id, sent } = useLocalSearchParams<{ id: string; sent?: string }>();
  const { asks } = useFreshFriends();
  const loading = useFriendsStore((s) => s.loading);
  const ask = asks.find((a) => a.id === id);
  if (ask) return ask.mine ? <AskResultView ask={ask} sent={sent} /> : <AskAnswerView key={ask.id} ask={ask} />;
  return (
    <Screen background={colors.canvas}>
      <FriendsBar title={t('Outfit')} testID="ask" />
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      ) : (
        <EmptyState icon="time-outline" title={t('Diese Frage ist vorbei')} text={t('Sie wurde zurückgezogen oder die 7 Tage sind um.')} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });

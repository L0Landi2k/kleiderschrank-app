import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Notice, Screen, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { FRIENDS } from '@/domain/friends';
import { formatInviteCode, normalizeInviteCode } from '@/domain/household';
import { t } from '@/i18n';
import { acceptInvite, errorText, peekInvite, useFreshFriends } from '@/services/friends';
import { useFriendsStore } from '@/store/friends';
import { colors, MAX_CONTENT_WIDTH, radius, spacing, stroke } from '@/theme';

import { useNameGate } from './NameSheet';
import { FriendsBar, Group, pageContent, Person, Row, ToneIcon } from './shared';

/** Einladung annehmen: aus dem Link (`?code=`) oder per Code. Vor dem Verbinden steht da, was geteilt wird. */
export function JoinScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const o = useFreshFriends();
  const loading = useFriendsStore((s) => s.loading);
  const { gate, sheet } = useNameGate();
  const [code, setCode] = useState(normalizeInviteCode(params.code ?? ''));
  const [owner, setOwner] = useState<{ userId: string; name: string; already: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const full = code.length === FRIENDS.inviteCodeLength;

  const look = async (value: string) => {
    setBusy(true);
    setError(undefined);
    try {
      setOwner(await peekInvite(value));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const fromLink = normalizeInviteCode(params.code ?? '');
  useEffect(() => {
    if (o.enabled && fromLink.length === FRIENDS.inviteCodeLength) void look(fromLink);
  }, [o.enabled, fromLink]);

  const leave = () => router.replace('/friends?tab=people' as never);
  const connect = () =>
    gate(() => {
      void (async () => {
        setBusy(true);
        setError(undefined);
        try {
          await acceptInvite(code);
          leave();
        } catch (e) {
          setError(errorText(e));
          setBusy(false);
        }
      })();
    });

  if (!o.enabled) {
    return (
      <Screen background={colors.canvas}>
        <FriendsBar title={t('Verbinden')} testID="friends-join" fallback="/" />
        {loading ? <ActivityIndicator color={colors.text} style={styles.wait} /> : <EmptyState icon="people-outline" title={t('Noch nicht verfügbar')} text={t('Outfits an Freunde schicken kommt bald.')} />}
      </Screen>
    );
  }

  if (!owner) {
    return (
      <Screen background={colors.canvas}>
        <FriendsBar title={t('Verbinden')} testID="friends-join" />
        <KeyboardScroll contentContainerStyle={pageContent}>
          {busy && fromLink ? (
            <ActivityIndicator color={colors.text} style={styles.wait} />
          ) : (
            <Card style={styles.card}>
              <Txt variant="headline">{t('Einladungscode eingeben')}</Txt>
              <Txt muted>{t('Er steht auf der Seite hinter dem Einladungslink.')}</Txt>
              <TextField testID="friends-join-code" accessibilityLabel={t('Einladungscode')} placeholder="XXXX-XXXX" value={formatInviteCode(code)} onChangeText={(v) => setCode(normalizeInviteCode(v))} autoCapitalize="characters" autoCorrect={false} maxLength={FRIENDS.inviteCodeLength + 1} />
              {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
              <Button testID="friends-join-look" label={t('Weiter')} disabled={!full} loading={busy} onPress={() => void look(code)} />
            </Card>
          )}
        </KeyboardScroll>
      </Screen>
    );
  }

  return (
    <Screen background={colors.canvas} edges={['top', 'left', 'right', 'bottom']}>
      <FriendsBar title={t('Verbinden')} testID="friends-join" />
      <KeyboardScroll
        contentContainerStyle={[pageContent, styles.middle]}
        footer={
          <View style={styles.footer}>
            {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
            {owner.already ? (
              <Button testID="friends-join-ok" label={t('Fertig')} onPress={leave} />
            ) : (
              <>
                <Button testID="friends-join-accept" label={t('Verbinden')} loading={busy} onPress={connect} />
                <Button testID="friends-join-later" variant="ghost" label={t('Nicht jetzt')} onPress={() => router.replace('/' as never)} />
              </>
            )}
          </View>
        }>
        <View style={styles.pair}>
          <Person id="me" name={o.profile?.name ?? t('Du')} size={96} />
          <Person id={owner.userId} name={owner.name} size={96} style={styles.second} />
        </View>
        <Txt variant="display" center style={styles.title}>
          {owner.already ? t('Du und {name} seid schon verbunden', { name: owner.name }) : t('{name} möchte sich mit dir verbinden', { name: owner.name })}
        </Txt>
        {owner.already ? null : (
          <>
            <Txt muted center>
              {t('Dann könnt ihr euch Outfits schicken.')}
            </Txt>
            <Group>
              <Row first lead={<ToneIcon icon="paper-plane-outline" tone="closet" />} title={t('Ihr seht, was ihr euch schickt')} text={t('Outfit, Frage und Antworten')} />
              <Row lead={<ToneIcon icon="eye-off-outline" />} title={t('Ihr seht nicht den Schrank')} text={t('Auch kein Tagebuch und keine Preise')} />
              <Row lead={<ToneIcon icon="hand-left-outline" tone="style" />} title={t('Jederzeit wieder trennen')} text={t('Entfernen oder blockieren mit zwei Tipps')} />
            </Group>
          </>
        )}
      </KeyboardScroll>
      {sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wait: { marginTop: spacing.xxl },
  card: { padding: spacing.xl, gap: spacing.md, borderRadius: radius.xl },
  middle: { justifyContent: 'center' },
  pair: { flexDirection: 'row', justifyContent: 'center' },
  second: { marginLeft: -spacing.lg, borderWidth: stroke.thick, borderColor: colors.canvas },
  title: { fontSize: 28, lineHeight: 34 },
  footer: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.xs, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  flush: { marginHorizontal: 0 },
});

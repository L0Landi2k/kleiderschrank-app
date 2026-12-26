import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';

import { shareText } from '@/components/share/shareText';
import { Button, Card, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { inviteShareText } from '@/domain/friends';
import { formatInviteCode } from '@/domain/household';
import { t } from '@/i18n';
import { createInvite, errorText, useFriends } from '@/services/friends';
import { colors, radius, spacing, tracking } from '@/theme';

import { useHasProfile, useNameGate } from './NameSheet';
import { QrCode } from './QrCode';
import { FriendsBar, pageContent, Person, SafeNote } from './shared';

/** Einladen: nebeneinander per QR-Code, sonst per Link. Kein Zugriff aufs Adressbuch. */
export function InviteScreen() {
  const { width } = useWindowDimensions();
  const { profile, enabled } = useFriends();
  const ready = useHasProfile();
  const { gate, sheet } = useNameGate();
  const [invite, setInvite] = useState<{ code: string; url: string } | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [shared, setShared] = useState<'shared' | 'copied' | null>(null);

  const load = (fresh = false) => {
    setError(undefined);
    setShared(null);
    createInvite(fresh).then(setInvite, (e) => setError(errorText(e)));
  };
  useEffect(() => {
    if (enabled && ready) load();
  }, [enabled, ready]);

  return (
    <Screen background={colors.canvas} edges={['top', 'left', 'right', 'bottom']}>
      <FriendsBar title={t('Einladen')} testID="friends-invite" fallback="/friends?tab=people" />
      <KeyboardScroll contentContainerStyle={pageContent}>
        <Card style={styles.card}>
          {ready && profile ? (
            <>
              <Person id="me" name={profile.name} size={56} />
              <Txt variant="headline" center>
                {t('Mit {name} verbinden', { name: profile.name })}
              </Txt>
              <View style={styles.qr}>{invite ? <QrCode text={invite.url} size={Math.min(width * 0.6, 240)} /> : error ? null : <ActivityIndicator color={colors.text} />}</View>
              <Txt muted center>
                {t('Mit der Handykamera scannen')}
              </Txt>
              {invite ? (
                <Txt variant="small" style={styles.code} selectable testID="friends-invite-code">
                  {formatInviteCode(invite.code)}
                </Txt>
              ) : null}
            </>
          ) : (
            <>
              <Txt variant="headline" center>
                {t('Erst dein Name, dann die Einladung')}
              </Txt>
              <Txt muted center>
                {t('So weiß deine Freundin oder dein Freund, von wem sie kommt.')}
              </Txt>
              <Button testID="friends-invite-name" label={t('Namen eingeben')} onPress={() => gate(() => undefined)} style={styles.wide} />
            </>
          )}
        </Card>
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} action={<TextLink label={t('Erneut versuchen')} onPress={() => load()} />} /> : null}
        {ready ? (
          <Button
            testID="friends-invite-share"
            icon={shared ? 'checkmark' : 'share-outline'}
            label={shared === 'copied' ? t('Link kopiert') : t('Einladungslink schicken')}
            disabled={!invite}
            onPress={() => invite && void shareText(inviteShareText(invite.url)).then(setShared)}
          />
        ) : null}
        <SafeNote>{t('Der Link gilt 7 Tage und für eine Person. Verbunden seid ihr erst, wenn sie zustimmt.')}</SafeNote>
        {shared && invite ? (
          <View style={styles.center}>
            <TextLink testID="friends-invite-new" label={t('Noch jemanden einladen')} onPress={() => load(true)} />
          </View>
        ) : null}
      </KeyboardScroll>
      {sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.xl, gap: spacing.md, alignItems: 'center', borderRadius: radius.xl },
  qr: { minHeight: 200, justifyContent: 'center' },
  code: { letterSpacing: tracking.code, fontWeight: '600' },
  wide: { alignSelf: 'stretch' },
  center: { alignItems: 'center' },
  flush: { marginHorizontal: 0 },
});

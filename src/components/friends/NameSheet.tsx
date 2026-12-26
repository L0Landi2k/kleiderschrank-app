import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Notice, TextLink, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { cleanFriendName, FRIENDS, SHARE_RULES_VERSION } from '@/domain/friends';
import { hasOffensiveWords } from '@/domain/wordFilter';
import { t } from '@/i18n';
import { errorText, saveProfile, useFriends } from '@/services/friends';
import { useHousehold } from '@/services/household';
import { spacing } from '@/theme';

import { BottomSheet, Check, Person } from './shared';

/** Name gewählt und Regeln bestätigt? */
export const useHasProfile = (): boolean => {
  const { profile } = useFriends();
  return !!profile && profile.rules >= SHARE_RULES_VERSION;
};

/**
 * Einmal vor dem ersten Senden oder Verbinden: Name und Regeln. `useNameGate` liefert eine Funktion, die erst
 * das Blatt zeigt (falls nötig) und danach weitermacht, und das Blatt selbst zum Einhängen.
 */
export function useNameGate(): { gate: (next: () => void) => void; sheet: React.ReactNode; edit: () => void } {
  const ready = useHasProfile();
  const [open, setOpen] = useState<{ next?: () => void } | null>(null);
  return {
    gate: (next) => (ready ? next() : setOpen({ next })),
    edit: () => setOpen({}),
    sheet: (
      <NameSheet
        visible={!!open}
        onClose={() => setOpen(null)}
        onDone={() => {
          const next = open?.next;
          setOpen(null);
          next?.();
        }}
      />
    ),
  };
}

function NameSheet({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="friends-name">
      {visible ? <Form onDone={onDone} /> : null}
    </BottomSheet>
  );
}

function Form({ onDone }: { onDone: () => void }) {
  const { profile } = useFriends();
  const household = useHousehold();
  const accepted = !!profile && profile.rules >= SHARE_RULES_VERSION;
  const [name, setName] = useState(profile?.name ?? household?.me.name ?? '');
  const [rules, setRules] = useState(accepted);
  const [showRules, setShowRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const clean = cleanFriendName(name);
  const rude = !!clean && hasOffensiveWords(clean);

  const save = async () => {
    if (!clean) return;
    setBusy(true);
    setError(undefined);
    try {
      await saveProfile(clean);
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <>
      <Txt variant="headline">{t('Wie sollen deine Freunde dich sehen?')}</Txt>
      <Txt muted>{t('Nur Menschen, denen du etwas schickst oder antwortest, sehen deinen Namen.')}</Txt>
      <View style={styles.nameRow}>
        <Person id="me" name={clean ?? '?'} size={64} faded={!clean} />
        <View style={{ flex: 1 }}>
          <Txt variant="label">{t('Dein Name')}</Txt>
          <TextField
            testID="friends-name-input"
            accessibilityLabel={t('Dein Name')}
            placeholder={t('Vorname oder Spitzname')}
            value={name}
            onChangeText={setName}
            maxLength={FRIENDS.nameMax}
            autoCapitalize="words"
            autoCorrect={false}
            autoFocus={!name}
          />
        </View>
      </View>
      {accepted ? null : (
        <Pressable testID="friends-rules" accessibilityRole="checkbox" accessibilityState={{ checked: rules }} onPress={() => setRules((r) => !r)} style={styles.rules}>
          <Check on={rules} />
          <Txt style={{ flex: 1 }}>{t('Ich schicke nur Eigenes und bleibe freundlich.')}</Txt>
        </Pressable>
      )}
      <TextLink testID="friends-rules-link" label={t('Regeln fürs Teilen')} onPress={() => setShowRules((s) => !s)} />
      {showRules ? (
        <View style={styles.list}>
          <Txt variant="small">{t('Schicke nur Outfits aus deinem eigenen Schrank und keine Bilder anderer Menschen.')}</Txt>
          <Txt variant="small">{t('Keine Beleidigungen, kein Hass, nichts Sexuelles. Bewertet wird das Outfit, nie die Person.')}</Txt>
          <Txt variant="small">{t('Gemeldetes prüfen wir innerhalb von 24 Stunden. Wer sich nicht daran hält, kann nichts mehr teilen.')}</Txt>
        </View>
      ) : null}
      {rude ? <Notice tone="error" icon="alert-circle-outline" text={t('Bitte wähle einen anderen Namen.')} style={styles.flush} /> : null}
      {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
      <Button testID="friends-name-save" label={accepted ? t('Speichern') : t('Weiter')} disabled={!clean || !rules || rude} loading={busy} onPress={() => void save()} />
      <Txt variant="caption" center>
        {t('Kein Passwort, keine E-Mail')}
      </Txt>
    </>
  );
}

const styles = StyleSheet.create({
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginVertical: spacing.sm },
  rules: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  list: { gap: spacing.sm },
  flush: { marginHorizontal: 0 },
});

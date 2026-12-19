import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { TopBar } from '@/components/market/parts';
import { Button, Card, Chip, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { ageLabel, ageMonths, CHILD_LIMITS, CHILD_SIZES, expectedSize, isValidBirth } from '@/domain/children';
import { t } from '@/i18n';
import { addChild, removeChild, updateChild, useChildren } from '@/services/family';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { errorText, localToday } from './shared';

const pad = (v: string, n: number) => v.padStart(n, '0');

/** Kind anlegen oder bearbeiten: Name, Geburtstag, aktuelle Größe. Kein Foto, kein eigenes Konto. */
export function ChildEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useChildren().find((c) => c.id === id);
  const today = localToday();
  const [name, setName] = useState(existing?.name ?? '');
  const [day, setDay] = useState(existing ? String(Number(existing.birth.slice(8, 10))) : '');
  const [month, setMonth] = useState(existing ? String(Number(existing.birth.slice(5, 7))) : '');
  const [year, setYear] = useState(existing?.birth.slice(0, 4) ?? '');
  const [size, setSize] = useState<number | null>(existing?.size ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const birth = year.length === 4 && day && month ? `${year}-${pad(month, 2)}-${pad(day, 2)}` : '';
  const birthOk = !!birth && isValidBirth(birth, today);
  const usual = birthOk ? expectedSize(ageMonths(birth, today)) : null;
  const chosen = size ?? usual;
  const cleanName = name.replace(/\s+/g, ' ').trim();
  const ready = !!cleanName && birthOk && chosen != null;
  const digits = (set: (v: string) => void, max: number) => (v: string) => set(v.replace(/\D/g, '').slice(0, max));

  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      if (existing) {
        await updateChild(existing.id, { name: cleanName, birth, size: chosen });
        router.back();
      } else {
        const newId = await addChild({ name: cleanName, birth, size: chosen });
        router.replace({ pathname: '/household/child/[id]', params: { id: newId } } as never);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!existing) return;
    if (!(await confirmAction(t('Profil von {name} entfernen?', { name: existing.name }), t('Das Profil und alle eingetragenen Teile werden gelöscht, auch auf dem Handy des anderen Elternteils.'), t('Entfernen')))) return;
    try {
      await removeChild(existing.id);
      router.dismissTo('/household' as never);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Screen background={colors.canvas}>
      <TopBar title={existing ? t('Profil bearbeiten') : t('Kind hinzufügen')} testID="child-edit" fallback="/household" />
      <KeyboardScroll contentContainerStyle={styles.content} testID="child-edit-scroll">
        <Card style={styles.card}>
          <Txt variant="label">{t('Name')}</Txt>
          <TextField testID="child-name" accessibilityLabel={t('Name des Kindes')} placeholder={t('Vorname oder Spitzname')} value={name} onChangeText={setName} maxLength={CHILD_LIMITS.nameMax} autoCapitalize="words" autoCorrect={false} />
          <Txt variant="label" style={styles.gap}>
            {t('Geburtstag')}
          </Txt>
          <View style={styles.date}>
            <TextField testID="child-day" accessibilityLabel={t('Tag')} placeholder={t('Tag')} value={day} onChangeText={digits(setDay, 2)} keyboardType="number-pad" style={styles.dateSmall} />
            <TextField testID="child-month" accessibilityLabel={t('Monat')} placeholder={t('Monat')} value={month} onChangeText={digits(setMonth, 2)} keyboardType="number-pad" style={styles.dateSmall} />
            <TextField testID="child-year" accessibilityLabel={t('Jahr')} placeholder={t('Jahr')} value={year} onChangeText={digits(setYear, 4)} keyboardType="number-pad" style={styles.dateYear} />
          </View>
          {birthOk ? (
            <Txt variant="caption" testID="child-age">
              {t('Alter: {age}', { age: ageLabel(birth, today) })}
            </Txt>
          ) : birth ? (
            <Txt variant="caption" style={{ color: colors.dislike }}>
              {t('Bitte prüfe das Datum.')}
            </Txt>
          ) : (
            <Txt variant="caption">{t('Daraus ergibt sich, welche Größe üblich ist und wann die nächste ansteht.')}</Txt>
          )}
        </Card>

        <Card style={styles.card}>
          <Txt variant="label">{t('Aktuelle Größe')}</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sizes}>
            {CHILD_SIZES.map((s) => (
              <Chip key={s.size} testID={`child-size-${s.size}`} label={String(s.size)} selected={chosen === s.size} onPress={() => setSize(s.size)} accessibilityLabel={t('Größe {size}', { size: s.size })} />
            ))}
          </ScrollView>
          <Txt variant="caption">{usual ? t('In diesem Alter ist Größe {size} üblich. Kinder wachsen unterschiedlich, wähle, was gerade passt.', { size: usual }) : t('Die Größe steht im Etikett (Körpergröße in cm).')}</Txt>
        </Card>

        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
        <Button testID="child-save" label={existing ? t('Speichern') : t('Profil anlegen')} disabled={!ready} loading={busy} onPress={() => void save()} />
        {existing ? (
          <View style={styles.foot}>
            <TextLink testID="child-remove" label={t('Profil entfernen')} onPress={() => void remove()} />
          </View>
        ) : (
          <Txt variant="caption" center>
            {t('Kinder bekommen kein eigenes Konto und kein Foto. Gespeichert werden nur Name, Geburtstag, Größe und die Liste der Teile.')}
          </Txt>
        )}
      </KeyboardScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  card: { gap: spacing.sm },
  gap: { marginTop: spacing.sm },
  date: { flexDirection: 'row', gap: spacing.md },
  dateSmall: { flex: 1 },
  dateYear: { flex: 1.4 },
  sizes: { gap: spacing.sm, paddingVertical: spacing.xs },
  foot: { alignItems: 'center' },
});

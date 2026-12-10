import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, TextLink, Txt, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { colors, radius, spacing } from '@/theme';

import { useBackup } from '@/store/backup';
import { useWardrobe } from '@/store/wardrobe';

import { useDemoLoader } from './useDemoLoader';
import { WardrobeTypeChooser } from './WardrobeTypeChooser';

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'camera-outline', title: t('Teile fotografieren'), text: t('Ein Teil pro Foto. Aus der Galerie gehen auch viele auf einmal.') },
  { icon: 'sparkles-outline', title: t('Wir erledigen den Rest'), text: t('Freistellen, Art, Farbe und Anlässe erkennen: Dein Schrank sieht aus wie ein Shop.') },
  { icon: 'layers-outline', title: t('Jeden Morgen gut angezogen'), text: t('Passende Outfits aus deinen eigenen Sachen, für jeden Anlass und jedes Wetter.') },
];

export function EmptyWardrobe({ onAdd }: { onAdd: () => void }) {
  const demo = useDemoLoader();
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const setProfile = useWardrobe((s) => s.setProfile);

  // Erster Schritt: Nutzen versprechen, dann wählen, für wen der Schrank ist. Danach erst Fotos oder Demo.
  if (!wardrobeType) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Txt variant="label" style={styles.kicker}>
          {t('Willkommen')}
        </Txt>
        <Txt variant="display" style={styles.title}>
          {t('Dein Kleiderschrank, immer dabei')}
        </Txt>
        <Txt muted>{t('Jeden Morgen passende Outfits aus deinen eigenen Sachen. Und nichts hängt mehr vergessen im Schrank.')}</Txt>
        <View style={styles.chooser}>
          <Txt variant="label">{t('Für wen ist dein Schrank?')}</Txt>
          <WardrobeTypeChooser value={undefined} onChange={(type) => setProfile({ wardrobeType: type })} />
          <Txt variant="caption">{t('Danach richten sich die Vorschläge. Du kannst es im Profil jederzeit ändern.')}</Txt>
        </View>
        <RestoreLink />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Txt variant="label" style={styles.kicker}>
        {t('Los geht’s')}
      </Txt>
      <Txt variant="display" style={styles.title}>
        {t('Bring deinen Schrank aufs Handy')}
      </Txt>
      <Txt muted>{t('So kommst du zu deinen ersten Outfits:')}</Txt>
      <View style={styles.steps}>
        {STEPS.map((s, i) => (
          <View key={s.title} style={styles.step}>
            <Txt variant="label" style={styles.num}>
              {String(i + 1).padStart(2, '0')}
            </Txt>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.stepHead}>
                <Ionicons name={s.icon} size={18} color={colors.text} />
                <Txt variant="body" style={{ fontWeight: '600', flexShrink: 1 }}>
                  {s.title}
                </Txt>
              </View>
              <Txt variant="small" muted>
                {s.text}
              </Txt>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.goal}>
        <Ionicons name="flag-outline" size={18} color={colors.highlight} />
        <Txt variant="small" style={styles.goalText}>
          {t('Ab 3 Teilen (Oberteil, Hose oder Rock, Schuhe) bekommst du deine ersten Outfits.')}
        </Txt>
      </View>
      <View style={styles.actions}>
        <Button testID="add-first" label={t('Erstes Teil hinzufügen')} icon="add" onPress={onAdd} />
        <Button testID="load-demo" variant="secondary" label={demo.label} loading={false} disabled={demo.loading} onPress={demo.load} />
        {demo.error ? (
          <Txt variant="small" style={{ color: colors.dislike }}>
            {demo.error}
          </Txt>
        ) : null}
      </View>
      <RestoreLink />
    </ScrollView>
  );
}

/** Neues Handy: dezenter Weg zur Wiederherstellung (nur mit Backend). */
function RestoreLink() {
  const router = useRouter();
  const interrupted = useBackup((s) => !!s.restore);
  if (!isBackendMode()) return null;
  if (interrupted) {
    // Wiederherstellung wurde unterbrochen (App geschlossen, Netz weg): hier direkt weitermachen.
    return (
      <View style={styles.restore}>
        <Txt variant="small" muted>
          {t('Wiederherstellung unterbrochen.')}
        </Txt>
        <TextLink testID="restore-resume-link" accessibilityLabel={t('Wiederherstellung fortsetzen')} label={t('Fortsetzen')} onPress={() => router.push('/restore' as never)} />
      </View>
    );
  }
  return (
    <View style={styles.restore}>
      <Txt variant="small" muted>
        {t('Schon einen Schrank?')}
      </Txt>
      <TextLink
        testID="restore-link"
        accessibilityLabel={t('Schon einen Schrank? Wiederherstellen')}
        label={t('Wiederherstellen')}
        color={colors.textMuted}
        onPress={() => router.push('/restore' as never)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  kicker: { color: colors.highlight },
  title: { marginTop: spacing.xxs },
  chooser: { gap: spacing.sm, marginTop: spacing.lg },
  steps: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, marginTop: spacing.sm },
  step: {
    flexDirection: 'row',
    gap: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  num: { width: 22, paddingTop: 4, color: colors.highlight },
  goal: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    marginTop: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.highlightBg,
  },
  goalText: { flex: 1, color: colors.text },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  restore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.lg },
});

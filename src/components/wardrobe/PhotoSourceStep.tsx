import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Notice, Txt, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

const TIPS = [
  t('Nur ein einzelnes Teil pro Foto'),
  t('Glatt hinlegen oder am Bügel aufhängen'),
  t('Gutes, gleichmäßiges Licht – am besten Tageslicht'),
  t('Ruhiger, einfarbiger Hintergrund'),
];

export function PhotoSourceStep({
  onCamera,
  onLibrary,
  message,
  messageAction,
  busy,
  onOrderMail,
  onGroup,
}: {
  onCamera: () => void;
  onLibrary: () => void;
  message?: string;
  messageAction?: ReactNode;
  busy?: boolean;
  /** Nur gesetzt, wenn „Bestellungen per Mail“ eingeschaltet ist. */
  onOrderMail?: () => void;
  /** Mehrere Teile auf einem Foto (nur mit KI-Erkennung). */
  onGroup?: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Txt variant="label" muted>
        {t('Schritt 1 von 3')}
      </Txt>
      <Txt variant="display">{t('Foto wählen')}</Txt>
      <Txt muted>{t('Wir stellen das Teil automatisch frei und zeigen es wie im Online-Shop.')}</Txt>

      {message ? (
        <View style={styles.message}>
          <Notice icon="alert-circle-outline" text={message} />
          {messageAction ? <View style={styles.messageAction}>{messageAction}</View> : null}
        </View>
      ) : null}

      <View style={styles.options}>
        <SourceOption
          testID="pick-camera"
          icon="camera-outline"
          title={t('Foto aufnehmen')}
          text={t('Mit der Kamera fotografieren')}
          onPress={onCamera}
          disabled={busy}
        />
        <SourceOption
          testID="pick-library"
          icon="images-outline"
          title={t('Aus Galerie wählen')}
          text={t('Auch mehrere Fotos auf einmal')}
          onPress={onLibrary}
          disabled={busy}
        />
      </View>

      {onGroup ? (
        <Pressable
          testID="pick-group"
          accessibilityRole="button"
          accessibilityLabel={t('Mehrere Teile auf einem Foto')}
          disabled={busy}
          onPress={onGroup}
          style={({ pressed }) => [styles.mailOption, (pressed || busy) && { opacity: 0.6 }]}>
          <Ionicons name="grid-outline" size={22} color={colors.text} />
          <View style={styles.optionText}>
            <Txt variant="button">{t('Mehrere Teile auf einem Foto')}</Txt>
            <Txt variant="caption">{t('Alles nebeneinander aufs Bett legen, ein Foto, die App trennt die Teile.')}</Txt>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}

      {onOrderMail ? (
        <Pressable
          testID="pick-order-mail"
          accessibilityRole="button"
          accessibilityLabel={t('Aus Bestellbestätigung')}
          disabled={busy}
          onPress={onOrderMail}
          style={({ pressed }) => [styles.mailOption, (pressed || busy) && { opacity: 0.6 }]}>
          <Ionicons name="mail-outline" size={22} color={colors.text} />
          <View style={styles.optionText}>
            <Txt variant="button">{t('Aus Bestellbestätigung')}</Txt>
            <Txt variant="caption">{t('Online bestellt? Mail weiterleiten, Teile kommen mit Shop-Bild.')}</Txt>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}

      <View style={styles.tips}>
        <Txt variant="label" muted>
          {t('Tipps für gute Fotos')}
        </Txt>
        {TIPS.map((t) => (
          <View key={t} style={styles.tip}>
            <Ionicons name="checkmark" size={16} color={colors.highlight} style={styles.tipIcon} />
            <Txt variant="small" style={{ flex: 1 }}>
              {t}
            </Txt>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function SourceOption({
  testID,
  icon,
  title,
  text,
  onPress,
  disabled,
}: {
  testID: string;
  icon: IconName;
  title: string;
  text: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.option, (pressed || disabled) && { opacity: 0.6 }]}>
      {/* Symbol oben, Text unten: Symbole stehen auf einer Linie, egal wie lang der Text ist. */}
      <View style={styles.optionIcon}>
        <Ionicons name={icon} size={22} color={colors.onAccent} />
      </View>
      <View style={styles.optionText}>
        <Txt variant="button">{title}</Txt>
        <Txt variant="caption">{text}</Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  message: { marginHorizontal: -spacing.lg, gap: spacing.sm, marginTop: spacing.sm },
  messageAction: { paddingHorizontal: spacing.lg, alignSelf: 'flex-start' },
  options: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md, marginTop: spacing.lg },
  option: {
    flex: 1,
    minHeight: 172,
    backgroundColor: colors.tile,
    justifyContent: 'space-between',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
  },
  optionIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  optionText: { gap: spacing.xxs, flexShrink: 1 },
  mailOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.tile,
  },
  tips: {
    marginTop: spacing.md,
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tip: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  tipIcon: { marginTop: 2 },
});

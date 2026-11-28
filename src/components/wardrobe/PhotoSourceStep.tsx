import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Notice, Txt, type IconName } from '@/components/ui';
import { colors, radius, spacing } from '@/theme';

const TIPS = [
  'Nur ein einzelnes Teil pro Foto',
  'Glatt hinlegen oder am Bügel aufhängen',
  'Gutes, gleichmäßiges Licht – am besten Tageslicht',
  'Ruhiger, einfarbiger Hintergrund',
];

export function PhotoSourceStep({
  onCamera,
  onLibrary,
  message,
  messageAction,
  busy,
}: {
  onCamera: () => void;
  onLibrary: () => void;
  message?: string;
  messageAction?: ReactNode;
  busy?: boolean;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Txt variant="label" muted>
        Schritt 1 von 3
      </Txt>
      <Txt variant="display">Foto wählen</Txt>
      <Txt muted>Wir stellen das Teil automatisch frei und zeigen es wie im Online-Shop.</Txt>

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
          title="Foto aufnehmen"
          text="Mit der Kamera fotografieren"
          onPress={onCamera}
          disabled={busy}
        />
        <SourceOption
          testID="pick-library"
          icon="images-outline"
          title="Aus Galerie wählen"
          text="Auch mehrere Fotos auf einmal"
          onPress={onLibrary}
          disabled={busy}
        />
      </View>

      <View style={styles.tips}>
        <Txt variant="label">Tipps für gute Fotos</Txt>
        {TIPS.map((t) => (
          <View key={t} style={styles.tip}>
            <Ionicons name="checkmark-circle" size={18} color={colors.like} />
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
      <View style={styles.optionIcon}>
        <Ionicons name={icon} size={26} color={colors.onAccent} />
      </View>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <Txt variant="button" center>
          {title}
        </Txt>
        <Txt variant="caption" center>
          {text}
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  message: { marginHorizontal: -spacing.lg, gap: spacing.sm },
  messageAction: { paddingHorizontal: spacing.lg, alignSelf: 'flex-start' },
  options: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  option: {
    flex: 1,
    aspectRatio: 3 / 4,
    maxHeight: 240,
    backgroundColor: colors.tile,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  optionIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  tips: {
    marginTop: spacing.lg,
    gap: spacing.sm,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
  },
  tip: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
});

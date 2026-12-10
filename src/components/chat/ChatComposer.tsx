import { StyleSheet, TextInput, View } from 'react-native';

import { IconButton, Txt } from '@/components/ui';
import { CHAT_MAX_INPUT } from '@/domain/styleChat';
import { t } from '@/i18n';
import { colors, radius, sizes, spacing, type as typo } from '@/theme';

/** Eingabezeile unten: mehrzeilig, Senden-Knopf, Zähler ab 400 Zeichen. */
export function ChatComposer({
  value,
  onChange,
  onSend,
  busy,
  disabled,
  placeholder = t('Frag deine Stylistin …'),
}: {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  busy: boolean;
  /** Kein Kontingent, kein KI-Zugang: Eingabe gesperrt. */
  disabled?: boolean;
  placeholder?: string;
}) {
  const canSend = !busy && !disabled && value.trim().length > 0;
  return (
    <View style={styles.bar}>
      <View style={[styles.field, disabled && { opacity: 0.5 }]}>
        <TextInput
          testID="chat-input"
          accessibilityLabel={t('Frage an die Stylistin')}
          value={value}
          onChangeText={(t) => onChange(t.slice(0, CHAT_MAX_INPUT))}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          editable={!disabled}
          multiline
          numberOfLines={1}
          maxLength={CHAT_MAX_INPUT}
          style={styles.input}
          submitBehavior="submit"
          returnKeyType="send"
          onSubmitEditing={() => canSend && onSend()}
        />
        {value.length > CHAT_MAX_INPUT - 100 ? (
          <Txt variant="caption" style={styles.count}>
            {value.length}/{CHAT_MAX_INPUT}
          </Txt>
        ) : null}
      </View>
      <IconButton testID="chat-send" icon="arrow-up" label={t('Frage senden')} solid disabled={!canSend} onPress={onSend} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  field: {
    flex: 1,
    minHeight: sizes.icon,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  input: {
    ...typo.body,
    maxHeight: 120,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm + spacing.xxs,
    paddingBottom: spacing.sm + spacing.xxs,
    outlineStyle: 'none',
  } as object,
  count: {
    alignSelf: 'flex-end',
    paddingRight: spacing.md,
    paddingBottom: spacing.xs,
  },
});

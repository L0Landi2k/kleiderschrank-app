import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { isLightColor } from '@/domain/color';
import { colors, MAX_CONTENT_WIDTH, radius, spacing, type as typo, type TextVariant } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Text mit Typo-Variante aus dem Theme. */
export function Txt({
  variant = 'body',
  muted,
  center,
  style,
  ...rest
}: TextProps & { variant?: TextVariant; muted?: boolean; center?: boolean }) {
  return (
    <Text
      {...rest}
      style={[typo[variant] as TextStyle, muted && { color: colors.textMuted }, center && { textAlign: 'center' }, style]}
    />
  );
}

/** Bildschirm-Rahmen mit Safe-Area und zentrierter Maximalbreite. */
export function Screen({
  children,
  edges = ['top', 'left', 'right'],
  style,
}: {
  children: ReactNode;
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <SafeAreaView edges={edges} style={styles.screen}>
      <View style={[styles.screenInner, style]}>{children}</View>
    </SafeAreaView>
  );
}

/** Kopfzeile eines Tabs/Screens. */
export function Header({
  title,
  subtitle,
  left,
  right,
}: {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      {left ? <View style={styles.headerSide}>{left}</View> : null}
      <View style={{ flex: 1 }}>
        <Txt variant="display" numberOfLines={1}>
          {title}
        </Txt>
        {subtitle ? (
          <Txt variant="caption" numberOfLines={1}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  style,
  testID,
  small,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  small?: boolean;
}) {
  const fg = variant === 'primary' ? colors.onAccent : variant === 'danger' ? colors.dislike : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        variant === 'primary' && { backgroundColor: colors.accent, borderColor: colors.accent },
        variant === 'secondary' && { backgroundColor: colors.bg, borderColor: colors.text },
        variant === 'danger' && { backgroundColor: colors.bg, borderColor: colors.dislike },
        variant === 'ghost' && { backgroundColor: 'transparent', borderColor: 'transparent' },
        (disabled || loading) && { opacity: 0.45 },
        pressed && { opacity: 0.7 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 15 : 17} color={fg} /> : null}
          <Txt variant="label" style={{ color: fg }} numberOfLines={1}>
            {label}
          </Txt>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  size = 22,
  color = colors.text,
  filled,
  style,
  testID,
}: {
  icon: IconName;
  onPress?: () => void;
  /** Für Screenreader. */
  label: string;
  size?: number;
  color?: string;
  filled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, filled && styles.iconButtonFilled, pressed && { opacity: 0.6 }, style]}>
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

/** Auswahl-Chip (Filter, Tags, Reiter). */
export function Chip({
  label,
  selected,
  onPress,
  icon,
  testID,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && { opacity: 0.7 }, style]}>
      {icon ? <Ionicons name={icon} size={14} color={selected ? colors.onAccent : colors.text} /> : null}
      <Txt variant="small" style={{ color: selected ? colors.onAccent : colors.text }} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Farbpunkt für Swatches. */
export function ColorDot({ hex, size = 12, selected }: { hex: string; size?: number; selected?: boolean }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: hex,
        borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
        borderColor: selected ? colors.text : isLightColor(hex) ? '#BDBDBD' : hex,
      }}
    />
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <Txt variant="label">{children}</Txt>
      {right}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={colors.textFaint} />
      <Txt variant="title" center>
        {title}
      </Txt>
      {text ? (
        <Txt muted center>
          {text}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: spacing.md }}>{action}</View> : null}
    </View>
  );
}

/** Hinweisbox (z. B. fehlender API-Schlüssel). */
export function Notice({ text, icon = 'information-circle-outline', action }: { text: string; icon?: IconName; action?: ReactNode }) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={18} color={colors.warningText} />
      <Txt variant="small" style={{ flex: 1, color: colors.warningText }}>
        {text}
      </Txt>
      {action}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  screenInner: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  headerSide: { flexDirection: 'row', alignItems: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  button: {
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.sm,
  },
  buttonSmall: { minHeight: 36, paddingHorizontal: spacing.md },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  iconButtonFilled: { backgroundColor: colors.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  chip: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
  },
  chipSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xxl },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warningBg,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    borderRadius: radius.md,
  },
});

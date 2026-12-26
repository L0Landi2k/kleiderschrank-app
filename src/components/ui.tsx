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
import { colors, GUTTER, MAX_CONTENT_WIDTH, radius, shadow, sizes, spacing, type as typo, type TextVariant } from '@/theme';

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
  background = colors.bg,
}: {
  children: ReactNode;
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
  /** Hintergrund, z. B. `colors.canvas` für gruppierte Einstellungen. */
  background?: string;
}) {
  return (
    <SafeAreaView edges={edges} style={[styles.screen, { backgroundColor: background }]}>
      <View style={[styles.screenInner, style]}>{children}</View>
    </SafeAreaView>
  );
}

/** Kopfzeile eines Tabs/Screens: Serifen-Titel, optional Unterzeile und Aktionen. */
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
          <Txt variant="caption" numberOfLines={1} style={styles.headerSubtitle}>
            {subtitle}
          </Txt>
        ) : null}
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';

const BUTTON_COLORS: Record<ButtonVariant, { bg: string; fg: string; border: string; pressed: string }> = {
  primary: { bg: colors.accent, fg: colors.onAccent, border: colors.accent, pressed: '#2E2E2E' },
  secondary: { bg: colors.surface, fg: colors.text, border: colors.surface, pressed: colors.surfacePressed },
  outline: { bg: colors.bg, fg: colors.text, border: colors.borderStrong, pressed: colors.surface },
  ghost: { bg: 'transparent', fg: colors.text, border: 'transparent', pressed: colors.surface },
  danger: { bg: colors.dislikeBg, fg: colors.dislike, border: colors.dislikeBg, pressed: '#F6DCD8' },
};

/**
 * Einheitlicher Button. Primär = schwarz gefüllt (eine Hauptaktion pro Bereich),
 * Sekundär = weich gefüllt, Outline = mit Rand, Ghost = nur Text, Danger = Löschen & Co.
 */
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
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  small?: boolean;
}) {
  const c = BUTTON_COLORS[variant];
  const inactive = !!disabled || !!loading;
  const primaryDisabled = variant === 'primary' && !!disabled && !loading;
  const fg = primaryDisabled ? colors.onAccent : c.fg;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: c.bg, borderColor: c.border },
        pressed && { backgroundColor: c.pressed, borderColor: variant === 'outline' ? c.border : c.pressed },
        primaryDisabled && { backgroundColor: colors.accentDisabled, borderColor: colors.accentDisabled },
        inactive && !primaryDisabled && { opacity: 0.45 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : null}
          <Txt variant="button" style={[{ color: fg }, small && styles.buttonSmallText]} numberOfLines={1}>
            {label}
          </Txt>
        </>
      )}
    </Pressable>
  );
}

/**
 * Runder Icon-Knopf (44 pt). `filled` = weiche Füllung, `solid` = schwarz,
 * `floating` = weiß mit Schatten (über Bildern).
 */
export function IconButton({
  icon,
  onPress,
  label,
  size = 22,
  color,
  filled,
  solid,
  floating,
  active,
  disabled,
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
  solid?: boolean;
  floating?: boolean;
  /** Hervorgehoben (z. B. gewählt): schwarzer Hintergrund. */
  active?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const dark = solid || active;
  const fg = color ?? (dark ? colors.onAccent : colors.text);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: active }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        filled && styles.iconButtonFilled,
        floating && styles.iconButtonFloating,
        dark && styles.iconButtonSolid,
        pressed && (dark ? { opacity: 0.8 } : { backgroundColor: colors.surfacePressed }),
        disabled && { opacity: 0.35 },
        style,
      ]}>
      <Ionicons name={icon} size={size} color={fg} />
    </Pressable>
  );
}

/** Auswahl-Chip (Filter, Tags, Anlässe). */
export function Chip({
  label,
  selected,
  onPress,
  icon,
  testID,
  style,
  leading,
  accessibilityLabel,
}: {
  label: string;
  /** Vorlesetext, falls der Chip-Text allein zu knapp ist. */
  accessibilityLabel?: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Eigenes Element vor dem Text (z. B. Farbpunkt). */
  leading?: ReactNode;
}) {
  const fg = selected ? colors.onAccent : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && !selected && { backgroundColor: colors.surfacePressed }, style]}>
      {leading}
      {icon ? <Ionicons name={icon} size={15} color={fg} /> : null}
      <Txt variant="small" style={[styles.chipText, { color: fg }]} numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Kleines Etikett (z. B. „92 % Match“, „Neu“). */
export function Badge({
  label,
  tone = 'neutral',
  icon,
  style,
  testID,
}: {
  label: string;
  tone?: 'neutral' | 'highlight' | 'success' | 'dark';
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const t = {
    neutral: { bg: colors.surface, fg: colors.text },
    highlight: { bg: colors.highlightBg, fg: colors.highlight },
    success: { bg: colors.likeBg, fg: colors.like },
    dark: { bg: colors.accent, fg: colors.onAccent },
  }[tone];
  return (
    <View testID={testID} style={[styles.badge, { backgroundColor: t.bg }, style]}>
      {icon ? <Ionicons name={icon} size={12} color={t.fg} /> : null}
      <Txt variant="caption" style={[styles.badgeText, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Txt>
    </View>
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
        borderColor: selected ? colors.text : isLightColor(hex) ? colors.borderStrong : hex,
      }}
    />
  );
}

/** Abschnittsüberschrift in Versalien, optional mit Aktion rechts. */
export function SectionTitle({ children, right, style }: { children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.sectionTitle, style]}>
      <Txt variant="label">{children}</Txt>
      {right}
    </View>
  );
}

/** Weiße Karte mit runden Ecken (auf `colors.canvas`) oder weiche Fläche (auf Weiß). */
export function Card({
  children,
  style,
  soft,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Weiche graue Fläche statt Weiß – für Karten auf weißem Grund. */
  soft?: boolean;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[styles.card, soft && styles.cardSoft, style]}>
      {children}
    </View>
  );
}

/** Auswahlzeile mit Radio-Kreis (Einfachauswahl in Einstellungen). */
export function RadioRow({
  label,
  hint,
  selected,
  onPress,
  testID,
  icon,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  icon?: IconName;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.choiceRow, pressed && { opacity: 0.7 }]}>
      {icon ? <Ionicons name={icon} size={22} color={colors.text} /> : null}
      <View style={{ flex: 1 }}>
        <Txt variant="body" style={selected && styles.choiceSelected}>
          {label}
        </Txt>
        {hint ? <Txt variant="caption">{hint}</Txt> : null}
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
    </Pressable>
  );
}

/** Ein/Aus-Zeile mit Schalter (selbst gezeichnet, damit er überall gleich aussieht). */
export function ToggleRow({
  label,
  hint,
  value,
  onChange,
  testID,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={({ pressed }) => [styles.choiceRow, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1 }}>
        <Txt variant="body">{label}</Txt>
        {hint ? <Txt variant="caption">{hint}</Txt> : null}
      </View>
      <View style={[styles.switch, value && styles.switchOn]}>
        <View style={[styles.switchKnob, value && styles.switchKnobOn]} />
      </View>
    </Pressable>
  );
}

/** Statuszeile mit Punkt (grün = bereit). */
export function StatusLine({ ok, text, testID }: { ok: boolean; text: string; testID?: string }) {
  return (
    <View style={styles.status} testID={testID}>
      <View style={[styles.statusDot, { backgroundColor: ok ? colors.like : colors.textFaint }]} />
      <Txt variant="small" style={{ flexShrink: 1 }}>
        {text}
      </Txt>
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
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={28} color={colors.text} />
      </View>
      <Txt variant="headline" center>
        {title}
      </Txt>
      {text ? (
        <Txt muted center style={{ maxWidth: 340 }}>
          {text}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: spacing.md }}>{action}</View> : null}
    </View>
  );
}

const NOTICE_TONES = {
  warning: { bg: colors.warningBg, fg: colors.warningText },
  info: { bg: colors.surface, fg: colors.text },
  success: { bg: colors.likeBg, fg: colors.like },
  error: { bg: colors.dislikeBg, fg: colors.dislike },
} as const;

/** Hinweisbox (z. B. fehlender API-Schlüssel). */
export function Notice({
  text,
  icon = 'information-circle-outline',
  action,
  extra,
  tone = 'warning',
  style,
}: {
  text: string;
  icon?: IconName;
  action?: ReactNode;
  /** Zweite Zeile unter dem Text, z. B. ein leiser Link. */
  extra?: ReactNode;
  tone?: keyof typeof NOTICE_TONES;
  style?: StyleProp<ViewStyle>;
}) {
  const t = NOTICE_TONES[tone];
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }, style]}>
      <Ionicons name={icon} size={18} color={t.fg} />
      <View style={styles.noticeText}>
        <Txt variant="small" style={{ color: t.fg }}>
          {text}
        </Txt>
        {extra}
      </View>
      {action}
    </View>
  );
}

/** Textlink in Versalien, z. B. „Einrichten“ in Hinweisen. */
export function TextLink({
  label,
  onPress,
  testID,
  accessibilityLabel,
  color = colors.text,
  disabled,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={12}
      onPress={onPress}
      style={({ pressed }) => [styles.textLink, (pressed || disabled) && { opacity: disabled ? 0.35 : 0.6 }]}>
      <Txt variant="label" style={[styles.textLinkText, { color, textDecorationColor: color }]}>
        {label}
      </Txt>
    </Pressable>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }, style]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  screenInner: { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: GUTTER,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    minHeight: 72,
  },
  headerSubtitle: { marginTop: spacing.xxs },
  headerSide: { flexDirection: 'row', alignItems: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  button: {
    minHeight: sizes.control,
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  buttonSmall: { minHeight: sizes.controlSmall + 4, paddingHorizontal: spacing.lg },
  buttonSmallText: { fontSize: 14 },
  iconButton: { width: sizes.icon, height: sizes.icon, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  iconButtonFilled: { backgroundColor: colors.surface },
  iconButtonFloating: { backgroundColor: colors.bg, ...shadow.sm },
  iconButtonSolid: { backgroundColor: colors.accent },
  chip: {
    minHeight: 38,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.accent },
  chipText: { fontWeight: '500' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeText: { fontWeight: '600' },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: GUTTER,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
  },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  cardSoft: { backgroundColor: colors.surface },
  choiceRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingVertical: spacing.xs },
  choiceSelected: { fontWeight: '600' },
  radio: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.onAccent },
  switch: { width: 46, height: 28, borderRadius: 14, backgroundColor: colors.borderStrong, padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: colors.accent },
  switchKnob: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg, ...shadow.sm },
  switchKnobOn: { alignSelf: 'flex-end' },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xxl },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  noticeText: { flex: 1, gap: spacing.sm, alignItems: 'flex-start' },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginHorizontal: GUTTER,
    borderRadius: radius.md,
  },
  textLink: { minHeight: 32, justifyContent: 'center' },
  textLinkText: { textDecorationLine: 'underline' },
});

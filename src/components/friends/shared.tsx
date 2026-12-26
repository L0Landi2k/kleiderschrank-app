import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fitCanvas } from '@/components/studio/layout';
import { Card, IconButton, Txt, type IconName } from '@/components/ui';
import { PART_LABEL, personTone, type Ask, type AskOption, type FriendGroup, type Tally } from '@/domain/friends';
import { OPTION_LETTERS } from '@/domain/polls';
import { t, tp } from '@/i18n';
import { colors, iconSize, MAX_CONTENT_WIDTH, opacity, radius, SERIF_FONT, shadow, sizes, spacing, stroke, tones, type Tone } from '@/theme';

/** Bausteine der Freunde-Seiten: Personen, Zeilen, Outfit-Fläche, Blatt von unten. */

const PERSON_TONE: Tone[] = ['style', 'plan', 'closet', 'today', 'tryOn'];
export const toneOf = (id: string) => tones[PERSON_TONE[personTone(id)]];

/** Kreis mit Anfangsbuchstabe, je Person immer derselbe Ton. */
export function Person({ id, name, size = 44, faded, style }: { id: string; name: string; size?: number; faded?: boolean; style?: StyleProp<ViewStyle> }) {
  const tone = toneOf(id);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.person, { width: size, height: size, backgroundColor: faded ? colors.surface : tone.bg }, style]}>
      <Txt style={{ fontFamily: SERIF_FONT, fontSize: size * 0.44, lineHeight: size * 0.6, color: faded ? colors.textMuted : tone.ink }}>{([...name][0] ?? '?').toUpperCase()}</Txt>
    </View>
  );
}

/** Zwei überlappende Kreise für eine Gruppe. */
export function GroupCircles({ members }: { members: FriendGroup['members'] }) {
  const [a, b] = members.filter((m) => !m.me);
  if (!a || !b) return a ? <Person id={a.userId} name={a.name} /> : <ToneIcon icon="people-outline" />;
  return (
    <View style={styles.circles}>
      <Person id={a.userId} name={a.name} size={32} />
      <Person id={b.userId} name={b.name} size={32} style={styles.second} />
    </View>
  );
}

/** Symbol auf getönter runder Fläche. */
export function ToneIcon({ icon, tone = 'today', color }: { icon: IconName; tone?: Tone; color?: string }) {
  return (
    <View style={[styles.toneIcon, { backgroundColor: tones[tone].bg }]}>
      <Ionicons name={icon} size={iconSize.sm + 2} color={color ?? tones[tone].ink} />
    </View>
  );
}

/** Zeile in einer Karte: links Kreis oder Symbol, zwei Textzeilen, rechts frei (Standard: Pfeil, wenn antippbar). */
export function Row({
  lead,
  title,
  text,
  right,
  onPress,
  first,
  testID,
  label,
  checked,
}: {
  lead?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  first?: boolean;
  testID?: string;
  label?: string;
  /** Zeile zum Ankreuzen. */
  checked?: boolean;
}) {
  const body = (
    <>
      {lead}
      <View style={styles.rowText}>
        {typeof title === 'string' ? (
          <Txt variant="body" numberOfLines={1}>
            {title}
          </Txt>
        ) : (
          title
        )}
        {typeof text === 'string' ? (
          <Txt variant="small" muted numberOfLines={2}>
            {text}
          </Txt>
        ) : (
          text
        )}
      </View>
      {checked !== undefined ? <Check on={checked} /> : right !== undefined ? right : onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textFaint} /> : null}
    </>
  );
  const frame = [styles.row, !first && styles.divider];
  if (!onPress) return <View testID={testID} style={frame}>{body}</View>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={checked === undefined ? undefined : { checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [frame, pressed && { opacity: opacity.pressed }]}>
      {body}
    </Pressable>
  );
}

export function Check({ on }: { on: boolean }) {
  return <View style={[styles.check, on && styles.checkOn]}>{on ? <Ionicons name="checkmark" size={16} color={colors.onAccent} /> : null}</View>;
}

/** Weiße Karte auf dem Seitenhintergrund. */
export function Group({ title, children, style, testID }: { title?: string; children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View style={styles.group} testID={testID}>
      {title ? (
        <Txt variant="label" accessibilityRole="header" style={styles.groupTitle}>
          {title}
        </Txt>
      ) : null}
      <Card style={[styles.card, style]}>{children}</Card>
    </View>
  );
}

/** Wer sieht was: ruhige Zeile mit Schloss. */
export function SafeNote({ children, testID }: { children: string; testID?: string }) {
  return (
    <View style={styles.safe} testID={testID}>
      <Ionicons name="lock-closed-outline" size={16} color={colors.like} />
      <Txt variant="small" style={{ flex: 1, color: colors.like }}>
        {children}
      </Txt>
    </View>
  );
}

/** Umschalter mit zwei oder drei Möglichkeiten. */
export function Segments<T extends string>({ items, value, onChange, testID }: { items: { id: T; label: string }[]; value: T; onChange: (id: T) => void; testID: string }) {
  return (
    <View style={styles.segments} accessibilityRole="tablist">
      {items.map((i) => (
        <Pressable
          key={i.id}
          testID={`${testID}-${i.id}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: i.id === value }}
          onPress={() => onChange(i.id)}
          style={[styles.segment, i.id === value && styles.segmentOn]}>
          <Txt variant="small" numberOfLines={1} style={i.id === value ? styles.bold : { color: colors.textMuted }}>
            {i.label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

/** Kopfzeile mit Zurück und optional einem Knopf rechts. */
export function FriendsBar({ title, testID, right, fallback = '/friends' }: { title: string; testID: string; right?: ReactNode; fallback?: string }) {
  const router = useRouter();
  return (
    <View style={styles.bar}>
      <IconButton testID={`${testID}-back`} icon="chevron-back" size={26} label={t('Zurück')} onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback as never))} />
      <Txt variant="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>
        {title}
      </Txt>
      {right}
    </View>
  );
}

/** Blatt von unten über abgedunkeltem Hintergrund; weicht der Tastatur aus. */
export function BottomSheet({ visible, onClose, children, testID }: { visible: boolean; onClose: () => void; children: ReactNode; testID?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.sheetWrap} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('Schließen')} testID={testID ? `${testID}-scrim` : undefined} />
        <View style={styles.sheet} testID={testID} accessibilityViewIsModal>
          <View style={styles.grabber} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.sheetBody, { paddingBottom: Math.max(insets.bottom, spacing.xl) }]}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Teile eines Outfits in Worten, für Screenreader. */
export const lookLabel = (option: AskOption): string => t('Outfit: {parts}', { parts: option.parts.map((p) => PART_LABEL[p.category]).join(', ') });

/**
 * Geschicktes Outfit (Bilder vom Server) in seiner Fläche, mittig eingepasst. `picked` rahmt ein Teil ein,
 * `onPart` macht Teile der Collage antippbar.
 */
export function AskLook({
  ask,
  option = 0,
  style,
  background,
  picked,
  onPart,
  testID,
}: {
  ask: Pick<Ask, 'images' | 'options' | 'aspect' | 'view' | 'from'>;
  option?: number;
  style?: StyleProp<ViewStyle>;
  background?: string;
  picked?: number;
  onPart?: (part: number) => void;
  testID?: string;
}) {
  const [area, setArea] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== area.width || height !== area.height) setArea({ width, height });
  };
  const look = ask.options[option];
  const { width: W, height: H } = fitCanvas(area.width, area.height, ask.aspect);
  return (
    <View testID={testID} onLayout={onLayout} accessible={!onPart} accessibilityLabel={lookLabel(look)} style={[styles.look, { backgroundColor: background ?? toneOf(ask.from.userId).bg }, style]}>
      {W > 0 ? (
        <View style={{ width: W, height: H }}>
          {look.slots.map((s, i) => {
            const box = { left: (s.left / 100) * W, top: (s.top / 100) * H, width: (s.width / 100) * W, height: (s.height / 100) * H };
            const image = <Image source={{ uri: `${ask.images}/${s.img}` }} style={styles.fill} contentFit={ask.view === 'collage' ? 'contain' : 'fill'} transition={120} cachePolicy="memory-disk" />;
            const part = s.part;
            if (!onPart || part === undefined || ask.view !== 'collage') {
              return (
                <View key={i} pointerEvents="none" style={[styles.slot, box]}>
                  {image}
                </View>
              );
            }
            const name = PART_LABEL[look.parts[part].category];
            return (
              <Pressable
                key={i}
                testID={`ask-part-${part}`}
                accessibilityRole="button"
                accessibilityState={{ selected: picked === part }}
                accessibilityLabel={t('{part} auswählen', { part: name })}
                onPress={() => onPart(part)}
                style={[styles.slot, box, picked === part && styles.picked]}>
                {image}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Alle Outfits einer Frage: eins groß, mehrere als Raster mit Buchstaben. */
export function AskLooks({ ask, height, background }: { ask: Ask; height: number; background?: string }) {
  if (ask.options.length === 1) return <AskLook ask={ask} style={{ height, borderRadius: radius.lg }} background={background} />;
  return (
    <View style={styles.grid}>
      {ask.options.map((_, i) => (
        <View key={i} style={styles.gridItem}>
          <AskLook ask={ask} option={i} style={{ height: height * 0.85, borderRadius: radius.lg }} background={background} />
          <Letter n={i} style={styles.gridLetter} />
        </View>
      ))}
    </View>
  );
}

export function Letter({ n, style, on }: { n: number; style?: StyleProp<ViewStyle>; on?: boolean }) {
  return (
    <View style={[styles.letter, on && { backgroundColor: colors.accent }, style]}>
      <Txt variant="small" style={[styles.bold, on && { color: colors.onAccent }]}>
        {OPTION_LETTERS[n]}
      </Txt>
    </View>
  );
}

/** Ergebnis kompakt: Herz 2, Lampe 1 bzw. A 2, B 1. */
export function TallyBadges({ sum, plain }: { sum: Tally; plain?: boolean }) {
  if (sum.picks.length > 1) {
    return (
      <View style={styles.badges}>
        {sum.picks.map((n, i) => (n || !plain ? <Count key={i} letter={OPTION_LETTERS[i]} n={n} plain={plain} /> : null))}
      </View>
    );
  }
  return (
    <View style={styles.badges}>
      {sum.hearts ? <Count icon="heart" n={sum.hearts} plain={plain} label={tp(sum.hearts, 'ein Herz', '{count} Herzen')} /> : null}
      {sum.changes ? <Count icon="bulb-outline" n={sum.changes} plain={plain} label={tp(sum.changes, 'einmal „Lieber anders“', '{count}-mal „Lieber anders“')} /> : null}
    </View>
  );
}

function Count({ icon, letter, n, plain, label }: { icon?: 'heart' | 'bulb-outline'; letter?: string; n: number; plain?: boolean; label?: string }) {
  const love = icon === 'heart';
  return (
    <View accessible accessibilityLabel={label ?? `${letter}: ${n}`} style={[styles.count, !plain && styles.countPill, !plain && love && { backgroundColor: colors.loveBg }]}>
      {icon ? <Ionicons name={icon} size={16} color={love ? colors.love : colors.text} /> : <Txt variant="small" muted>{letter}</Txt>}
      <Txt variant="small" style={styles.bold}>
        {n}
      </Txt>
    </View>
  );
}

/** Roter Punkt: hier ist etwas Neues. */
export const Dot = () => <View style={styles.dot} accessibilityLabel={t('Neu')} />;

/** Frage in Anführungszeichen. */
export const quoted = (question: string): string => t('„{text}“', { text: question });

export const pageContent: ViewStyle = { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', flexGrow: 1, paddingBottom: spacing.xxl };

const styles = StyleSheet.create({
  person: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  circles: { width: 48, height: 44 },
  second: { position: 'absolute', right: 0, bottom: 0, borderWidth: stroke.thick, borderColor: colors.bg },
  toneIcon: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizes.listRowTall, paddingVertical: spacing.sm },
  rowText: { flex: 1, gap: 1 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  check: { width: 24, height: 24, borderRadius: radius.pill, borderWidth: stroke.thin, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  group: { gap: spacing.sm },
  groupTitle: { paddingHorizontal: spacing.xs },
  card: { paddingVertical: spacing.xs, paddingHorizontal: spacing.lg, borderRadius: radius.xl },
  safe: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xs },
  segments: { flexDirection: 'row', backgroundColor: colors.surfacePressed, borderRadius: radius.pill, padding: 3 },
  segment: { flex: 1, minHeight: sizes.icon, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs },
  segmentOn: { backgroundColor: colors.bg, ...shadow.sm },
  bold: { fontWeight: '600' },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: spacing.sm, gap: spacing.xs, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '88%', width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  grabber: { width: 40, height: 4, borderRadius: radius.pill, backgroundColor: colors.borderStrong, alignSelf: 'center', marginTop: spacing.sm },
  sheetBody: { padding: spacing.xl, paddingTop: spacing.lg, gap: spacing.md },
  look: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  slot: { position: 'absolute' },
  fill: { width: '100%', height: '100%' },
  picked: { borderWidth: stroke.thick, borderColor: colors.accent, borderRadius: radius.md, backgroundColor: colors.overlayLight },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  gridItem: { flexBasis: '47%', flexGrow: 1 },
  gridLetter: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  letter: { width: sizes.badge, height: sizes.badge, borderRadius: radius.pill, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  badges: { flexDirection: 'row', gap: spacing.sm },
  count: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  countPill: { backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: spacing.md, minHeight: 32 },
  dot: { width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.love },
});

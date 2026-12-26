import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { Badge, Button, TextLink, Txt, type IconName } from '@/components/ui';
import { shouldAutoStartTour, tourSteps, type TourStep } from '@/domain/tour';
import { t } from '@/i18n';
import { useFeature } from '@/store/account';
import { useNeedsConsent } from '@/store/consent';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, shadow, sizes, spacing, stroke } from '@/theme';

/** Tour auf Wunsch noch einmal zeigen (Profil → „Kurze Tour ansehen“). Nicht gespeichert. */
const useTourReplay = create<{ open: boolean }>(() => ({ open: false }));

export function replayTour() {
  useTourReplay.setState({ open: true });
}

const ICONS: Record<TourStep['tab'], IconName> = {
  index: 'shirt-outline',
  today: 'sparkles-outline',
  studio: 'body-outline',
  planner: 'calendar-outline',
  profile: 'person-outline',
};

const CARD_MAX = 420;
const POINTER = 14;

/**
 * Kleine Tour über der Reiter-Leiste: Die Leiste bleibt hell, der jeweilige Reiter wird umrandet,
 * die Karte darüber erklärt ihn in einem Satz. Liegt im Reiter-Layout über allen Reitern.
 */
export function AppTour() {
  const hydrated = useWardrobe((s) => s.hydrated);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const tourSeen = useWardrobe((s) => s.profile.tourSeen);
  const garmentCount = useWardrobe((s) => s.garments.length);
  const setProfile = useWardrobe((s) => s.setProfile);
  const consentOpen = useNeedsConsent();
  const replay = useTourReplay((s) => s.open);
  const hasStudio = useFeature('studio');
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);

  const auto = shouldAutoStartTour({ hydrated, consentOpen, wardrobeType, tourSeen, garmentCount });
  if (!auto && !replay) return null;

  const steps = tourSteps();
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const barHeight = sizes.tabBar + insets.bottom;
  const tabWidth = width / steps.length;
  const tabCenter = tabWidth * (index + 0.5);
  const cardWidth = Math.min(width - spacing.lg * 2, CARD_MAX);
  // Karte möglichst über dem Reiter, aber immer ganz im Bild.
  const cardLeft = Math.max(spacing.lg, Math.min(width - spacing.lg - cardWidth, tabCenter - cardWidth / 2));

  const finish = () => {
    setIndex(0);
    useTourReplay.setState({ open: false });
    if (!tourSeen) setProfile({ tourSeen: true });
  };

  return (
    <View testID="app-tour" style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      {/* Schleier über dem Inhalt; die Reiter-Leiste bleibt hell, ist aber während der Tour nicht tippbar. */}
      <Pressable accessible={false} style={[styles.scrim, { bottom: barHeight }]} />
      <Pressable accessible={false} style={[styles.barBlock, { height: barHeight }]} />
      <View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            left: tabWidth * index + spacing.xs,
            width: tabWidth - spacing.xs * 2,
            bottom: insets.bottom + spacing.xs,
            height: sizes.tabBar - spacing.xs * 2,
          },
        ]}
      />
      <View pointerEvents="none" style={[styles.pointer, { left: tabCenter - POINTER / 2, bottom: barHeight + spacing.sm - POINTER / 2 }]} />
      <View style={[styles.card, { left: cardLeft, width: cardWidth, bottom: barHeight + spacing.sm }]}>
        <View style={styles.head}>
          <View style={styles.icon}>
            <Ionicons name={ICONS[step.tab]} size={18} color={colors.highlight} />
          </View>
          <Txt variant="label" style={styles.count}>
            {t('{step} von {total}', { step: index + 1, total: steps.length })}
          </Txt>
          {step.plus && !hasStudio ? <Badge tone="highlight" label="Plus" /> : null}
        </View>
        <Txt variant="headline" testID="tour-title">
          {step.title}
        </Txt>
        <Txt muted>{step.text}</Txt>
        <View style={styles.actions}>
          {last ? (
            <View />
          ) : (
            <TextLink
              testID="tour-skip"
              accessibilityLabel={t('Tour überspringen')}
              label={t('Überspringen')}
              color={colors.textMuted}
              onPress={finish}
            />
          )}
          <Button testID="tour-next" small label={last ? t('Los geht’s') : t('Weiter')} onPress={last ? finish : () => setIndex(index + 1)} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: colors.overlay },
  barBlock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  ring: { position: 'absolute', borderRadius: radius.md, borderWidth: stroke.thick, borderColor: colors.highlight },
  pointer: { position: 'absolute', width: POINTER, height: POINTER, backgroundColor: colors.bg, transform: [{ rotate: '45deg' }] },
  card: { position: 'absolute', gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.bg, ...shadow.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: {
    width: sizes.iconCircle,
    height: sizes.iconCircle,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.highlightBg,
  },
  count: { flex: 1, color: colors.highlight },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginTop: spacing.xs },
});

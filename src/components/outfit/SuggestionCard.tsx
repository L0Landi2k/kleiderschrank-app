import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { AskFriendsButton } from '@/components/friends/Today';
import { Button, Chip, IconButton, Txt, type IconName } from '@/components/ui';
import { wearsPerWash } from '@/domain/laundry';
import { lessTargets, type LessTarget } from '@/domain/outfitEngine';
import type { DislikeReason, Garment, OutfitSuggestion } from '@/domain/types';
import { t } from '@/i18n';
import { dailyLookIncluded, useFeature } from '@/store/account';
import { useOccasions } from '@/store/wardrobe';
import { colors, iconSize, opacity, radius, spacing, tones } from '@/theme';

import { OutfitCollage } from './OutfitCollage';
import { TRY_ON_SETUP_HINT, TryOnPanel, useTryOnIdle, useTryOnShown } from './TryOnPanel';

export const DISLIKE_REASONS: { reason: DislikeReason; label: string }[] = [
  { reason: 'colors', label: t('Farben passen nicht') },
  { reason: 'style', label: t('Nicht mein Stil') },
  { reason: 'occasion', label: t('Passt nicht zum Anlass') },
  { reason: 'other', label: t('Anderer Grund') },
];

/** Karte eines Outfit-Vorschlags mit Collage, Begründungen und Aktionen. */
export function SuggestionCard({
  suggestion,
  garments,
  index,
  total,
  onNew,
  onNext,
  liked,
  worn,
  saved,
  planned,
  mode = 'today',
  dislikeOpen,
  whyOpen,
  tryOnHint,
  onPressGarment,
  onLike,
  onToggleDislike,
  onDislike,
  onToggleWhy,
  onLess,
  laundry = [],
  washNext = [],
  onLaundry,
  onWorn,
  onSave,
  onPlan,
  onStudio,
  onShare,
  onAskFriends,
}: {
  suggestion: OutfitSuggestion;
  /** Aufgelöste Teile in Anzeigereihenfolge. */
  garments: Garment[];
  index: number;
  /** Wie viele Vorschläge es gibt („2 von 6“). */
  total: number;
  /** Erste Karte: neue Vorschläge holen, ohne bis ans Ende zu scrollen. */
  onNew?: () => void;
  /** Zum nächsten Vorschlag springen; fehlt auf der letzten Karte. */
  onNext?: () => void;
  liked: boolean;
  worn: boolean;
  saved: boolean;
  /** Dieses Outfit ist für morgen geplant. */
  planned: boolean;
  /** „plan“: Ansicht „Morgen“ – Hauptaktion legt das Outfit für morgen fest statt „Heute tragen“. */
  mode?: 'today' | 'plan';
  dislikeOpen: boolean;
  /** „Warum dieser Vorschlag?“ aufgeklappt. */
  whyOpen?: boolean;
  /** Ohne eingerichtete Anprobe: Hinweis klein unter der Collage (nur bei einer Karte). */
  tryOnHint?: boolean;
  onPressGarment: (g: Garment) => void;
  onLike: () => void;
  onToggleDislike: () => void;
  onDislike: (reason: DislikeReason) => void;
  onToggleWhy?: () => void;
  /** „Weniger davon“: Teil, Farbkombi oder Stil im Stilprofil abwerten. */
  onLess?: (target: LessTarget) => void;
  /** Teile dieses Vorschlags, die vermutlich noch in der Wäsche sind (nur wenn der Schrank sonst nichts hergibt). */
  laundry?: string[];
  /** Nach dem Tragen: Teile, die ab morgen in der Wäsche sind, und wie oft sie seit der letzten getragen wurden. */
  washNext?: { id: string; wears: number }[];
  /** „Gerade in der Wäsche“: Teil fehlt ab sofort in den Vorschlägen. */
  onLaundry?: (g: Garment) => void;
  onWorn: () => void;
  onSave: () => void;
  /** Für morgen planen bzw. den Plan wieder entfernen. */
  onPlan: () => void;
  onStudio: () => void;
  /** Outfit als Karte teilen. */
  onShare?: () => void;
  /** „Freunde fragen“; fehlt, solange die Funktion aus ist. */
  onAskFriends?: () => void;
}) {
  const studioIncluded = useFeature('studio');
  const occasions = useOccasions();
  // Auf breiten Fenstern (Tablet/Web) flacher, damit die Collage nicht den Bildschirm füllt.
  const { width } = useWindowDimensions();
  // Ohne Anprobe (kein Schlüssel, kein fertiges Bild) bekommt die Collage die volle Breite.
  const tryOn = useTryOnShown(garments);
  const styling = { occasionRange: occasions.find((o) => o.id === suggestion.occasion)?.formality };
  const idle = useTryOnIdle(garments, styling);
  // Geteilt nur, wenn rechts wirklich etwas Angezogenes steht; sonst gehört die ganze Breite den Teilen.
  const split = tryOn && !idle;
  const splitAspect = width > 600 ? 1.6 : 1.15;
  const washable = garments.filter((g) => Number.isFinite(wearsPerWash(g)) && !laundry.includes(g.id));
  const inLaundry = garments.filter((g) => laundry.includes(g.id));
  const washing = washNext.flatMap(({ id, wears }) => {
    const name = garments.find((g) => g.id === id)?.name;
    // Bei Hosen und Strick den Grund nennen: erst nach mehrmals Tragen.
    return name ? [wears > 1 ? t('{name} ({count}× getragen)', { name, count: wears }) : name] : [];
  });
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <View testID={`suggestion-card-${index}`} style={styles.card}>
      {/* Links die Einzelteile, rechts das Outfit angezogen (virtuelle Anprobe). */}
      <View style={[styles.split, { aspectRatio: splitAspect }]}>
        <OutfitCollage
          garments={garments}
          onPressGarment={onPressGarment}
          aspect={null}
          layoutAspect={split ? splitAspect / 2 : splitAspect}
          style={styles.half}
          testID={`collage-${index}`}
        />
        {tryOn ? (
          <TryOnPanel
            garments={garments}
            styling={styling}
            idle={idle}
            testID={`tryon-${index}`}
            style={styles.half}
            autoStart={index === 0 && dailyLookIncluded()}
          />
        ) : null}
        {onAskFriends ? <AskFriendsButton testID={`ask-friends-${index}`} onPress={onAskFriends} style={split ? styles.askSplit : undefined} /> : null}
      </View>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Txt variant="headline" style={{ flex: 1 }} numberOfLines={2}>
            {suggestion.title}
          </Txt>
          <Pressable
            testID={`why-${index}`}
            accessibilityRole="button"
            accessibilityLabel={`${t('Passt zu {score} %', { score: suggestion.score })}. ${t('Warum dieser Vorschlag?')}`}
            accessibilityState={{ expanded: !!whyOpen }}
            disabled={!onToggleWhy}
            hitSlop={12}
            onPress={onToggleWhy}
            style={({ pressed }) => [styles.match, pressed && { opacity: opacity.pressed }]}>
            <Txt variant="small" style={styles.matchText}>
              {t('Passt zu {score} %', { score: suggestion.score })}
            </Txt>
            {onToggleWhy ? <Ionicons name={whyOpen ? 'chevron-up' : 'information-circle-outline'} size={iconSize.sm} color={tones.today.ink} /> : null}
          </Pressable>
        </View>
        <View style={styles.reasonsRow}>
          <Txt variant="small" muted numberOfLines={2} style={{ flex: 1 }}>
            {suggestion.reasons[0]}
          </Txt>
          {total > 1 ? (
            <Pressable
              testID={`next-${index}`}
              accessibilityRole="button"
              accessibilityLabel={onNext ? t('Nächster Vorschlag') : t('{step} von {total}', { step: index + 1, total })}
              disabled={!onNext}
              hitSlop={12}
              onPress={onNext}
              style={({ pressed }) => [styles.next, pressed && { opacity: opacity.pressed }]}>
              <Txt variant="caption">{t('{step} von {total}', { step: index + 1, total })}</Txt>
              {onNext ? <Ionicons name="arrow-down" size={iconSize.sm} color={colors.text} /> : null}
            </Pressable>
          ) : null}
        </View>
        {whyOpen && onLess ? <WhyPanel suggestion={suggestion} garments={garments} index={index} onLess={onLess} /> : null}

        <View style={styles.actions}>
          {mode === 'plan' ? (
            <Button
              testID={`plan-main-${index}`}
              label={planned ? t('Für morgen festgelegt') : t('Für morgen festlegen')}
              icon={planned ? 'checkmark-circle' : 'calendar-outline'}
              variant={planned ? 'secondary' : 'primary'}
              small
              onPress={onPlan}
              style={styles.worn}
            />
          ) : (
            <Button
              testID={`worn-${index}`}
              label={worn ? t('Getragen') : t('Heute tragen')}
              icon={worn ? 'checkmark-circle' : undefined}
              variant={worn ? 'secondary' : 'primary'}
              disabled={worn}
              small
              onPress={onWorn}
              style={[styles.worn, worn ? { opacity: 1 } : undefined]}
            />
          )}
          <IconButton
            testID={`like-${index}`}
            icon={liked ? 'thumbs-up' : 'thumbs-up-outline'}
            size={20}
            label={liked ? t('Gefällt mir (gespeichert)') : t('Gefällt mir')}
            active={liked}
            filled
            onPress={onLike}
          />
          <IconButton
            testID={`dislike-${index}`}
            icon={dislikeOpen ? 'thumbs-down' : 'thumbs-down-outline'}
            size={20}
            label={t('Gefällt mir nicht')}
            active={dislikeOpen}
            filled
            onPress={onToggleDislike}
          />
        </View>
        <View style={styles.actions}>
          <Button
            testID={`save-${index}`}
            small
            variant="secondary"
            icon={saved ? 'bookmark' : 'bookmark-outline'}
            label={saved ? t('Gemerkt') : t('Merken')}
            onPress={onSave}
            style={styles.half2}
          />
          <Button testID={`more-${index}`} small variant="secondary" icon={moreOpen ? 'chevron-up' : 'ellipsis-horizontal'} label={t('Mehr Optionen')} onPress={() => setMoreOpen(!moreOpen)} style={styles.half2} />
        </View>
        {moreOpen ? (
          <View style={styles.more} testID={`more-panel-${index}`}>
            {mode === 'plan' ? null : (
              <MoreRow testID={`plan-${index}`} icon={planned ? 'checkmark' : 'calendar-outline'} label={planned ? t('Nicht mehr für morgen') : t('Für morgen festlegen')} onPress={onPlan} />
            )}
            {studioIncluded ? <MoreRow testID={`studio-${index}`} icon="body-outline" label={t('Im Studio ändern')} onPress={onStudio} /> : null}
            {onShare ? <MoreRow testID={`share-${index}`} icon="share-outline" label={t('Outfit teilen')} onPress={onShare} /> : null}
            {onNew ? <MoreRow testID="reshuffle-top" icon="shuffle" label={t('Neue Vorschläge')} onPress={onNew} /> : null}
          </View>
        ) : null}

        {planned && mode !== 'plan' ? (
          <View style={styles.note} testID={`planned-note-${index}`}>
            <Ionicons name="calendar-outline" size={13} color={colors.highlight} />
            <Txt variant="caption" style={{ flex: 1, color: colors.highlight }} numberOfLines={1}>
              {t('Für morgen geplant – wartet morgen oben auf „Heute“.')}
            </Txt>
          </View>
        ) : null}

        {worn && washing.length ? (
          <View style={styles.note} testID={`wash-note-${index}`}>
            <Ionicons name="water-outline" size={13} color={colors.textMuted} />
            <Txt variant="caption" style={{ flex: 1 }}>
              {t('Ab morgen in der Wäsche: {names}', { names: washing.join(', ') })}
            </Txt>
          </View>
        ) : null}

        {inLaundry.length ? (
          <View style={styles.note} testID={`laundry-note-${index}`}>
            <Ionicons name="water-outline" size={13} color={colors.textMuted} />
            <Txt variant="caption" style={{ flex: 1 }}>
              {t('Vielleicht noch in der Wäsche: {names}', { names: inLaundry.map((g) => g.name).join(', ') })}
            </Txt>
          </View>
        ) : null}

        {dislikeOpen ? (
          <View style={styles.dislikeBox} testID={`dislike-reasons-${index}`}>
            <Txt variant="label">{t('Was passt nicht?')}</Txt>
            <View style={styles.reasonChips}>
              {DISLIKE_REASONS.map((r) => (
                <Chip
                  key={r.reason}
                  testID={`dislike-${index}-${r.reason}`}
                  label={r.label}
                  onPress={() => onDislike(r.reason)}
                />
              ))}
            </View>
            {onLaundry && washable.length ? (
              <>
                <Txt variant="label" style={styles.whyLabel}>
                  {t('Gerade in der Wäsche?')}
                </Txt>
                <View style={styles.reasonChips}>
                  {washable.map((g) => (
                    <Chip
                      key={g.id}
                      testID={`laundry-${index}-${g.id}`}
                      icon="water-outline"
                      label={g.subcategory || g.name}
                      accessibilityLabel={t('„{name}“ ist in der Wäsche', { name: g.name })}
                      onPress={() => onLaundry(g)}
                    />
                  ))}
                </View>
              </>
            ) : null}
          </View>
        ) : null}

        {!tryOn && tryOnHint ? (
          <View style={styles.note} testID="tryon-hint">
            <Ionicons name="body-outline" size={13} color={colors.textFaint} />
            <Txt variant="caption" style={{ flex: 1, color: colors.textFaint }}>
              {TRY_ON_SETUP_HINT}
            </Txt>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xxl + spacing.sm,
    backgroundColor: colors.bg,
  },
  split: { flexDirection: 'row', gap: 3, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.tile },
  half: { flex: 1, width: 'auto', height: '100%' },
  // Rechts steht das angezogene Outfit mit eigenen Knöpfen: „Freunde fragen“ wandert auf die Seite der Einzelteile.
  askSplit: { right: undefined, left: spacing.sm, bottom: spacing.sm, maxWidth: '47%' },
  half2: { flex: 1, minWidth: 0, paddingHorizontal: spacing.sm },
  match: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, backgroundColor: tones.today.bg },
  matchText: { fontWeight: '600', color: tones.today.ink },
  next: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  more: { paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  body: { paddingTop: spacing.md, gap: spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reasonsRow: { marginTop: -spacing.sm, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs, minHeight: 24 },
  whyBox: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  whyLabel: { marginTop: spacing.xs },
  whyList: { gap: spacing.xs },
  whyRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  whyIcon: { marginTop: 2 },
  // Hauptaktion füllt die Zeile, die Icon-Knöpfe sind gleich groß.
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  worn: { flex: 1, minWidth: 0, paddingHorizontal: spacing.sm, marginRight: spacing.xs },
  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: -spacing.xs },
  dislikeBox: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

function MoreRow({ icon, label, testID, onPress }: { icon: IconName; label: string; testID: string; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.moreRow, pressed && { opacity: opacity.pressed }]}>
      <Ionicons name={icon} size={iconSize.md} color={colors.text} />
      <Txt variant="body">{label}</Txt>
    </Pressable>
  );
}

/**
 * „Warum dieser Vorschlag?“: alle Gründe, was die App dafür von ihr gelernt hat, und „Weniger davon“.
 * Aufgeklappt in der Karte (kein eigener Bildschirm), damit der Zusammenhang bleibt.
 */
function WhyPanel({
  suggestion,
  garments,
  index,
  onLess,
}: {
  suggestion: OutfitSuggestion;
  garments: Garment[];
  index: number;
  onLess: (target: LessTarget) => void;
}) {
  const why = (suggestion.why ?? suggestion.reasons).slice(0, 6);
  const learned = suggestion.learned ?? [];
  const less = lessTargets(garments);
  // Schon abgewertete Ziele bleiben sichtbar markiert (ein zweites Tippen zählt nicht doppelt).
  const [done, setDone] = useState<string[]>([]);
  return (
    <View style={styles.whyBox} testID={`why-panel-${index}`}>
      <Txt variant="label">{t('Warum dieser Vorschlag?')}</Txt>
      <View style={styles.whyList}>
        {why.map((r) => (
          <View key={r} style={styles.whyRow}>
            <Ionicons name="checkmark" size={14} color={colors.textMuted} style={styles.whyIcon} />
            <Txt variant="small" style={{ flex: 1 }}>
              {r}
            </Txt>
          </View>
        ))}
      </View>
      <Txt variant="label" style={styles.whyLabel}>
        {t('Von dir gelernt')}
      </Txt>
      {learned.length ? (
        <View style={styles.whyList} testID={`why-learned-${index}`}>
          {learned.map((r) => (
            <View key={r} style={styles.whyRow}>
              <Ionicons name="sparkles" size={13} color={colors.highlight} style={styles.whyIcon} />
              <Txt variant="small" style={{ flex: 1 }}>
                {r}
              </Txt>
            </View>
          ))}
        </View>
      ) : (
        <Txt variant="small" muted>
          {t('Noch nichts Bestimmtes. Je öfter du „Heute tragen“, Daumen oder Speichern nutzt, desto persönlicher werden die Vorschläge.')}
        </Txt>
      )}
      {less.length ? (
        <>
          <Txt variant="label" style={styles.whyLabel}>
            {t('Weniger davon')}
          </Txt>
          <View style={styles.reasonChips}>
            {less.map((x) => {
              const id = `${x.kind}:${x.key}`;
              const isDone = done.includes(id);
              return (
                <Chip
                  key={id}
                  testID={`less-${index}-${x.kind}-${x.key}`}
                  label={x.label}
                  accessibilityLabel={x.a11y}
                  icon={isDone ? 'checkmark' : 'remove'}
                  selected={isDone}
                  onPress={() => {
                    if (isDone) return;
                    onLess(x);
                    setDone((d) => [...d, id]);
                  }}
                />
              );
            })}
          </View>
          {done.length ? (
            <Txt variant="caption" testID={`less-done-${index}`}>
              {t('Verstanden. Ab den nächsten Vorschlägen siehst du davon weniger.')}
            </Txt>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/** Die obersten Vorschläge werden sofort angezogen, der Rest auf Tippen (jede Anprobe kostet). */

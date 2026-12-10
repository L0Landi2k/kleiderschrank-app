import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { TopBar } from '@/components/market/parts';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { shareText } from '@/components/share/shareText';
import { Button, EmptyState, Notice, Screen, ToggleRow, Txt, type IconName } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { outfitKey } from '@/domain/outfitEngine';
import { DEFAULT_POLL_QUESTION, OPTION_LETTERS, POLL, REFERRAL, pollShareText, publicPollTitles } from '@/domain/polls';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { createPoll, errorText, fetchReferral, usePolls, usePollsEnabled } from '@/services/polls';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, fontWeight, iconSize, MAX_CONTENT_WIDTH, opacity, radius, shadow, sizes, spacing, stroke, TILE_ASPECT } from '@/theme';

/** Vorschlag aus „Heute“ (per Route übergeben): Teil-IDs und Titel. */
export interface PollCandidateParam {
  ids: string[];
  title?: string;
}

interface Candidate {
  key: string;
  title: string;
  garments: Garment[];
  source: 'today' | 'saved';
}

/** Route-Parameter `candidates` (JSON) lesen; Unbekanntes fällt weg. */
function parseCandidates(raw: unknown): PollCandidateParam[] {
  if (typeof raw !== 'string' || raw.length > 4000) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((c): c is PollCandidateParam => !!c && Array.isArray((c as PollCandidateParam).ids))
      .map((c) => ({ ids: c.ids.filter((id) => typeof id === 'string').slice(0, POLL.maxSlotsPerOption), title: typeof c.title === 'string' ? c.title : undefined }));
  } catch {
    return [];
  }
}

/** Route für „Freundinnen fragen“ öffnen (aus dem Teilen-Blatt oder dem Tagebuch). */
export function openPollCreator(candidates: PollCandidateParam[] = []) {
  router.push({ pathname: '/poll/new', params: candidates.length ? { candidates: JSON.stringify(candidates.slice(0, 6)) } : {} } as never);
}

type Step = 'pick' | 'consent' | 'done';

/**
 * „Freundinnen fragen“: 2–4 Outfits wählen, Frage formulieren, bewusst zustimmen, dann den Link selbst
 * teilen. Nichts verlässt das Handy ohne „Link erstellen“, nichts wird ohne „Link teilen“ verschickt.
 */
export function PollCreateScreen() {
  const enabled = usePollsEnabled();
  const params = useLocalSearchParams<{ candidates?: string }>();
  const garments = useActiveGarments();
  const outfits = useWardrobe((s) => s.outfits);
  const code = usePolls((s) => s.code);

  const byId = new Map(garments.map((g) => [g.id, g]));
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  const add = (ids: string[], title: string | undefined, source: Candidate['source']) => {
    const items = ids.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
    if (items.length !== ids.length || !items.length) return;
    const key = outfitKey(ids);
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ key, title: title?.trim() || '', garments: items, source });
  };
  const passed = parseCandidates(params.candidates);
  for (const c of passed) add(c.ids, c.title, 'today');
  for (const o of outfits) add(o.garmentIds, o.name, 'saved');

  const [selected, setSelected] = useState<string[]>(() => (passed[0] ? [outfitKey(passed[0].ids)] : []));
  const [question, setQuestion] = useState('');
  const [step, setStep] = useState<Step>('pick');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [created, setCreated] = useState<{ id: string; url: string } | null>(null);
  const [shared, setShared] = useState<'shared' | 'copied' | null>(null);
  /** Einladungscode an die Nachricht hängen – nur wenn die Nutzerin das ausdrücklich möchte. */
  const [withCode, setWithCode] = useState(false);

  useEffect(() => {
    if (enabled && !usePolls.getState().code) void fetchReferral().catch(() => undefined);
  }, [enabled]);

  const chosen = selected.map((k) => candidates.find((c) => c.key === k)).filter((c): c is Candidate => !!c);
  const full = chosen.length >= POLL.maxOptions;
  const finalQuestion = question.trim() || DEFAULT_POLL_QUESTION;
  // Titel genau so, wie sie auf der Seite stehen (gleiche Regel wie auf dem Server).
  const titles = publicPollTitles(chosen.map((c) => c.title));
  const message = created ? pollShareText({ question: finalQuestion, url: created.url, code, withCode }) : '';

  const toggle = (key: string) => {
    setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : s.length >= POLL.maxOptions ? s : [...s, key]));
  };

  const create = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const res = await createPoll({
        question: finalQuestion,
        options: titles.map((title, i) => ({ title, garments: chosen[i].garments })),
      });
      setCreated(res);
      setStep('done');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    if (!created) return;
    setShared(await shareText(message));
  };

  if (!enabled) {
    return (
      <Screen>
        <TopBar title={t('Freundinnen fragen')} testID="poll-new" />
        <EmptyState icon="people-outline" title={t('Noch nicht verfügbar')} text={t('Abstimmungen mit Freundinnen kommen bald.')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar title={t('Freundinnen fragen')} testID="poll-new" />
      <ScrollView contentContainerStyle={styles.content} testID="poll-new-scroll" keyboardShouldPersistTaps="handled">
        {step === 'pick' ? (
          <>
            <View style={styles.intro}>
              <Txt variant="headline">{t('Welches Outfit soll es werden?')}</Txt>
              <Txt variant="body" muted>
                {t('Wähle {min} bis {max} Outfits. Deine Freundinnen tippen auf ihren Favoriten – ohne App.', { min: POLL.minOptions, max: POLL.maxOptions })}
              </Txt>
            </View>
            {candidates.length < POLL.minOptions ? (
              <Notice
                icon="bookmark-outline"
                text={t('Dafür brauchst du mindestens zwei Outfits. Merke dir Vorschläge mit dem Lesezeichen oder stelle eigene im Studio zusammen.')}
              />
            ) : null}
            <CandidateGroup title={t('Heute vorgeschlagen')} items={candidates.filter((c) => c.source === 'today')} selected={selected} full={full} onToggle={toggle} />
            <CandidateGroup title={t('Gespeicherte Outfits')} items={candidates.filter((c) => c.source === 'saved')} selected={selected} full={full} onToggle={toggle} />
            <View style={styles.field}>
              <Txt variant="label">{t('Deine Frage (optional)')}</Txt>
              <TextField
                testID="poll-question"
                accessibilityLabel={t('Frage an deine Freundinnen')}
                value={question}
                onChangeText={setQuestion}
                placeholder={DEFAULT_POLL_QUESTION}
                maxLength={POLL.maxQuestion}
              />
            </View>
          </>
        ) : null}

        {step === 'consent' ? (
          <View style={styles.consent} testID="poll-consent">
            <Txt variant="label" style={styles.kicker}>
              {t('Kurz bevor es losgeht')}
            </Txt>
            <Txt variant="headline">{finalQuestion}</Txt>
            <View style={styles.previewRow}>
              {chosen.map((c, i) => (
                <View key={c.key} style={styles.previewTile} testID={`poll-consent-option-${i}`}>
                  <View>
                    <OutfitCollage garments={c.garments} aspect={TILE_ASPECT} style={styles.collage} />
                    <LetterBadge letter={OPTION_LETTERS[i]} />
                  </View>
                  <Txt variant="caption" numberOfLines={2} style={styles.previewTitle}>
                    {titles[i]}
                  </Txt>
                </View>
              ))}
            </View>
            {titles.some((t, i) => chosen[i].title.trim() && t !== chosen[i].title.trim()) ? (
              <Txt variant="caption" testID="poll-titles-hint">
                {t('Einige Outfits heißen gleich. Damit niemand durcheinanderkommt, stehen sie als Outfit {letters} auf der Seite.', {
                  letters: titles.map((_, i) => OPTION_LETTERS[i]).join(', '),
                })}
              </Txt>
            ) : null}
            <View style={styles.points}>
              <Point icon="link-outline" title={t('Ein Link für deine Freundinnen')} text={t('Wer den Link hat, sieht diese Outfits und kann abstimmen – ohne App und ohne Anmeldung.')} />
              <Point icon="shirt-outline" title={t('Nur deine Teile')} text={t('Freigestellt auf hellem Grund. Kein Foto von dir, keine Preise, kein Name.')} />
              <Point icon="time-outline" title={t('Nach 7 Tagen gelöscht')} text={t('Bilder und Stimmen verschwinden automatisch. Löschen kannst du jederzeit vorher.')} />
            </View>
          </View>
        ) : null}

        {step === 'done' && created ? (
          <View style={styles.done} testID="poll-done">
            <View style={styles.doneMark}>
              <Ionicons name="checkmark" size={iconSize.lg} color={colors.like} />
            </View>
            <Txt variant="headline" center>
              {t('Deine Abstimmung ist bereit')}
            </Txt>
            <Txt variant="body" muted center>
              {t('Schick den Link an deine Freundinnen. Das Ergebnis siehst du hier in der App.')}
            </Txt>
            <View style={styles.messageBox} testID="poll-message">
              <Txt variant="label" style={styles.messageLabel}>
                {t('Diese Nachricht wird geteilt')}
              </Txt>
              <Txt variant="small" selectable testID="poll-message-text">
                {message}
              </Txt>
            </View>
            {code ? (
              <View style={styles.codeToggle}>
                <ToggleRow
                  testID="poll-with-code"
                  label={t('Einladungscode anhängen')}
                  hint={t('Wer die App mit deinem Code ausprobiert, bekommt {count} Anproben extra – du auch.', { count: REFERRAL.bonusTryOns })}
                  value={withCode}
                  onChange={(v) => {
                    setWithCode(v);
                    setShared(null);
                  }}
                />
              </View>
            ) : null}
            <Txt variant="caption" center>
              {t('Läuft {days} Tage. Später findest du sie im Tagebuch unter „Abstimmungen“.', { days: POLL.ttlDays })}
            </Txt>
          </View>
        ) : null}

        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
      </ScrollView>

      <View style={styles.footer}>
        {step === 'pick' ? (
          <>
            <Txt variant="caption" center testID="poll-count">
              {chosen.length < POLL.minOptions
                ? t('{count} von mindestens {min} gewählt', { count: chosen.length, min: POLL.minOptions })
                : full
                  ? t('{count} gewählt – mehr geht nicht', { count: chosen.length })
                  : t('{count} gewählt', { count: chosen.length })}
            </Txt>
            <Button testID="poll-next" label={t('Weiter')} icon="arrow-forward" disabled={chosen.length < POLL.minOptions} onPress={() => setStep('consent')} />
          </>
        ) : null}
        {step === 'consent' ? (
          <>
            <Button testID="poll-create" label={t('Link erstellen')} icon="link-outline" loading={busy} onPress={() => void create()} />
            <Button testID="poll-back" label={t('Zurück')} variant="ghost" onPress={() => setStep('pick')} />
            <Txt variant="caption" center>
              {t('Verschickt wird erst, wenn du danach auf „Link teilen“ tippst.')}
            </Txt>
          </>
        ) : null}
        {step === 'done' && created ? (
          <>
            <Button
              testID="poll-share"
              label={shared === 'copied' ? t('Link kopiert') : shared === 'shared' ? t('Geteilt') : t('Link teilen')}
              icon={shared ? 'checkmark' : 'share-outline'}
              onPress={() => void share()}
            />
            <Button testID="poll-open-result" label={t('Zum Ergebnis')} variant="secondary" onPress={() => router.replace(`/poll/${created.id}` as never)} />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

function CandidateGroup({
  title,
  items,
  selected,
  full,
  onToggle,
}: {
  title: string;
  items: Candidate[];
  selected: string[];
  full: boolean;
  onToggle: (key: string) => void;
}) {
  if (!items.length) return null;
  return (
    <View style={styles.group}>
      <Txt variant="label">{title}</Txt>
      <View style={styles.grid}>
        {items.map((c) => {
          const index = selected.indexOf(c.key);
          const on = index >= 0;
          const blocked = full && !on;
          const name = c.title || t('Outfit mit {count} Teilen', { count: c.garments.length });
          return (
            <Pressable
              key={c.key}
              testID={`poll-candidate-${c.key}`}
              accessibilityRole="checkbox"
              accessibilityLabel={on ? t('{name}, als {letter} gewählt', { name, letter: OPTION_LETTERS[index] }) : t('{name} auswählen', { name })}
              accessibilityState={{ checked: on, disabled: blocked }}
              disabled={blocked}
              onPress={() => onToggle(c.key)}
              style={({ pressed }) => [styles.candidate, pressed && styles.pressed, blocked && styles.blocked]}>
              <View style={[styles.tileFrame, on && styles.tileFrameOn]}>
                <OutfitCollage garments={c.garments} aspect={TILE_ASPECT} style={styles.collage} />
                {on ? <LetterBadge letter={OPTION_LETTERS[index]} dark /> : <View style={styles.emptyCheck} />}
              </View>
              <Txt variant="small" numberOfLines={1} style={styles.candidateName}>
                {name}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function LetterBadge({ letter, dark }: { letter: string; dark?: boolean }) {
  return (
    <View style={[styles.letter, dark && styles.letterDark]}>
      <Txt variant="button" style={dark ? styles.letterDarkText : undefined}>
        {letter}
      </Txt>
    </View>
  );
}

function Point({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.pointIcon}>
        <Ionicons name={icon} size={iconSize.sm} color={colors.highlight} />
      </View>
      <View style={styles.pointText}>
        <Txt variant="button">{title}</Txt>
        <Txt variant="small" muted>
          {text}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxl, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  intro: { gap: spacing.sm },
  group: { gap: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  candidate: { width: '47%', flexGrow: 1, maxWidth: '50%' },
  pressed: { opacity: opacity.pressed },
  blocked: { opacity: opacity.disabled },
  tileFrame: { borderRadius: radius.md, overflow: 'hidden', borderWidth: stroke.thick, borderColor: 'transparent' },
  tileFrameOn: { borderColor: colors.accent },
  collage: { borderRadius: radius.sm },
  candidateName: { marginTop: spacing.xs, fontWeight: fontWeight.semibold },
  emptyCheck: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: sizes.badge,
    height: sizes.badge,
    borderRadius: radius.pill,
    borderWidth: stroke.thin,
    borderColor: colors.borderStrong,
    backgroundColor: colors.overlayLight,
  },
  letter: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: sizes.badge,
    height: sizes.badge,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    ...shadow.sm,
  },
  letterDark: { backgroundColor: colors.accent },
  letterDarkText: { color: colors.onAccent },
  field: { gap: spacing.xs },
  consent: { gap: spacing.lg },
  kicker: { color: colors.highlight },
  previewRow: { flexDirection: 'row', gap: spacing.sm },
  previewTile: { flex: 1, maxWidth: sizes.previewTile, gap: spacing.xs },
  previewTitle: { color: colors.text },
  points: { gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  point: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  pointIcon: { width: sizes.iconCircle, height: sizes.iconCircle, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.highlightBg },
  pointText: { flex: 1, gap: spacing.xxs },
  done: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xl },
  doneMark: { width: sizes.mark, height: sizes.mark, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.likeBg },
  messageBox: { alignSelf: 'stretch', marginTop: spacing.sm, padding: spacing.md, gap: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface },
  messageLabel: { color: colors.textMuted },
  codeToggle: { alignSelf: 'stretch' },
  footer: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  flush: { marginHorizontal: 0 },
});

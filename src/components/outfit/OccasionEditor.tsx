import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Chip, Divider, EmptyState, IconButton, Screen, ToggleRow, Txt, type IconName } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { ChipGroup, Field, Segmented, TextField } from '@/components/wardrobe/fields';
import { FORMALITY_LABEL } from '@/components/wardrobe/GarmentForm';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { BAG_SIZE_LABEL, OCCASION_INFO } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { guessOccasion, looksOneOff, nameFromText, OCCASION_NAME_MAX, OCCASION_TEXT_MAX, shiftFormality } from '@/domain/occasionRead';
import { EXCLUDE_PRESETS, OCCASION_ICONS, PREFER_PRESETS, isDarkShoe, isExcluded, isMuted, matchesOccasion, normalizeTerm, ONCE_DAYS, resolveOccasion } from '@/domain/occasions';
import { suggestOutfits } from '@/domain/outfitEngine';
import { wearableNow } from '@/domain/seasonSwap';
import { BAG_SIZES, OCCASIONS, type BagSize, type CustomOccasion, type CustomOccasionId, type Garment, type Occasion } from '@/domain/types';
import { t as tr, tp } from '@/i18n';
import { readOccasion } from '@/services/ai/readOccasion';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { OutfitCollage } from './OutfitCollage';

type Draft = Omit<CustomOccasion, 'id' | 'createdAt'>;

const EMPTY: Draft = { label: '', hint: '', icon: OCCASION_ICONS[0], formality: [2, 3], formal: false, includes: ['casual'], excludeTerms: [], preferTerms: [], bagSizes: [], muted: false };

const FORMALITY_OPTIONS = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));
const INCLUDE_OPTIONS = OCCASIONS.map((o) => ({ value: o, label: OCCASION_INFO[o].label }));
const BAG_OPTIONS = BAG_SIZES.map((b) => ({ value: b, label: BAG_SIZE_LABEL[b] }));

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

const sameTerm = (a: string, b: string) => normalizeTerm(a) === normalizeTerm(b);

/** Begriffsliste mit Schnellauswahl und freier Eingabe (Ausschlüsse, Wünsche). */
function TermField({
  label,
  hint,
  value,
  presets,
  placeholder,
  testIDPrefix,
  onChange,
}: {
  label: string;
  hint: string;
  value: string[];
  presets: readonly string[];
  placeholder: string;
  testIDPrefix: string;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const has = (t: string) => value.some((v) => sameTerm(v, t));
  const add = () => {
    const t = draft.trim();
    if (t && !has(t)) onChange([...value, t]);
    setDraft('');
  };
  const custom = value.filter((v) => !presets.some((p) => sameTerm(p, v)));
  return (
    <Field label={label} hint={hint}>
      <View style={styles.chips}>
        {presets.map((p) => (
          <Chip
            key={p}
            testID={`${testIDPrefix}-${normalizeTerm(p)}`}
            label={p}
            selected={has(p)}
            onPress={() => onChange(has(p) ? value.filter((v) => !sameTerm(v, p)) : [...value, p])}
          />
        ))}
        {custom.map((t) => (
          <Chip key={t} testID={`${testIDPrefix}-custom-${normalizeTerm(t)}`} label={t} icon="close" selected onPress={() => onChange(value.filter((v) => v !== t))} />
        ))}
      </View>
      <TextField
        testID={`${testIDPrefix}-input`}
        accessibilityLabel={tr('{label}: eigenen Begriff hinzufügen', { label })}
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={add}
        submitBehavior="submit"
        placeholder={placeholder}
        autoCapitalize="none"
        returnKeyType="done"
        right={
          draft.trim() ? (
            <Pressable testID={`${testIDPrefix}-add`} accessibilityRole="button" accessibilityLabel={tr('Begriff hinzufügen')} hitSlop={10} onPress={add}>
              <Ionicons name="add-circle-outline" size={22} color={colors.text} />
            </Pressable>
          ) : null
        }
      />
    </Field>
  );
}

/** Höchstens drei Beispiel-Looks aus dem eigenen Schrank. */
const EXAMPLES = 3;

/** Eigenen Anlass anlegen oder bearbeiten: beschreiben, Beispiele ansehen, speichern. Die Regler liegen unter „Feineinstellung“ – mit denselben Angaben, die eingebaute Anlässe haben. */
export function OccasionEditor({ id, fromToday }: { id: string | undefined; /** Von „Heute“ geöffnet: nach dem Speichern dort gleich auswählen. */ fromToday?: boolean }) {
  const router = useRouter();
  const hydrated = useWardrobe((s) => s.hydrated);
  const existing = useWardrobe((s) => s.customOccasions.find((o) => o.id === id));
  const garments = useActiveGarments();
  const prefs = useWardrobe((s) => s.prefs);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const isNew = !id || id === 'new';
  const [busy, setBusy] = useState(false);
  /** Neuer Anlass: Beispiele erst nach der Beschreibung. */
  const [read, setRead] = useState<'ai' | 'words' | 'none' | null>(null);
  const [fine, setFine] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Bestehenden Anlass übernehmen, sobald der Speicher geladen ist.
  const value: Draft = draft ?? (existing ? { ...EMPTY, ...existing } : EMPTY);
  const set = (patch: Partial<Draft>) => setDraft({ ...value, ...patch });

  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/today'));

  if (!isNew && hydrated && !existing) {
    return (
      <Screen>
        <View style={styles.topBar}>
          <IconButton testID="occasion-back" icon="chevron-back" size={26} label={tr('Zurück')} onPress={back} style={styles.iconBtn} />
        </View>
        <EmptyState icon="pricetags-outline" title={tr('Anlass nicht gefunden')} text={tr('Vielleicht wurde er gelöscht.')} />
      </Screen>
    );
  }

  const [lo, hi] = [Math.min(...value.formality), Math.max(...value.formality)];
  const preview = resolveOccasion('custom_preview', [{ ...value, id: 'custom_preview', createdAt: 0, formality: [lo, hi] }]);
  const tagged = garments.filter((g) => (existing ? g.occasions.includes(existing.id) : false) || matchesOccasion(g, preview));
  const fitting = tagged.filter((g) => !isExcluded(g, preview) && (!preview.muted || isMuted(g)));
  const text = value.hint?.trim() ?? '';
  const canSave = !busy && (value.label.trim().length > 0 || text.length > 0);
  const showResult = !isNew || read !== null;

  // Beispiele rechnet die Engine auf dem Gerät, dieselben Regeln wie auf „Heute“.
  const pool = wearableNow(forWardrobe(garments, wardrobeType));
  const byId = new Map(pool.map((g) => [g.id, g]));
  const examples = showResult
    ? suggestOutfits(pool, prefs, { occasion: preview, count: EXAMPLES, bagMode: wardrobeType === 'men' ? 'optional' : 'preferred' }).map((s) => ({
        key: s.key,
        items: s.garmentIds.map((g) => byId.get(g)).filter((g): g is Garment => !!g),
      }))
    : [];
  // Ehrlich sein, wenn der Schrank den Anlass nicht hergibt.
  const off = (items: Garment[]) => {
    const core = items.filter((g) => ['tops', 'bottoms', 'dresses', 'shoes'].includes(g.category));
    const mean = core.reduce((a, g) => a + g.formality, 0) / (core.length || 1);
    return mean < lo - 0.75 || mean > hi + 0.75 || (!!preview.muted && core.some((g) => !isMuted(g)));
  };
  const poorFit = showResult && (examples.length === 0 || examples.every((e) => off(e.items)));
  const noDarkShoes = !!preview.muted && examples.length > 0 && !examples.some((e) => e.items.some(isDarkShoe));
  const looser = shiftFormality([lo, hi], -1);
  const smarter = shiftFormality([lo, hi], 1);
  const facts = [
    lo === hi ? FORMALITY_LABEL[lo] : tr('{from} bis {to}', { from: FORMALITY_LABEL[lo], to: FORMALITY_LABEL[hi] }),
    value.muted ? tr('gedeckte Farben') : '',
    value.excludeTerms.length ? tr('ohne {terms}', { terms: value.excludeTerms.slice(0, 3).join(', ') }) : '',
  ].filter(Boolean);

  const describe = async () => {
    if (!text || busy) return;
    setBusy(true);
    const result = await readOccasion(text);
    setBusy(false);
    setRead(result.source);
    // Beim Bearbeiten bleibt der gewählte Name, nur die Regeln ändern sich.
    setDraft({ ...value, ...result.rules, label: isNew ? result.rules.label : value.label, once: isNew ? looksOneOff(text) : value.once, hint: value.hint });
  };

  const save = () => {
    if (!canSave) return;
    const saved = useWardrobe.getState().saveOccasion({
      ...value,
      id: existing?.id,
      // Ohne „Outfits zeigen“ gespeichert: Die Wortliste versteht den Text trotzdem.
      ...(isNew && read === null && !fine ? { ...guessOccasion(text).rules, once: looksOneOff(text) } : {}),
      label: value.label.trim() || nameFromText(text),
      hint: value.hint?.trim() || undefined,
      ...(isNew && read === null && !fine ? {} : { formality: [lo, hi] as [number, number] }),
    });
    if (fromToday) router.dismissTo({ pathname: '/(tabs)/today', params: { occasion: saved.id } });
    else back();
  };

  const remove = async () => {
    if (!existing) return;
    const ok = await confirmAction(
      tr('Anlass löschen?'),
      tr('„{label}“ wird entfernt. Deine Teile bleiben unverändert im Schrank.', { label: existing.label }),
      tr('Löschen'),
    );
    if (!ok) return;
    useWardrobe.getState().removeOccasion(existing.id as CustomOccasionId);
    back();
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.topBar}>
        <IconButton testID="occasion-back" icon="close" size={26} label={tr('Abbrechen')} onPress={back} style={styles.iconBtn} />
        <Txt variant="label" style={{ flex: 1, textAlign: 'center' }}>
          {isNew ? tr('Eigener Anlass') : tr('Anlass bearbeiten')}
        </Txt>
        <View style={styles.iconBtn} />
      </View>
      <KeyboardScroll
        testID="occasion-scroll"
        contentContainerStyle={styles.content}
        footer={
          <View style={styles.footer}>
            <View style={styles.footerRow}>
              <Txt variant="caption" style={{ flex: 1 }} testID="occasion-preview">
                {showResult || fine ? tp(fitting.length, '1 Teil kommt infrage', '{count} Teile kommen infrage') : ''}
              </Txt>
              <Button testID="occasion-save" label={tr('Speichern')} onPress={save} disabled={!canSave} style={styles.save} />
            </View>
          </View>
        }>
        <Field label={tr('Was hast du vor?')}>
          <TextField
            testID="occasion-text"
            accessibilityLabel={tr('Was hast du vor?')}
            value={value.hint ?? ''}
            onChangeText={(hint) => set({ hint })}
            placeholder={tr('z. B. Gartenparty bei den Schwiegereltern, nett, aber nicht steif')}
            multiline
            maxLength={OCCASION_TEXT_MAX}
          />
          <Button
            testID="occasion-describe"
            variant={showResult ? 'secondary' : 'primary'}
            icon="sparkles-outline"
            label={showResult ? tr('Neu vorschlagen') : tr('Outfits zeigen')}
            loading={busy}
            disabled={!text}
            onPress={() => void describe()}
          />
        </Field>

        {showResult ? (
          <>
            <Field label={tr('Name')}>
              <TextField
                testID="occasion-name"
                accessibilityLabel={tr('Name des Anlasses')}
                value={value.label}
                onChangeText={(label) => set({ label })}
                placeholder={tr('z. B. Brunch mit der Familie')}
                returnKeyType="done"
                maxLength={OCCASION_NAME_MAX}
              />
            </Field>

            <Field label={tr('So würde ich dich anziehen')}>
              <Txt variant="small" testID="occasion-facts">
                {facts.join(' · ')}
              </Txt>
              {examples.length ? (
                <View style={styles.examples} testID="occasion-examples">
                  {examples.map((e) => (
                    <OutfitCollage key={e.key} garments={e.items} aspect={0.68} style={styles.example} />
                  ))}
                </View>
              ) : null}
              {read === 'none' ? (
                <Txt variant="small" testID="occasion-unknown">
                  {tr('Diesen Anlass kenne ich noch nicht, deshalb starte ich alltagstauglich. Mit „Schicker“ und „Lockerer“ stellst du ihn ein.')}
                </Txt>
              ) : noDarkShoes ? (
                <Txt variant="small" testID="occasion-dark-shoes">
                  {tr('Dunkle Schuhe wären hier üblich, in deinem Schrank sind noch keine passenden.')}
                </Txt>
              ) : poorFit ? (
                <Txt variant="small" testID="occasion-poor-fit">
                  {tr('Dafür hängt noch wenig Passendes in deinem Schrank. Das kommt am nächsten dran.')}
                </Txt>
              ) : null}
              <View style={styles.shift}>
                <Button testID="occasion-looser" variant="secondary" small label={tr('Lockerer')} disabled={!looser} onPress={() => looser && set({ formality: looser })} style={styles.flex} />
                <Button testID="occasion-smarter" variant="secondary" small label={tr('Schicker')} disabled={!smarter} onPress={() => smarter && set({ formality: smarter })} style={styles.flex} />
              </View>
            </Field>

            <Field label={tr('Wie oft brauchst du das?')}>
              <Segmented
                testIDPrefix="occasion-once"
                options={[
                  { value: 'once', label: tr('Nur dieses Mal') },
                  { value: 'keep', label: tr('Behalten') },
                ]}
                value={value.once ? 'once' : 'keep'}
                onChange={(v) => set({ once: v === 'once' })}
              />
              {value.once ? <Txt variant="caption">{tr('Verschwindet nach dem Tragen, spätestens nach {days} Tagen.', { days: ONCE_DAYS })}</Txt> : null}
            </Field>
          </>
        ) : null}

        <Pressable
          testID="occasion-fine"
          accessibilityRole="button"
          accessibilityState={{ expanded: fine }}
          onPress={() => setFine(!fine)}
          style={({ pressed }) => [styles.fine, pressed && { opacity: 0.6 }]}>
          <Txt variant="label" style={styles.flex}>
            {tr('Feineinstellung')}
          </Txt>
          <Ionicons name={fine ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />
        </Pressable>

        {fine ? (
          <>
            <Field label={tr('Symbol')}>
              <View style={styles.icons}>
                {OCCASION_ICONS.map((icon) => {
                  const active = value.icon === icon;
                  return (
                    <Pressable
                      key={icon}
                      testID={`occasion-icon-${icon}`}
                      accessibilityRole="button"
                      accessibilityLabel={tr('Symbol {name}', { name: icon.replace('-outline', '') })}
                      accessibilityState={{ selected: active }}
                      onPress={() => set({ icon })}
                      style={[styles.icon, active && styles.iconActive]}>
                      <Ionicons name={icon as IconName} size={20} color={active ? colors.onAccent : colors.text} />
                    </Pressable>
                  );
                })}
              </View>
            </Field>

            <Field label={tr('Wie schick?')} hint={lo === hi ? FORMALITY_LABEL[lo] : tr('{from} bis {to}', { from: FORMALITY_LABEL[lo], to: FORMALITY_LABEL[hi] })}>
              <Txt variant="caption">{tr('Mindestens')}</Txt>
              <Segmented testIDPrefix="occasion-formality-min" options={FORMALITY_OPTIONS} value={lo} onChange={(n) => set({ formality: [n, Math.max(n, hi)] })} />
              <Txt variant="caption">{tr('Höchstens')}</Txt>
              <Segmented testIDPrefix="occasion-formality-max" options={FORMALITY_OPTIONS} value={hi} onChange={(n) => set({ formality: [Math.min(lo, n), n] })} />
              <View style={styles.scale}>
                <Txt variant="caption">{tr('lässig')}</Txt>
                <Txt variant="caption">{tr('formell')}</Txt>
              </View>
            </Field>

            <Field label={tr('Passt wie')} hint={tr('Teile dieser Anlässe passen automatisch')}>
              <ChipGroup<Occasion> testIDPrefix="occasion-include" options={INCLUDE_OPTIONS} selected={value.includes} onToggle={(o) => set({ includes: toggle(value.includes, o) })} />
            </Field>

            <TermField
              label={tr('Nicht dabei')}
              hint={tr('wird nie vorgeschlagen')}
              value={value.excludeTerms}
              presets={EXCLUDE_PRESETS}
              placeholder={tr('Eigener Ausschluss, z. B. Cap')}
              testIDPrefix="occasion-exclude"
              onChange={(excludeTerms) => set({ excludeTerms })}
            />

            <TermField
              label={tr('Am liebsten')}
              hint={tr('wird bevorzugt')}
              value={value.preferTerms}
              presets={PREFER_PRESETS}
              placeholder={tr('Eigener Wunsch, z. B. Leinen')}
              testIDPrefix="occasion-prefer"
              onChange={(preferTerms) => set({ preferTerms })}
            />

            <Field label={tr('Tasche')} hint={value.bagSizes?.length ? tr('nur diese Größen') : tr('jede Größe')}>
              <ChipGroup<BagSize>
                testIDPrefix="occasion-bag"
                options={BAG_OPTIONS}
                selected={value.bagSizes ?? []}
                onToggle={(b) => set({ bagSizes: toggle(value.bagSizes ?? [], b) })}
              />
            </Field>

            <Divider />
            <ToggleRow
              testID="occasion-muted"
              label={tr('Gedeckte Farben')}
              hint={tr('Nur Schwarz, Grau, Navy und Weiß, nichts Buntes')}
              value={!!value.muted}
              onChange={(muted) => set({ muted })}
            />
            <ToggleRow
              testID="occasion-formal"
              label={tr('Strenge Farbregeln')}
              hint={tr('Wie bei Business und Festlich, z. B. kein Braun zu Schwarz')}
              value={!!value.formal}
              onChange={(formal) => set({ formal })}
            />
          </>
        ) : null}

        {existing ? <Button testID="occasion-delete" variant="danger" label={tr('Anlass löschen')} icon="trash-outline" onPress={remove} /> : null}
      </KeyboardScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  iconBtn: { width: 44, height: 44 },
  content: { padding: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  examples: { flexDirection: 'row', gap: spacing.sm },
  example: { flex: 1, borderRadius: radius.lg, overflow: 'hidden' },
  shift: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  fine: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  icon: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  iconActive: { backgroundColor: colors.accent },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
  save: { flex: 1.5 },
});

import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Chip, Txt } from '@/components/ui';
import { BAG_SIZE_HINT, BAG_SIZE_LABEL, CATEGORY_LABEL, FIT_LABEL, GENDER_LABEL, PATTERN_LABEL, SEASON_LABEL } from '@/domain/catalog';
import { bagSizeOf } from '@/domain/outfitEngine';
import { CONDITION_LABEL, conditionOf } from '@/domain/resale';
import { garmentGender } from '@/domain/gender';
import { BAG_SIZES, CATEGORIES, CONDITIONS, FITS, GARMENT_GENDERS, PATTERNS, SEASONS } from '@/domain/types';
import { t } from '@/i18n';
import { useOccasions } from '@/store/wardrobe';
import type { GarmentFields } from '@/services/garmentPipeline';
import { colors, spacing } from '@/theme';

import { ColorEditor } from './ColorEditor';
import { ChipGroup, Field, Segmented, TextField } from './fields';

const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));
const PATTERN_OPTIONS = PATTERNS.map((p) => ({ value: p, label: PATTERN_LABEL[p] }));
const FIT_OPTIONS = FITS.map((f) => ({ value: f, label: FIT_LABEL[f] }));
const GENDER_OPTIONS = GARMENT_GENDERS.map((g) => ({ value: g, label: GENDER_LABEL[g] }));
const SEASON_OPTIONS = SEASONS.map((s) => ({ value: s, label: SEASON_LABEL[s] }));
const BAG_SIZE_OPTIONS = BAG_SIZES.map((b) => ({ value: b, label: BAG_SIZE_LABEL[b] }));
const CONDITION_OPTIONS = CONDITIONS.map((c) => ({ value: c, label: CONDITION_LABEL[c] }));
const FORMALITY_OPTIONS = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));
export const FORMALITY_LABEL = ['', t('lässig'), t('entspannt'), t('gepflegt'), t('schick'), t('formell')];

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** „12,90 €“ → 12.9; leer → undefined; ungültig → null. */
export function parsePrice(text: string): number | undefined | null {
  const clean = text.replace(/[€\s]/g, '');
  if (!clean) return undefined;
  // Deutsche Schreibweise: Punkt als Tausender-, Komma als Dezimaltrenner.
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

export function priceToText(price: number | undefined): string {
  return price == null ? '' : price.toFixed(2).replace('.', ',').replace(/,00$/, '');
}

/** Bearbeitbare Angaben eines Kleidungsstücks (kontrolliert). */
export function GarmentForm({ value, onChange }: { value: GarmentFields; onChange: (next: GarmentFields) => void }) {
  const [priceText, setPriceText] = useState(() => priceToText(value.price));
  const [tagDraft, setTagDraft] = useState('');
  const occasionOptions = useOccasions().map((o) => ({ value: o.id, label: o.label }));
  const bagSize = value.category === 'bags' ? (value.bagSize ?? bagSizeOf(value)) : undefined;
  const set = (patch: Partial<GarmentFields>) => onChange({ ...value, ...patch });
  const priceInvalid = parsePrice(priceText) === null;

  const addTag = () => {
    const tag = tagDraft.trim().toLowerCase();
    if (tag && !value.styleTags.includes(tag)) set({ styleTags: [...value.styleTags, tag] });
    setTagDraft('');
  };

  return (
    <View style={styles.form}>
      <Field label={t('Name')}>
        <TextField
          testID="field-name"
          accessibilityLabel={t('Name')}
          value={value.name}
          onChangeText={(name) => set({ name })}
          placeholder={t('z. B. Beige Trenchcoat')}
          returnKeyType="done"
        />
      </Field>

      <Field label={t('Marke')} hint={t('optional')}>
        <TextField
          testID="field-brand"
          accessibilityLabel={t('Marke')}
          value={value.brand ?? ''}
          onChangeText={(brand) => set({ brand: brand || undefined })}
          placeholder={t('z. B. Zara')}
          autoCorrect={false}
          returnKeyType="done"
        />
      </Field>

      <Field label={t('Kategorie')}>
        <ChipGroup
          testIDPrefix="field-category"
          options={CATEGORY_OPTIONS}
          selected={[value.category]}
          onToggle={(category) => set({ category })}
        />
      </Field>

      <Field label={t('Art')}>
        <TextField
          testID="field-subcategory"
          accessibilityLabel={t('Art')}
          value={value.subcategory}
          onChangeText={(subcategory) => set({ subcategory })}
          placeholder={t('z. B. Blazer, Jeans, Sneaker')}
          returnKeyType="done"
        />
      </Field>

      {bagSize ? (
        <Field label={t('Taschengröße')} hint={BAG_SIZE_HINT[bagSize]}>
          <ChipGroup testIDPrefix="field-bag-size" options={BAG_SIZE_OPTIONS} selected={[bagSize]} onToggle={(b) => set({ bagSize: b })} />
        </Field>
      ) : null}

      <Field label={t('Größe')} hint={t('optional')}>
        <TextField
          testID="field-size"
          accessibilityLabel={t('Größe')}
          value={value.size ?? ''}
          onChangeText={(size) => set({ size: size || undefined })}
          placeholder={t('z. B. M, 38, W32/L32')}
          autoCorrect={false}
          returnKeyType="done"
        />
      </Field>

      <Field label={t('Farben')} hint={t('bis zu 3, erste = Hauptfarbe')}>
        <ColorEditor value={value.colors} onChange={(c) => set({ colors: c })} />
      </Field>

      <Field label={t('Muster')}>
        <ChipGroup testIDPrefix="field-pattern" options={PATTERN_OPTIONS} selected={[value.pattern]} onToggle={(pattern) => set({ pattern })} />
      </Field>

      <Field label={t('Passform')}>
        <ChipGroup testIDPrefix="field-fit" options={FIT_OPTIONS} selected={[value.fit]} onToggle={(fit) => set({ fit })} />
      </Field>

      <Field label={t('Zuordnung')} hint={t('steuert die Outfit-Vorschläge')}>
        <ChipGroup
          testIDPrefix="field-gender"
          options={GENDER_OPTIONS}
          selected={[value.gender ?? garmentGender(value)]}
          onToggle={(gender) => set({ gender })}
        />
      </Field>

      <Field label={t('Material')} hint={t('optional')}>
        <TextField
          testID="field-material"
          accessibilityLabel={t('Material')}
          value={value.material ?? ''}
          onChangeText={(material) => set({ material: material || undefined })}
          placeholder={t('z. B. Baumwolle, Wolle')}
          returnKeyType="done"
        />
      </Field>

      <Field label={t('Jahreszeiten')}>
        <ChipGroup
          testIDPrefix="field-season"
          options={SEASON_OPTIONS}
          selected={value.seasons}
          onToggle={(s) => set({ seasons: toggle(value.seasons, s) })}
        />
      </Field>

      <Field label={t('Anlässe')}>
        <ChipGroup
          testIDPrefix="field-occasion"
          options={occasionOptions}
          selected={value.occasions}
          onToggle={(o) => set({ occasions: toggle(value.occasions, o) })}
        />
      </Field>

      <Field label={t('Formalität')} hint={FORMALITY_LABEL[value.formality] ?? ''}>
        <Segmented testIDPrefix="field-formality" options={FORMALITY_OPTIONS} value={value.formality} onChange={(formality) => set({ formality })} />
        <View style={styles.scale}>
          <Txt variant="caption">{t('lässig')}</Txt>
          <Txt variant="caption">{t('formell')}</Txt>
        </View>
      </Field>

      <Field label={t('Stil-Tags')}>
        {value.styleTags.length ? (
          <View style={styles.tags}>
            {value.styleTags.map((tag) => (
              <Chip
                key={tag}
                testID={`field-tag-${tag}`}
                label={tag}
                icon="close"
                onPress={() => set({ styleTags: value.styleTags.filter((t) => t !== tag) })}
              />
            ))}
          </View>
        ) : null}
        <TextField
          testID="field-tag-input"
          accessibilityLabel={t('Stil-Tag hinzufügen')}
          value={tagDraft}
          onChangeText={setTagDraft}
          onSubmitEditing={addTag}
          submitBehavior="submit"
          placeholder={t('Tag hinzufügen, z. B. minimalistisch')}
          autoCapitalize="none"
          returnKeyType="done"
          right={
            tagDraft.trim() ? (
              <Pressable testID="field-tag-add" accessibilityRole="button" accessibilityLabel={t('Tag hinzufügen')} hitSlop={10} onPress={addTag}>
                <Ionicons name="add-circle-outline" size={22} color={colors.text} />
              </Pressable>
            ) : null
          }
        />
      </Field>

      <Field label={t('Zustand')} hint={t('für die Wertschätzung')}>
        <ChipGroup
          testIDPrefix="field-condition"
          options={CONDITION_OPTIONS}
          selected={[value.condition ?? conditionOf({ condition: undefined, wearCount: 0 })]}
          onToggle={(condition) => set({ condition })}
        />
      </Field>

      <Field label={t('Kaufpreis')} hint={t('optional, macht die Wertschätzung genauer')}>
        <TextField
          testID="field-price"
          accessibilityLabel={t('Kaufpreis in Euro')}
          value={priceText}
          onChangeText={(text) => {
            setPriceText(text);
            const p = parsePrice(text);
            if (p !== null) set({ price: p });
          }}
          placeholder="0,00"
          keyboardType="decimal-pad"
          returnKeyType="done"
          right={<Txt muted>€</Txt>}
        />
        {priceInvalid ? (
          <Txt variant="caption" style={{ color: colors.dislike }}>
            {t('Bitte einen Betrag wie 39,90 eingeben.')}
          </Txt>
        ) : null}
      </Field>

      <Field label={t('Notizen')} hint={t('optional')}>
        <TextField
          testID="field-notes"
          accessibilityLabel={t('Notizen')}
          value={value.notes ?? ''}
          onChangeText={(notes) => set({ notes: notes || undefined })}
          placeholder={t('Größe, Pflegehinweise, Kaufort …')}
          multiline
        />
      </Field>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.xl },
  scale: { flexDirection: 'row', justifyContent: 'space-between' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

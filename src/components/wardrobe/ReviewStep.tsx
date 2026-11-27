import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Button, ColorDot, Notice, Txt } from '@/components/ui';
import { CATEGORY_LABEL, formatPrice } from '@/domain/catalog';
import type { GarmentDraft, GarmentFields } from '@/services/garmentPipeline';
import { colors, spacing } from '@/theme';

import { Segmented } from './fields';
import { GarmentForm } from './GarmentForm';
import { KeyboardScroll } from './KeyboardScroll';

export function ReviewStep({
  draft,
  fields,
  onChange,
  onSave,
  onDiscard,
  saving,
  error,
  isLast,
}: {
  draft: GarmentDraft;
  fields: GarmentFields;
  onChange: (fields: GarmentFields) => void;
  onSave: () => void;
  onDiscard: () => void;
  saving: boolean;
  error?: string;
  isLast: boolean;
}) {
  const [view, setView] = useState<'cutout' | 'original'>('cutout');
  const imageUri = view === 'original' ? draft.originalDataUri : draft.imageDataUri;

  return (
    <KeyboardScroll
      testID="review-scroll"
      contentContainerStyle={styles.content}
      footer={
        <View style={styles.footer}>
          {error ? (
            <Txt variant="small" style={{ color: colors.dislike }}>
              {error}
            </Txt>
          ) : null}
          <View style={styles.footerRow}>
            <Button testID="discard-garment" variant="secondary" label="Verwerfen" onPress={onDiscard} disabled={saving} style={styles.footerSecondary} />
            <Button
              testID="save-garment"
              label={isLast ? 'Speichern' : 'Speichern & weiter'}
              onPress={onSave}
              loading={saving}
              style={styles.footerPrimary}
            />
          </View>
        </View>
      }>
      <Txt variant="label" muted>
        Schritt 3 von 3
      </Txt>
      <Txt variant="display">Prüfen</Txt>
      <Txt variant="small" muted>
        So erscheint das Teil in deinem Kleiderschrank.
      </Txt>

      <View style={styles.preview}>
        <GarmentImage
          garment={{ imageUri, name: fields.name }}
          padding={view === 'original' ? 0 : '9%'}
        />
        <View style={styles.meta}>
          {fields.brand ? <Txt variant="label">{fields.brand}</Txt> : null}
          <Txt variant="small" numberOfLines={1}>
            {fields.name || 'Ohne Namen'}
          </Txt>
          <View style={styles.metaRow}>
            <View style={styles.dots}>
              {fields.colors.map((c, i) => (
                <ColorDot key={`${c.name}-${i}`} hex={c.hex} size={10} />
              ))}
            </View>
            <Txt variant="caption">{fields.price != null ? formatPrice(fields.price) : CATEGORY_LABEL[fields.category]}</Txt>
          </View>
        </View>
      </View>

      {draft.cutoutOk ? (
        <View style={styles.toggle}>
          <Segmented
            testIDPrefix="review-view"
            value={view}
            onChange={setView}
            options={[
              { value: 'cutout', label: 'Freigestellt' },
              { value: 'original', label: 'Original' },
            ]}
          />
        </View>
      ) : null}

      {draft.warning ? (
        <View style={styles.notice}>
          <Notice icon="alert-circle-outline" text={draft.warning} />
        </View>
      ) : null}

      <View style={styles.divider} />
      <GarmentForm value={fields} onChange={onChange} />
    </KeyboardScroll>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  preview: { width: '72%', maxWidth: 320, alignSelf: 'center', marginTop: spacing.lg },
  meta: { paddingTop: spacing.sm, gap: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  dots: { flexDirection: 'row', gap: 4 },
  toggle: { width: '72%', maxWidth: 320, alignSelf: 'center', marginTop: spacing.md },
  // Notice bringt eigenen horizontalen Rand mit; hier bündig ausrichten.
  notice: { marginHorizontal: -spacing.lg, marginTop: spacing.md },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xl },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  footerSecondary: { flex: 1, paddingHorizontal: spacing.sm },
  footerPrimary: { flex: 1.5, paddingHorizontal: spacing.sm },
  footerRow: { flexDirection: 'row', gap: spacing.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
});

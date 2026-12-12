import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Button, ColorDot, Notice, Txt } from '@/components/ui';
import { CATEGORY_LABEL, formatPrice } from '@/domain/catalog';
import { t } from '@/i18n';
import type { BackSideDraft, GarmentDraft, GarmentFields } from '@/services/garmentPipeline';
import { colors, spacing } from '@/theme';

import { BackSideControls, type Face } from './BackSideControls';
import { Segmented } from './fields';
import { GarmentForm } from './GarmentForm';
import { KeyboardScroll } from './KeyboardScroll';

export function ReviewStep({
  draft,
  fields,
  onChange,
  onBackChange,
  onSave,
  onDiscard,
  saving,
  error,
  isLast,
}: {
  draft: GarmentDraft;
  fields: GarmentFields;
  onChange: (fields: GarmentFields) => void;
  /** Rückseite ergänzen oder entfernen (undefined). */
  onBackChange: (back: BackSideDraft | undefined) => void;
  onSave: () => void;
  onDiscard: () => void;
  saving: boolean;
  error?: string;
  isLast: boolean;
}) {
  const [view, setView] = useState<'cutout' | 'original'>('cutout');
  const [face, setFace] = useState<Face>('front');
  const showBack = face === 'back' && !!draft.back;
  const imageUri = showBack ? draft.back!.imageDataUri : view === 'original' ? draft.originalDataUri : draft.imageDataUri;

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
            <Button testID="discard-garment" variant="secondary" label={t('Verwerfen')} onPress={onDiscard} disabled={saving} style={styles.footerSecondary} />
            <Button
              testID="save-garment"
              label={isLast ? t('Speichern') : t('Speichern & weiter')}
              onPress={onSave}
              loading={saving}
              style={styles.footerPrimary}
            />
          </View>
        </View>
      }>
      <Txt variant="label" muted>
        {t('Schritt 3 von 3')}
      </Txt>
      <Txt variant="display">{t('Prüfen')}</Txt>
      <Txt muted>{t('So erscheint das Teil in deinem Kleiderschrank.')}</Txt>

      <View style={styles.preview}>
        <GarmentImage
          garment={{ imageUri, name: fields.name }}
          padding={view === 'original' && !showBack ? 0 : '9%'}
        />
        <View style={styles.meta}>
          <Txt variant="label" numberOfLines={1} style={[styles.brand, !fields.brand && { color: colors.textMuted }]}>
            {fields.brand || CATEGORY_LABEL[fields.category]}
          </Txt>
          <Txt variant="small" numberOfLines={1}>
            {fields.name || t('Ohne Namen')}
          </Txt>
          <View style={styles.metaRow}>
            <View style={styles.dots}>
              {fields.colors.map((c, i) => (
                <ColorDot key={`${c.name}-${i}`} hex={c.hex} size={9} />
              ))}
            </View>
            {fields.price != null ? (
              <Txt variant="small" style={{ fontWeight: '600' }}>
                {formatPrice(fields.price)}
              </Txt>
            ) : null}
          </View>
        </View>
      </View>

      {draft.cutoutOk && !showBack ? (
        <View style={styles.toggle}>
          <Segmented
            testIDPrefix="review-view"
            value={view}
            onChange={setView}
            options={[
              { value: 'cutout', label: t('Freigestellt') },
              { value: 'original', label: t('Original') },
            ]}
          />
        </View>
      ) : null}

      <View style={styles.back}>
        <BackSideControls
          testIDPrefix="review"
          category={fields.category}
          hasBack={!!draft.back}
          face={face}
          onFace={setFace}
          onPicked={(back) => onBackChange(back)}
          onRemove={() => onBackChange(undefined)}
        />
      </View>

      {draft.warning ? (
        <View style={styles.notice}>
          <Notice icon="alert-circle-outline" text={draft.warning} />
        </View>
      ) : null}

      <View style={styles.divider} />
      <GarmentForm value={fields} onChange={onChange} garmentId={draft.id} />
    </KeyboardScroll>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  preview: { width: '64%', maxWidth: 300, alignSelf: 'center', marginTop: spacing.lg },
  // Gleiche Infozeilen wie die Produktkarte im Schrank.
  meta: { paddingTop: spacing.sm, paddingHorizontal: spacing.xxs, gap: spacing.xxs },
  brand: { fontSize: 10, lineHeight: 13, letterSpacing: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 18 },
  dots: { flexDirection: 'row', gap: spacing.xs },
  toggle: { width: '72%', maxWidth: 320, alignSelf: 'center', marginTop: spacing.md },
  back: { marginTop: spacing.md },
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

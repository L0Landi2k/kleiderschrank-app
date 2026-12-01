import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { openTab } from '@/components/nav';
import { Button, Chip, ColorDot, EmptyState, IconButton, Notice, Screen, TextLink, Txt, type IconName } from '@/components/ui';
import { BAG_SIZE_LABEL, CATEGORY_LABEL, COLOR_INFO, FIT_LABEL, formatPrice, isoDate, PATTERN_LABEL, SEASON_LABEL } from '@/domain/catalog';
import { bagSizeOf } from '@/domain/outfitEngine';
import { matchesOccasion } from '@/domain/occasions';
import { idleDays, idleText } from '@/domain/rotation';
import type { Garment } from '@/domain/types';
import type { GarmentFields } from '@/services/garmentPipeline';
import { useReminders } from '@/store/reminders';
import { useGarment, useOccasions, useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { confirmAction } from './confirm';
import { FORMALITY_LABEL, GarmentForm } from './GarmentForm';
import { KeyboardScroll } from './KeyboardScroll';
import { ResaleCard } from './ResaleCard';
import { StudioPhotoSection } from './StudioPhotoSection';

function formatDate(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
}

function fieldsOf(g: Garment): GarmentFields {
  const { category, subcategory, name, brand, colors: c, pattern, fit, gender, material, seasons, occasions, formality, styleTags, bagSize, size, condition, conditionNotes, brandTier, estNewPrice, price, notes } = g;
  return { category, subcategory, name, brand, colors: c, pattern, fit, gender, material, seasons, occasions, formality, styleTags, bagSize, size, condition, conditionNotes, brandTier, estNewPrice, price, notes };
}

export function GarmentDetail({ id }: { id: string | undefined }) {
  const router = useRouter();
  const garment = useGarment(id);
  const hydrated = useWardrobe((s) => s.hydrated);
  const [editing, setEditing] = useState<GarmentFields | null>(null);
  const occasions = useOccasions();
  const staleDays = useReminders((s) => s.staleDays);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const topBar = (right?: ReactNode) => (
    <View style={styles.topBar}>
      <IconButton testID="garment-back" icon="chevron-back" size={26} label="Zurück" onPress={editing ? () => setEditing(null) : back} style={styles.iconBtn} />
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );

  if (!garment) {
    return (
      <Screen>
        {topBar()}
        {hydrated ? (
          <EmptyState
            icon="shirt-outline"
            title="Teil nicht gefunden"
            text="Vielleicht wurde es gelöscht."
            action={<Button testID="garment-missing-back" variant="secondary" label="Zum Kleiderschrank" onPress={() => router.replace('/')} />}
          />
        ) : null}
      </Screen>
    );
  }

  if (editing) {
    const save = () => {
      useWardrobe.getState().updateGarment(garment.id, {
        ...editing,
        name: editing.name.trim() || garment.name,
        brand: editing.brand?.trim() || undefined,
        // Wer bearbeitet und speichert, hat das Teil geprüft.
        needsReview: undefined,
      });
      setEditing(null);
    };
    return (
      <Screen edges={['top', 'bottom', 'left', 'right']}>
        <View style={styles.topBar}>
          <IconButton testID="edit-cancel" icon="close" size={26} label="Bearbeiten abbrechen" onPress={() => setEditing(null)} style={styles.iconBtn} />
          <Txt variant="label" style={{ flex: 1, textAlign: 'center' }}>
            Bearbeiten
          </Txt>
          <View style={styles.iconBtn} />
        </View>
        <KeyboardScroll
          testID="edit-scroll"
          contentContainerStyle={styles.editContent}
          footer={
            <View style={styles.footer}>
              <View style={styles.footerRow}>
                <Button testID="edit-cancel-button" variant="secondary" label="Abbrechen" onPress={() => setEditing(null)} style={styles.footerSecondary} />
                <Button testID="edit-save" label="Speichern" onPress={save} style={styles.footerPrimary} />
              </View>
            </View>
          }>
          <View style={styles.editThumb}>
            <GarmentImage garment={garment} />
          </View>
          <GarmentForm value={editing} onChange={setEditing} />
        </KeyboardScroll>
      </Screen>
    );
  }

  const remove = async () => {
    const ok = await confirmAction('Teil löschen?', `„${garment.name}“ wird aus deinem Kleiderschrank und aus allen Outfits entfernt.`, 'Löschen');
    if (!ok) return;
    useWardrobe.getState().removeGarment(garment.id);
    back();
  };

  const archived = !!garment.archivedAt;
  const archive = () => {
    useWardrobe.getState().archiveGarment(garment.id);
  };
  const restore = () => useWardrobe.getState().restoreGarment(garment.id);
  const idle = idleDays(garment, isoDate());
  const stale = !archived && idle >= staleDays;
  const fitting = occasions.filter((o) => matchesOccasion(garment, o));

  const costPerWear = garment.price != null && garment.wearCount > 0 ? garment.price / garment.wearCount : undefined;
  const details: string[] = [
    PATTERN_LABEL[garment.pattern],
    `Passform ${FIT_LABEL[garment.fit]}`,
    ...(garment.material ? [garment.material] : []),
    ...(garment.size ? [`Größe ${garment.size}`] : []),
    ...(garment.category === 'bags' ? [`Tasche: ${BAG_SIZE_LABEL[bagSizeOf(garment)]}`] : []),
    ...garment.seasons.map((s) => SEASON_LABEL[s]),
  ];

  return (
    <Screen>
      {topBar(
        <IconButton
          testID="garment-favorite"
          icon={garment.favorite ? 'heart' : 'heart-outline'}
          size={24}
          label={garment.favorite ? 'Favorit entfernen' : 'Als Favorit merken'}
          onPress={() => useWardrobe.getState().toggleFavorite(garment.id)}
          style={styles.iconBtn}
        />,
      )}
      <ScrollView contentContainerStyle={styles.content}>
        {garment.needsReview ? (
          <View testID="review-notice">
            <Notice
              tone="info"
              icon="sparkles-outline"
              text="Automatisch erkannt. Stimmt alles?"
              action={
                <View style={styles.reviewActions}>
                  <TextLink
                    testID="review-ok"
                    label="Passt so"
                    accessibilityLabel="Angaben passen, Teil als geprüft markieren"
                    onPress={() => useWardrobe.getState().updateGarment(garment.id, { needsReview: undefined })}
                  />
                  <TextLink
                    testID="review-edit"
                    label="Bearbeiten"
                    accessibilityLabel="Angaben bearbeiten"
                    color={colors.textMuted}
                    onPress={() => setEditing(fieldsOf(garment))}
                  />
                </View>
              }
            />
          </View>
        ) : null}
        <View style={styles.imageWrap}>
          <GarmentImage garment={garment} />
        </View>
        {archived ? null : <StudioPhotoSection garment={garment} />}
        {archived ? (
          <Notice
            tone="info"
            icon="archive-outline"
            text="Aussortiert: Dieses Teil kommt in keinem Vorschlag mehr vor."
            style={styles.banner}
            action={<TextLink testID="garment-restore-link" label="Zurückholen" onPress={restore} />}
          />
        ) : stale ? (
          <Notice
            tone="info"
            icon="time-outline"
            text={garment.lastWornAt ? `Ladenhüter: ${idleText(idle)} nicht getragen.` : `Ladenhüter: ${idleText(idle)} im Schrank und noch nie getragen.`}
            style={styles.banner}
          />
        ) : null}

        <View style={styles.info}>
          <Txt variant="label" muted>
            {garment.brand || CATEGORY_LABEL[garment.category]}
          </Txt>
          <Txt variant="headline" testID="garment-name">
            {garment.name}
          </Txt>
          <Txt variant="caption">
            {[garment.subcategory, garment.brand ? CATEGORY_LABEL[garment.category] : ''].filter(Boolean).join(' · ')}
          </Txt>
          {garment.price != null ? (
            <Txt variant="body" style={styles.price}>
              {formatPrice(garment.price)}
            </Txt>
          ) : null}
        </View>

        <Section title="Farben">
          <View style={styles.colors}>
            {garment.colors.map((c, i) => (
              <View key={`${c.name}-${i}`} style={styles.colorItem}>
                <ColorDot hex={c.hex} size={18} />
                <Txt variant="small">{COLOR_INFO[c.name]?.label ?? c.name}</Txt>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Details">
          <View style={styles.chips}>
            {details.map((d) => (
              <Chip key={d} label={d} />
            ))}
          </View>
        </Section>

        <Section title="Anlässe">
          <View style={styles.chips}>
            {fitting.map((o) => (
              <Chip key={o.id} icon={o.icon as IconName} label={o.label} />
            ))}
            <Chip label={`Formalität ${garment.formality}/5 · ${FORMALITY_LABEL[garment.formality] ?? ''}`} />
          </View>
        </Section>

        {garment.styleTags.length ? (
          <Section title="Stil">
            <View style={styles.chips}>
              {garment.styleTags.map((t) => (
                <Chip key={t} label={t} />
              ))}
            </View>
          </Section>
        ) : null}

        <View style={styles.stats}>
          <Stat label="Getragen" value={`${garment.wearCount}×`} />
          <Stat label="Zuletzt" value={garment.lastWornAt ? formatDate(garment.lastWornAt) : 'noch nie'} />
          {garment.price != null ? <Stat label="Kosten pro Tragen" value={costPerWear != null ? formatPrice(costPerWear) : '–'} /> : null}
        </View>

        {garment.notes ? (
          <Section title="Notizen">
            <Txt variant="small">{garment.notes}</Txt>
          </Section>
        ) : null}

        <ResaleCard garment={garment} />

        <View style={styles.actions}>
          {archived ? (
            <Button testID="garment-restore" label="Zurück in den Schrank" icon="arrow-undo-outline" onPress={restore} />
          ) : (
            <>
              <Button
                testID="garment-outfit"
                label="Outfit mit diesem Teil"
                icon="sparkles-outline"
                onPress={() => openTab('/(tabs)/today', { anchor: garment.id })}
              />
              <Button
                testID="garment-studio"
                variant="secondary"
                label="Im Studio kombinieren"
                icon="body-outline"
                onPress={() => openTab('/(tabs)/studio', { garments: garment.id })}
              />
            </>
          )}
          <Button testID="garment-edit" variant="secondary" label="Bearbeiten" icon="create-outline" onPress={() => setEditing(fieldsOf(garment))} />
          {archived ? null : (
            <Button testID="garment-archive" variant="secondary" label="Aussortieren" icon="archive-outline" onPress={archive} />
          )}
          <Button testID="garment-delete" variant="danger" label="Endgültig löschen" icon="trash-outline" onPress={remove} />
        </View>
        <Txt variant="caption" center>
          Hinzugefügt am {formatDate(isoDate(new Date(garment.createdAt)))}
        </Txt>
      </ScrollView>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Txt variant="label">{title}</Txt>
      {children}
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Txt variant="caption">{label}</Txt>
      <Txt variant="body" style={{ fontWeight: '600' }} numberOfLines={2}>
        {value}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  iconBtn: { width: 44, height: 44 },
  content: { paddingBottom: spacing.xxl * 2, gap: spacing.xl },
  imageWrap: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  info: { paddingHorizontal: spacing.lg, gap: spacing.xs },
  banner: { marginHorizontal: spacing.lg },
  price: { marginTop: spacing.xs, fontWeight: '600', fontSize: 17 },
  section: { paddingHorizontal: spacing.lg, gap: spacing.md },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  colorItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stats: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
  },
  stat: { flex: 1, gap: 2, paddingVertical: spacing.md, paddingRight: spacing.sm },
  reviewActions: { flexDirection: 'row', gap: spacing.lg },
  actions: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  editContent: { padding: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  editThumb: { width: 120, alignSelf: 'center', borderRadius: radius.sm, overflow: 'hidden' },
  footer: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  footerSecondary: { flex: 1, paddingHorizontal: spacing.sm },
  footerPrimary: { flex: 1.5, paddingHorizontal: spacing.sm },
  footerRow: { flexDirection: 'row', gap: spacing.md, width: '100%', maxWidth: 560, alignSelf: 'center' },
});

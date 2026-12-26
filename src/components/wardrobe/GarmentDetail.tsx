import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AiBadge } from '@/components/consent/AiBadge';
import { Stepper } from '@/components/family/shared';
import { GarmentImage } from '@/components/GarmentImage';
import { openTab } from '@/components/nav';
import { Button, ColorDot, EmptyState, IconButton, Notice, Screen, TextLink, Txt, type IconName } from '@/components/ui';
import { BAG_SIZE_LABEL, CATEGORY_LABEL, COLOR_INFO, FIT_LABEL, formatPrice, isoDate, PATTERN_LABEL, SEASON_LABEL } from '@/domain/catalog';
import { copiesInWash, laundryOn, wearsPerWash } from '@/domain/laundry';
import { safeSourceUrl } from '@/domain/mailImport';
import { bagSizeOf } from '@/domain/outfitEngine';
import { matchesOccasion } from '@/domain/occasions';
import { MAX_QUANTITY, paidFor, quantityOf } from '@/domain/quantity';
import { sourceHost } from '@/domain/resale';
import { addDays, idleDays, idleText } from '@/domain/rotation';
import { SEASONS, type Garment } from '@/domain/types';
import { locale, t } from '@/i18n';
import { saveBackSide, type GarmentFields } from '@/services/garmentPipeline';
import { deleteImage } from '@/services/storage/images';
import { dropBackFit } from '@/services/studio/fit';
import { useReminders } from '@/store/reminders';
import { useGarment, useOccasions, useWardrobe } from '@/store/wardrobe';
import { colors, GUTTER, radius, sizes, spacing } from '@/theme';

import { BackSideControls, type Face } from './BackSideControls';
import { confirmAction } from './confirm';
import { FORMALITY_LABEL, GarmentForm } from './GarmentForm';
import { KeyboardScroll } from './KeyboardScroll';
import { ResaleCard } from './ResaleCard';
import { StudioPhotoSection } from './StudioPhotoSection';

function formatDate(iso: string | undefined, short = false): string {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString(locale(), { day: 'numeric', month: short ? 'short' : 'long', year: 'numeric' });
}

/** „Fr., 1. Januar“ */
export function formatDay(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'long' });
}

/** „Ganzjährig“ oder die Jahreszeiten in fester Reihenfolge. */
function seasonText(seasons: Garment['seasons']): string {
  if (SEASONS.every((s) => seasons.includes(s))) return t('Ganzjährig');
  return SEASONS.filter((s) => seasons.includes(s))
    .map((s) => SEASON_LABEL[s])
    .join(', ');
}

function fieldsOf(g: Garment): GarmentFields {
  const { category, subcategory, name, brand, brandGuess, colors: c, pattern, fit, tuck, gender, material, seasons, occasions, formality, styleTags, bagSize, size, condition, conditionNotes, brandTier, estNewPrice, price, quantity, notes } = g;
  return { category, subcategory, name, brand, brandGuess, colors: c, pattern, fit, tuck, gender, material, seasons, occasions, formality, styleTags, bagSize, size, condition, conditionNotes, brandTier, estNewPrice, price, quantity, notes };
}

export function GarmentDetail({ id }: { id: string | undefined }) {
  const router = useRouter();
  const garment = useGarment(id);
  const hydrated = useWardrobe((s) => s.hydrated);
  const [editing, setEditing] = useState<GarmentFields | null>(null);
  const [face, setFace] = useState<Face>('front');
  const occasions = useOccasions();
  // Sprung vom Wäsche-Hinweis zum Zähler „Anzahl“.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const detailsY = useRef(0);
  const staleDays = useReminders((s) => s.staleDays);
  const laundryDays = useWardrobe((s) => s.profile.laundryDays);
  const wearLog = useWardrobe((s) => s.wearLog);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const topBar = (right?: ReactNode) => (
    <View style={styles.topBar}>
      <IconButton testID="garment-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={editing ? () => setEditing(null) : back} style={styles.iconBtn} />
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
            title={t('Teil nicht gefunden')}
            text={t('Vielleicht wurde es gelöscht.')}
            action={<Button testID="garment-missing-back" variant="secondary" label={t('Zum Kleiderschrank')} onPress={() => router.replace('/')} />}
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
        <View style={[styles.topBar, styles.topBarRule]}>
          <IconButton testID="edit-cancel" icon="close" size={26} label={t('Bearbeiten abbrechen')} onPress={() => setEditing(null)} style={styles.iconBtn} />
          <Txt variant="label" style={{ flex: 1, textAlign: 'center' }}>
            {t('Bearbeiten')}
          </Txt>
          <View style={styles.iconBtn} />
        </View>
        <KeyboardScroll
          testID="edit-scroll"
          contentContainerStyle={styles.editContent}
          footer={
            <View style={styles.footer}>
              <View style={styles.footerRow}>
                <Button testID="edit-cancel-button" variant="secondary" label={t('Abbrechen')} onPress={() => setEditing(null)} style={styles.footerSecondary} />
                <Button testID="edit-save" label={t('Speichern')} onPress={save} style={styles.footerPrimary} />
              </View>
            </View>
          }>
          <View style={styles.editThumb}>
            <GarmentImage garment={garment} />
          </View>
          <GarmentForm value={editing} onChange={setEditing} garmentId={garment.demo ? undefined : garment.id} />
        </KeyboardScroll>
      </Screen>
    );
  }

  const remove = async () => {
    const ok = await confirmAction(t('Teil löschen?'), t('„{name}“ wird aus deinem Kleiderschrank und aus allen Outfits entfernt.', { name: garment.name }), t('Löschen'));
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
  // Stand für morgen: Was heute an war, kommt danach in die Wäsche.
  const laundry = archived ? undefined : laundryOn([garment], wearLog, addDays(isoDate(), 1), laundryDays).get(garment.id);
  const quantity = quantityOf(garment);
  const washable = Number.isFinite(wearsPerWash(garment));
  const washing =
    quantity > 1 && !archived
      ? copiesInWash(garment, wearLog.filter((w) => w.garmentIds.includes(garment.id)).map((w) => w.date), addDays(isoDate(), 1), laundryDays)
      : 0;
  const fitting = occasions.filter((o) => matchesOccasion(garment, o));

  const shopUrl = safeSourceUrl(garment.sourceUrl);
  const shopHost = shopUrl ? sourceHost(shopUrl) : undefined;
  const costPerWear = garment.price != null && garment.wearCount > 0 ? paidFor(garment) / garment.wearCount : undefined;
  const seasons = seasonText(garment.seasons);
  const subline = [garment.subcategory, garment.brand ? CATEGORY_LABEL[garment.category] : ''].filter(Boolean).join(' · ');

  return (
    <Screen>
      {topBar(
        <IconButton
          testID="garment-favorite"
          icon={garment.favorite ? 'heart' : 'heart-outline'}
          size={24}
          label={garment.favorite ? t('Favorit entfernen') : t('Als Favorit merken')}
          onPress={() => useWardrobe.getState().toggleFavorite(garment.id)}
          style={styles.iconBtn}
        />,
      )}
      <ScrollView ref={scroll} contentContainerStyle={styles.content}>
        {garment.storedAt && !archived ? (
          <View testID="stored-notice" style={styles.reviewNotice}>
            <Notice
              tone="info"
              icon="archive-outline"
              text={t('Eingelagert bis zur passenden Jahreszeit. Für Koffer packen bleibt es verfügbar.')}
              action={
                <TextLink
                  testID="stored-return"
                  label={t('Zurückholen')}
                  onPress={() => useWardrobe.getState().setStored([garment.id], undefined)}
                />
              }
            />
          </View>
        ) : null}
        {laundry ? (
          <View testID="laundry-notice" style={styles.reviewNotice}>
            <Notice
              tone="info"
              icon="water-outline"
              text={
                quantity > 1 && !laundry.marked
                  ? t('Alle {count} in der Wäsche. Das erste ist ab {date} wieder da.', { count: quantity, date: formatDay(laundry.backOn) })
                  : t('In der Wäsche. Wieder da ab {date}.', { date: formatDay(laundry.backOn) })
              }
              extra={
                <View style={styles.reviewActions}>
                  <TextLink
                    testID="laundry-clean"
                    label={quantity > 1 ? t('Alle wieder sauber') : t('Ist wieder sauber')}
                    onPress={() => useWardrobe.getState().markClean([garment.id])}
                  />
                  {quantity < 2 && washable ? (
                    <TextLink
                      testID="laundry-more-copies"
                      label={t('Hast du mehrere?')}
                      color={colors.textMuted}
                      onPress={() => scroll.current?.scrollTo({ y: Math.max(0, detailsY.current - spacing.lg), animated: true })}
                    />
                  ) : null}
                </View>
              }
            />
          </View>
        ) : null}
        {garment.needsReview ? (
          <View testID="review-notice" style={styles.reviewNotice}>
            <Notice
              tone="info"
              icon="sparkles-outline"
              text={t('Automatisch erkannt. Stimmt alles?')}
              action={
                <View style={styles.reviewActions}>
                  <TextLink
                    testID="review-ok"
                    label={t('Passt so')}
                    accessibilityLabel={t('Angaben passen, Teil als geprüft markieren')}
                    onPress={() => useWardrobe.getState().updateGarment(garment.id, { needsReview: undefined })}
                  />
                  <TextLink
                    testID="review-edit"
                    label={t('Bearbeiten')}
                    accessibilityLabel={t('Angaben bearbeiten')}
                    color={colors.textMuted}
                    onPress={() => setEditing(fieldsOf(garment))}
                  />
                </View>
              }
            />
          </View>
        ) : null}
        <View style={styles.imageWrap}>
          <GarmentImage
            garment={face === 'back' && garment.back ? { imageUri: garment.back.uri, name: t('{name}, Rückseite', { name: garment.name }) } : garment}
          />
          {face !== 'back' && garment.imageVariant === 'studio' ? <AiBadge kind="shop-photo" style={styles.aiBadge} testID="garment-ai" /> : null}
        </View>
        {archived || (face === 'back' && garment.back) ? null : <StudioPhotoSection garment={garment} />}
        {archived ? null : (
          <View style={styles.backSide}>
            <BackSideControls
              testIDPrefix="garment"
              category={garment.category}
              hasBack={!!garment.back}
              face={face}
              onFace={setFace}
              onPicked={async (draft) => {
                const saved = await saveBackSide(garment.id, draft);
                const current = useWardrobe.getState().garments.find((g) => g.id === garment.id);
                if (!current) return;
                for (const uri of [current.back?.uri, current.backOriginalUri]) if (uri) void deleteImage(uri);
                // Neue Rückseite: Die Rückansicht im Studio wird beim nächsten Mal neu angepasst.
                useWardrobe.getState().updateGarment(garment.id, { ...saved, ...dropBackFit(current) });
              }}
              onRemove={() => {
                for (const uri of [garment.back?.uri, garment.backOriginalUri]) if (uri) void deleteImage(uri);
                useWardrobe.getState().updateGarment(garment.id, { back: undefined, backOriginalUri: undefined, ...dropBackFit(garment) });
              }}
            />
          </View>
        )}
        {archived ? (
          <Notice
            tone="info"
            icon="archive-outline"
            text={t('Aussortiert: Dieses Teil kommt in keinem Vorschlag mehr vor.')}
            style={styles.banner}
            action={<TextLink testID="garment-restore-link" label={t('Zurückholen')} onPress={restore} />}
          />
        ) : stale ? (
          <Notice
            tone="info"
            icon="time-outline"
            text={garment.lastWornAt ? t('Ladenhüter: {idle} nicht getragen.', { idle: idleText(idle) }) : t('Ladenhüter: {idle} im Schrank und noch nie getragen.', { idle: idleText(idle) })}
            style={styles.banner}
          />
        ) : null}

        {/* Produktkopf: Marke bzw. Kategorie, Name, Art, Preis. */}
        <View style={styles.info}>
          <Txt variant="label" muted>
            {garment.brand || CATEGORY_LABEL[garment.category]}
          </Txt>
          <Txt variant="headline" testID="garment-name">
            {garment.name}
          </Txt>
          {subline || garment.price != null ? (
            <View style={styles.subRow}>
              <Txt variant="small" muted style={{ flex: 1 }} numberOfLines={1}>
                {subline}
              </Txt>
              {garment.price != null ? (
                <Txt variant="title" style={styles.price}>
                  {formatPrice(garment.price)}
                </Txt>
              ) : null}
            </View>
          ) : null}
          {shopUrl ? (
            <View style={styles.shopLink}>
              <TextLink
                testID="garment-shop-link"
                label={t('Im Shop ansehen')}
                accessibilityLabel={shopHost ? t('Im Shop ansehen ({shopHost}), öffnet den Browser', { shopHost }) : t('Im Shop ansehen, öffnet den Browser')}
                onPress={() => void Linking.openURL(shopUrl).catch(() => undefined)}
              />
              {shopHost ? (
                <Txt variant="caption" numberOfLines={1} style={styles.shopHost}>
                  {shopHost}
                </Txt>
              ) : null}
            </View>
          ) : null}
          {!garment.brand && !garment.demo ? (
            <View style={styles.shopLink}>
              {garment.brandGuess ? (
                <TextLink
                  testID="garment-brand-guess"
                  label={t('Ist es {brand}? Übernehmen', { brand: garment.brandGuess })}
                  accessibilityLabel={t('Marke {brand} übernehmen', { brand: garment.brandGuess })}
                  onPress={() => useWardrobe.getState().updateGarment(garment.id, { brand: garment.brandGuess, brandGuess: undefined })}
                />
              ) : (
                <TextLink
                  testID="garment-brand-add"
                  label={t('Marke ergänzen')}
                  accessibilityLabel={t('Marke ergänzen, zählt für den Wiederverkaufswert')}
                  color={colors.textMuted}
                  onPress={() => setEditing(fieldsOf(garment))}
                />
              )}
            </View>
          ) : null}
        </View>

        <View style={styles.figures}>
          <Figure label={t('Getragen')} value={`${garment.wearCount}×`} />
          <View style={styles.figureRule} />
          <Figure label={t('Zuletzt')} value={garment.lastWornAt ? formatDate(garment.lastWornAt, true) : t('noch nie')} />
          {garment.price != null ? (
            <>
              <View style={styles.figureRule} />
              <Figure label={t('Pro Tragen')} value={costPerWear != null ? formatPrice(costPerWear) : '–'} />
            </>
          ) : null}
        </View>

        <View style={styles.primaryActions}>
          {archived ? (
            <Button testID="garment-restore" label={t('Zurück in den Schrank')} icon="arrow-undo-outline" onPress={restore} />
          ) : (
            <>
              <Button
                testID="garment-outfit"
                label={t('Outfit mit diesem Teil')}
                icon="sparkles-outline"
                onPress={() => openTab('/(tabs)/today', { anchor: garment.id })}
              />
              <Button
                testID="garment-studio"
                variant="outline"
                label={t('Im Studio kombinieren')}
                icon="body-outline"
                onPress={() => openTab('/(tabs)/studio', { garments: garment.id })}
              />
              <Button
                testID="garment-ask"
                variant="ghost"
                label={t('Dazu fragen')}
                icon="sparkles-outline"
                onPress={() => router.push({ pathname: '/chat', params: { garment: garment.id } } as never)}
              />
            </>
          )}
        </View>

        <View onLayout={(e) => (detailsY.current = e.nativeEvent.layout.y)}>
          <Section title={t('Details')}>
            <View style={styles.specs}>
              <Spec label={t('Farbe')}>
                <View style={styles.colorValue}>
                  {garment.colors.map((c, i) => (
                    <View key={`${c.name}-${i}`} style={styles.colorItem}>
                      <ColorDot hex={c.hex} size={12} />
                      <Txt variant="small">{COLOR_INFO[c.name]?.label ?? c.name}</Txt>
                    </View>
                  ))}
                </View>
              </Spec>
              {archived ? null : (
                <Spec
                  label={t('Anzahl')}
                  hint={
                    !washable
                      ? undefined
                      : quantity < 2
                        ? t('Wie viele hast du davon?')
                        : washing
                          ? t('{count} von {total} in der Wäsche', { count: washing, total: quantity })
                          : t('Pausiert erst, wenn alle in der Wäsche sind')
                  }>
                  <Stepper
                    testID="garment-quantity"
                    label={t('Anzahl')}
                    value={quantity}
                    max={MAX_QUANTITY}
                    onChange={(n) => useWardrobe.getState().updateGarment(garment.id, { quantity: n > 1 ? n : undefined })}
                  />
                </Spec>
              )}
              <Spec label={t('Muster')} value={PATTERN_LABEL[garment.pattern]} />
              <Spec label={t('Passform')} value={FIT_LABEL[garment.fit]} />
              {garment.material ? <Spec label={t('Material')} value={garment.material} /> : null}
              {garment.size ? <Spec label={t('Größe')} value={garment.size} /> : null}
              {garment.category === 'bags' ? <Spec label={t('Taschengröße')} value={BAG_SIZE_LABEL[bagSizeOf(garment)]} /> : null}
              {seasons ? <Spec label={t('Saison')} value={seasons} /> : null}
              <Spec label={t('Formalität')} value={t('{formality} von 5 · {label}', { formality: garment.formality, label: FORMALITY_LABEL[garment.formality] ?? '' })} />
            </View>
          </Section>
        </View>

        {fitting.length || garment.styleTags.length ? (
          <Section title={t('Anlässe und Stil')}>
            <View style={styles.tags}>
              {fitting.map((o) => (
                <Tag key={o.id} icon={o.icon as IconName} label={o.label} />
              ))}
              {garment.styleTags.map((t) => (
                <Tag key={t} label={t} outline />
              ))}
            </View>
          </Section>
        ) : null}

        {garment.notes ? (
          <Section title={t('Notizen')}>
            <Txt variant="small">{garment.notes}</Txt>
          </Section>
        ) : null}

        <ResaleCard garment={garment} />

        <View style={styles.quiet}>
          <QuietAction testID="garment-edit" icon="create-outline" label={t('Bearbeiten')} onPress={() => setEditing(fieldsOf(garment))} />
          {archived || laundry || ['shoes', 'bags', 'jewelry'].includes(garment.category) ? null : (
            <QuietAction testID="garment-laundry" icon="water-outline" label={quantity > 1 ? t('Alle in die Wäsche') : t('In die Wäsche')} onPress={() => useWardrobe.getState().markLaundry([garment.id])} />
          )}
          {archived ? null : <QuietAction testID="garment-archive" icon="archive-outline" label={t('Aussortieren')} onPress={archive} />}
          <QuietAction
            testID="garment-delete"
            icon="trash-outline"
            label={t('Löschen')}
            accessibilityLabel={t('Endgültig löschen')}
            color={colors.dislike}
            onPress={remove}
          />
        </View>
        <Txt variant="caption" center style={styles.added}>
          {t('Hinzugefügt am {date}', { date: formatDate(isoDate(new Date(garment.createdAt))) })}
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

/** Zeile der Produktangaben: Bezeichnung links, Wert rechts, Haarlinie darunter. */
function Spec({ label, value, hint, children }: { label: string; value?: string; hint?: string; children?: ReactNode }) {
  return (
    <View style={styles.spec}>
      <View style={hint ? styles.specHinted : styles.specLabel}>
        <Txt variant="small" muted>
          {label}
        </Txt>
        {hint ? (
          <Txt variant="caption" testID="spec-hint">
            {hint}
          </Txt>
        ) : null}
      </View>
      <View style={hint ? undefined : styles.specValue}>
        {children ?? (
          <Txt variant="small" style={styles.specText}>
            {value}
          </Txt>
        )}
      </View>
    </View>
  );
}

/** Kennzahl: Wert in Serifenschrift, Bezeichnung klein darunter. */
function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.figure}>
      <Txt variant="headline" style={styles.figureValue} numberOfLines={1}>
        {value}
      </Txt>
      <Txt variant="caption" numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

/** Nicht antippbares Etikett (Anlass, Stil). */
function Tag({ label, icon, outline }: { label: string; icon?: IconName; outline?: boolean }) {
  return (
    <View style={[styles.tag, outline && styles.tagOutline]}>
      {icon ? <Ionicons name={icon} size={13} color={colors.text} /> : null}
      <Txt variant="small" numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

/** Leise Nebenaktion: Symbol + Text, ohne Fläche. */
function QuietAction({
  testID,
  icon,
  label,
  accessibilityLabel,
  color = colors.text,
  onPress,
}: {
  testID: string;
  icon: IconName;
  label: string;
  accessibilityLabel?: string;
  color?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [styles.quietAction, pressed && { backgroundColor: colors.surface }]}>
      <Ionicons name={icon} size={17} color={color} />
      <Txt variant="small" center style={[styles.quietText, { color }]} numberOfLines={2}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  topBarRule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  iconBtn: { width: 44, height: 44 },
  content: { paddingBottom: spacing.xxl * 2, gap: spacing.xl },
  reviewNotice: { paddingTop: spacing.xs },
  imageWrap: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  aiBadge: { position: 'absolute', left: spacing.sm, bottom: spacing.sm },
  backSide: { paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  info: { paddingHorizontal: GUTTER, gap: spacing.xs, marginTop: -spacing.xs },
  subRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md },
  shopLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  shopHost: { flexShrink: 1 },
  banner: { marginHorizontal: GUTTER },
  price: { fontWeight: '600' },
  figures: {
    flexDirection: 'row',
    marginHorizontal: GUTTER,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  figure: { flex: 1, alignItems: 'center', gap: spacing.xxs, paddingHorizontal: spacing.xs },
  figureValue: { fontSize: 20, lineHeight: 26 },
  figureRule: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xs },
  primaryActions: { paddingHorizontal: GUTTER, gap: spacing.sm },
  section: { paddingHorizontal: GUTTER, gap: spacing.sm },
  specs: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  spec: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: sizes.icon,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  specLabel: { width: 96 },
  specHinted: { flex: 1, gap: spacing.xxs },
  specValue: { flex: 1, alignItems: 'flex-end' },
  specText: { textAlign: 'right' },
  colorValue: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', columnGap: spacing.md, rowGap: spacing.xs },
  colorItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tag: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 1,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  tagOutline: { backgroundColor: colors.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  reviewActions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.sm },
  quiet: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginHorizontal: GUTTER,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  // Symbol über dem Text: so passen auch vier Aktionen nebeneinander.
  quietAction: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.sm,
  },
  quietText: { fontWeight: '600' },
  added: { color: colors.textFaint, marginTop: -spacing.md },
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

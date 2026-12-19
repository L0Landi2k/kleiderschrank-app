import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { PlusRow } from '@/components/account/PlusRow';
import { ChildrenSection } from '@/components/family/ChildrenSection';
import { GarmentImage } from '@/components/GarmentImage';
import { TopBar } from '@/components/market/parts';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { shareText } from '@/components/share/shareText';
import { Button, Card, EmptyState, type IconName, Notice, Screen, TextLink, ToggleRow, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { cleanMemberName, formatInviteCode, HOUSEHOLD, normalizeInviteCode, type HouseholdStatus, type PartnerSuggestion } from '@/domain/household';
import type { Garment } from '@/domain/types';
import { locale, t, tp } from '@/i18n';
import {
  answerSuggestion,
  createHousehold,
  joinHousehold,
  leaveHousehold,
  loadSuggestionFiles,
  newInviteCode,
  refreshHousehold,
  syncShare,
  updateMember,
  useHouseholdAvailable,
  usePartnerWardrobe,
  withdrawSuggestion,
} from '@/services/household';
import { useChildren } from '@/services/family';
import { useFeature } from '@/store/account';
import { useHouseholdStore } from '@/store/household';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, sizes, spacing, tracking, type as typo } from '@/theme';

type Household = NonNullable<HouseholdStatus['household']>;

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : t('Das hat nicht geklappt. Bitte später erneut versuchen.'));

/** Text zum Weitergeben des Einladungscodes. */
const inviteMessage = (code: string) =>
  t('Lass uns unsere Kleiderschränke in Tuckly verbinden. Öffne in der App Profil → „Partner & Familie“ und gib diesen Code ein: {code}', { code: formatInviteCode(code) });

/**
 * „Partner & Familie“: Kleiderschränke zweier Menschen verknüpfen. Einladen braucht ein Abo, beitreten nicht.
 * Bewusst neutral benannt und ohne eigenen Reiter: Wer allein ist, sieht nur diese eine Zeile im Profil.
 */
export function HouseholdScreen() {
  const available = useHouseholdAvailable();
  const status = useHouseholdStore((s) => s.status);
  const loading = useHouseholdStore((s) => s.loading);
  const household = status?.enabled ? status.household : null;

  // Wer schon Kinder eingetragen hat und (noch) nicht verknüpft ist, sieht sie zuerst.
  const hasChildren = useChildren().length > 0;
  const kidsFirst = !!status && available && !household?.partner && hasChildren;

  useEffect(() => {
    void refreshHousehold();
  }, []);

  return (
    <Screen background={colors.canvas}>
      <TopBar title={t('Partner & Familie')} testID="household" fallback="/profile" />
      <KeyboardScroll contentContainerStyle={styles.content} testID="household-scroll" refreshControl={<RefreshControl refreshing={loading && !!status} onRefresh={() => void refreshHousehold()} />}>
        {kidsFirst ? <ChildrenSection /> : null}
        {!status ? null : !available ? (
          <EmptyState icon="people-outline" title={t('Bald verfügbar')} text={t('Kleiderschränke verbinden ist gerade nicht erreichbar. Bitte versuche es später noch einmal.')} />
        ) : !household ? (
          <Start />
        ) : !household.partner ? (
          <Waiting household={household} />
        ) : (
          <Linked household={household} />
        )}
        {status && available && !household?.partner && !kidsFirst ? <ChildrenSection /> : null}
      </KeyboardScroll>
    </Screen>
  );
}

function Point({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.pointIcon}>
        <Ionicons name={icon} size={18} color={colors.highlight} />
      </View>
      <Txt variant="small" style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

/** Noch nicht verknüpft: einladen (Abo) oder mit Code beitreten (kostenlos). */
function Start() {
  const canInvite = useFeature('partner');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'invite' | 'join'>(canInvite ? 'invite' : 'join');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const cleanName = cleanMemberName(name);
  const codeReady = normalizeInviteCode(code).length === HOUSEHOLD.inviteCodeLength;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View style={styles.hero}>
        <Txt variant="headline">{t('Zwei Kleiderschränke, ein Blick')}</Txt>
        <Txt muted>{t('Verbinde dich mit deinem Partner oder deiner Partnerin. Ihr stellt euch gegenseitig Outfits zusammen und stimmt eure Looks aufeinander ab.')}</Txt>
      </View>
      <Card style={styles.card}>
        <Point icon="shirt-outline" text={t('Outfits aus dem Schrank des anderen zusammenstellen und vorschlagen')} />
        <Point icon="people-outline" text={t('Passend zueinander: zwei Looks nebeneinander ansehen')} />
        <Point icon="lock-closed-outline" text={t('Du entscheidest, was du teilst. Geteilt werden nur die Bilder deiner Teile und ihre Angaben: kein Tagebuch, keine Preise, kein Foto von dir.')} />
      </Card>
      <Card style={styles.card}>
        <Txt variant="label">{t('Dein Name')}</Txt>
        <TextField
          testID="household-name"
          accessibilityLabel={t('Dein Name, wie ihn dein Partner sieht')}
          placeholder={t('Vorname oder Spitzname')}
          value={name}
          onChangeText={setName}
          maxLength={HOUSEHOLD.nameMax}
          autoCapitalize="words"
          autoCorrect={false}
        />
        {mode === 'invite' ? (
          <>
            {canInvite ? (
              <Button testID="household-create" label={t('Einladungscode erstellen')} icon="person-add-outline" disabled={!cleanName} loading={busy} onPress={() => void run(() => createHousehold(cleanName!))} />
            ) : (
              <PlusRow feature="partner" text={t('Einladen gehört zum Abo. Wer eingeladen wird, ist kostenlos dabei.')} testID="household-plus" />
            )}
            <TextLink testID="household-have-code" label={t('Ich habe einen Code')} onPress={() => setMode('join')} />
          </>
        ) : (
          <>
            <Txt variant="label" style={{ marginTop: spacing.sm }}>
              {t('Einladungscode')}
            </Txt>
            <TextField
              testID="household-code"
              accessibilityLabel={t('Einladungscode')}
              placeholder="XXXX-XXXX"
              value={formatInviteCode(code)}
              onChangeText={(v) => setCode(normalizeInviteCode(v))}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={HOUSEHOLD.inviteCodeLength + 1}
            />
            <Button testID="household-join" label={t('Verbinden')} icon="link-outline" disabled={!cleanName || !codeReady} loading={busy} onPress={() => void run(() => joinHousehold(code, cleanName!))} />
            <Txt variant="caption">{t('Mit einem Code beizutreten ist kostenlos.')}</Txt>
            <TextLink testID="household-want-invite" label={t('Ich möchte selbst einladen')} onPress={() => setMode('invite')} />
          </>
        )}
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
      </Card>
    </>
  );
}

/** Eingeladen, der Partner ist noch nicht beigetreten. */
function Waiting({ household }: { household: Household }) {
  const invite = useHouseholdStore((s) => s.invite);
  const canInvite = useFeature('partner');
  const [shared, setShared] = useState<'shared' | 'copied' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const live = invite && invite.expiresAt > Date.now() ? invite : null;
  const until = (at: number) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });

  const renew = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await newInviteCode();
      setShared(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!(await confirmAction(t('Einladung zurückziehen?'), t('Der Code gilt dann nicht mehr.'), t('Zurückziehen')))) return;
    await leaveHousehold().catch((e) => setError(errorText(e)));
  };

  return (
    <>
      <View style={styles.hero}>
        <Txt variant="headline">{t('Fast verbunden, {name}', { name: household.me.name })}</Txt>
        <Txt muted>{t('Gib den Code weiter. Dein Partner trägt ihn in der App unter Profil → „Partner & Familie“ ein.')}</Txt>
      </View>
      <Card style={styles.card}>
        {live ? (
          <>
            <View style={styles.codeBox}>
              <Txt variant="caption">{t('Einladungscode')}</Txt>
              <Txt style={styles.code} selectable testID="household-invite-code">
                {formatInviteCode(live.code)}
              </Txt>
              <Txt variant="caption">{t('Gültig bis {date}, einmal einlösbar', { date: until(live.expiresAt) })}</Txt>
            </View>
            <Button
              testID="household-share-code"
              label={shared === 'copied' ? t('Kopiert') : shared === 'shared' ? t('Geteilt') : t('Code weitergeben')}
              icon={shared ? 'checkmark' : 'share-outline'}
              onPress={() => void shareText(inviteMessage(live.code)).then(setShared)}
            />
          </>
        ) : (
          <>
            <Txt variant="small" muted>
              {household.invite ? t('Auf diesem Gerät ist der Code nicht mehr zu sehen. Ein neuer Code ersetzt den alten.') : t('Die Einladung ist abgelaufen.')}
            </Txt>
            {canInvite ? (
              <Button testID="household-new-code" label={t('Neuen Code erstellen')} icon="refresh" loading={busy} onPress={() => void renew()} />
            ) : (
              <PlusRow feature="partner" text={t('Einladen gehört zum Abo. Wer eingeladen wird, ist kostenlos dabei.')} />
            )}
          </>
        )}
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
      </Card>
      <View style={styles.footLink}>
        <TextLink testID="household-cancel" label={t('Einladung zurückziehen')} onPress={() => void cancel()} />
      </View>
    </>
  );
}

function ActionRow({ icon, label, hint, onPress, testID, divider }: { icon: IconName; label: string; hint?: string; onPress: () => void; testID: string; divider?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.actionRow, divider && styles.divider, pressed && { opacity: 0.7 }]}>
      <View style={styles.pointIcon}>
        <Ionicons name={icon} size={18} color={colors.highlight} />
      </View>
      <View style={{ flex: 1 }}>
        <Txt variant="body">{label}</Txt>
        {hint ? <Txt variant="caption">{hint}</Txt> : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

/** Verknüpft: Partner, Aktionen (Abo), Vorschläge und die eigenen Freigaben. */
function Linked({ household }: { household: Household }) {
  const partner = household.partner!;
  const me = household.me;
  const incoming = useHouseholdStore((s) => s.incoming);
  const outgoing = useHouseholdStore((s) => s.outgoing);
  const sharing = useHouseholdStore((s) => s.sharing);
  const hasAvatar = useWardrobe((s) => !!s.profile.avatarUri);
  const [error, setError] = useState<string | undefined>();
  const fresh = incoming.filter((s) => s.status === 'new');
  const name = partner.name;

  useEffect(() => {
    if (me.shareWardrobe) void syncShare();
  }, [me.shareWardrobe]);

  const patch = (p: Parameters<typeof updateMember>[0]) => {
    setError(undefined);
    updateMember(p).catch((e) => setError(errorText(e)));
  };
  const unlink = async () => {
    const ok = await confirmAction(
      t('Verknüpfung mit {name} lösen?', { name }),
      t('Euer geteilter Schrank und alle Vorschläge werden entfernt. Eure eigenen Schränke bleiben, wie sie sind.'),
      t('Lösen'),
    );
    if (ok) await leaveHousehold().catch((e) => setError(errorText(e)));
  };

  return (
    <>
      <View style={styles.partner} testID="household-partner">
        <View style={styles.avatar}>
          <Txt variant="headline" style={{ color: colors.highlight }}>
            {name.slice(0, 1).toUpperCase()}
          </Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt variant="headline" numberOfLines={1}>
            {t('Du und {name}', { name })}
          </Txt>
          <Txt variant="caption" numberOfLines={2}>
            {!partner.shareWardrobe
              ? t('{name} teilt den Schrank gerade nicht', { name })
              : partner.wardrobe && partner.wardrobe.count > 0
                ? tp(partner.wardrobe.count, '{name} teilt ein Teil mit dir', '{name} teilt {count} Teile mit dir', { name })
                : t('{name} hat noch nichts geteilt', { name })}
          </Txt>
        </View>
      </View>

      {fresh.length ? (
        <View style={styles.block}>
          <Txt variant="label" style={styles.blockTitle}>
            {t('Für dich von {name}', { name })}
          </Txt>
          {fresh.map((s) => (
            <IncomingCard key={s.id} suggestion={s} name={name} />
          ))}
        </View>
      ) : null}

      <View style={styles.block}>
        <Txt variant="label" style={styles.blockTitle}>
          {t('Gemeinsam')}
        </Txt>
        {household.canAct ? (
          partner.shareWardrobe && partner.wardrobe ? (
            <Card style={styles.rows}>
              <ActionRow testID="household-outfit" icon="shirt-outline" label={t('Outfit für {name}', { name })} hint={t('Aus {name}s Schrank zusammenstellen und vorschlagen', { name })} onPress={() => router.push('/household/outfit' as never)} />
              <ActionRow
                testID="household-match"
                icon="people-outline"
                label={t('Passend zu mir')}
                hint={t('Zwei Looks nebeneinander, farblich abgestimmt')}
                onPress={() => router.push({ pathname: '/household/outfit', params: { mode: 'match' } } as never)}
                divider
              />
              <ActionRow testID="household-wardrobe" icon="grid-outline" label={t('{name}s Schrank', { name })} hint={t('Ansehen, was da ist')} onPress={() => router.push('/household/wardrobe' as never)} divider />
            </Card>
          ) : (
            <Notice tone="info" icon="time-outline" text={t('Sobald {name} den Schrank teilt, kannst du hier Outfits zusammenstellen.', { name })} />
          )
        ) : (
          <>
            <PlusRow feature="partner" text={t('Outfits für {name} zusammenstellen und eure Looks abstimmen', { name })} testID="household-plus" style={{ backgroundColor: colors.bg }} />
            <Txt variant="caption" style={styles.blockNote}>
              {t('Ohne Abo bist du kostenlos dabei: Du teilst deinen Schrank und bekommst Vorschläge von {name}.', { name })}
            </Txt>
          </>
        )}
      </View>

      <ChildrenSection />

      {outgoing.length ? (
        <View style={styles.block}>
          <Txt variant="label" style={styles.blockTitle}>
            {t('Von dir vorgeschlagen')}
          </Txt>
          <Card style={styles.rows}>
            {outgoing.slice(0, 8).map((s, i) => (
              <OutgoingRow key={s.id} suggestion={s} divider={i > 0} />
            ))}
          </Card>
        </View>
      ) : null}

      <View style={styles.block}>
        <Txt variant="label" style={styles.blockTitle}>
          {t('Was du teilst')}
        </Txt>
        <Card style={styles.rows}>
          <ToggleRow
            testID="household-share-wardrobe"
            label={t('Meinen Schrank teilen')}
            hint={
              !me.shareWardrobe
                ? t('{name} sieht deine Teile nicht', { name })
                : sharing
                  ? t('Wird gerade aktualisiert …')
                  : me.wardrobe && me.wardrobe.count > 0
                    ? tp(me.wardrobe.count, 'Ein Teil geteilt, ohne Aussortiertes', '{count} Teile geteilt, ohne Aussortiertes')
                    : t('Bilder deiner eigenen Teile und ihre Angaben')
            }
            value={me.shareWardrobe}
            onChange={(v) => patch({ shareWardrobe: v })}
          />
          {me.shareWardrobe ? (
            <View style={styles.divider}>
              <ToggleRow testID="household-allow-suggest" label={t('Vorschläge von {name} erlauben', { name })} hint={t('{name} darf dir Outfits aus deinem Schrank vorschlagen', { name })} value={me.allowSuggest} onChange={(v) => patch({ allowSuggest: v })} />
            </View>
          ) : null}
          {me.shareWardrobe && hasAvatar ? (
            <View style={styles.divider}>
              <ToggleRow testID="household-share-model" label={t('Mein Modell teilen')} hint={t('Dein persönliches Studio-Modell, damit {name} Outfits an dir sieht', { name })} value={me.shareModel} onChange={(v) => patch({ shareModel: v })} />
            </View>
          ) : null}
        </Card>
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={{ marginTop: spacing.sm }} /> : null}
      </View>

      <View style={styles.footLink}>
        <TextLink testID="household-leave" label={t('Verknüpfung lösen')} onPress={() => void unlink()} />
      </View>
    </>
  );
}

/** Vorschlag des Partners: meine Teile als Collage, dazu ggf. sein passendes Outfit und eine Notiz. */
function IncomingCard({ suggestion, name }: { suggestion: PartnerSuggestion; name: string }) {
  const garments = useWardrobe((s) => s.garments);
  const saveOutfit = useWardrobe((s) => s.saveOutfit);
  const [withUris, setWithUris] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const items = suggestion.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g && !g.archivedAt);
  const files = suggestion.withFiles.join('|');

  useEffect(() => {
    let alive = true;
    if (files) void loadSuggestionFiles(files.split('|')).then((u) => alive && setWithUris(u));
    return () => {
      alive = false;
    };
  }, [files]);

  const answer = async (status: 'saved' | 'dismissed') => {
    setBusy(true);
    try {
      if (status === 'saved' && items.length) saveOutfit({ garmentIds: items.map((g) => g.id), source: 'suggestion', name: t('Von {name}', { name }) });
      await answerSuggestion(suggestion.id, status);
    } catch {
      // Antwort geht beim nächsten Abgleich erneut; das gespeicherte Outfit bleibt.
    } finally {
      setBusy(false);
    }
  };

  // Teile, die es bei mir nicht mehr gibt: Vorschlag still schließen statt eine leere Karte zu zeigen.
  if (!items.length) return null;
  const mates = withUris.map((uri) => ({ imageUri: uri, name: t('Teil von {name}', { name }) }));
  return (
    <Card style={styles.suggestion} testID={`household-incoming-${suggestion.id}`}>
      <View style={styles.suggestionLooks}>
        <OutfitCollage garments={items} aspect={null} layoutAspect={0.8} style={styles.suggestionLook} />
        {mates.length ? (
          <View style={styles.mates}>
            <Txt variant="caption" numberOfLines={1}>
              {t('Passt zu {name}', { name })}
            </Txt>
            {mates.slice(0, 3).map((m) => (
              <GarmentImage key={m.imageUri} garment={m} aspect={null} padding="10%" style={styles.matesLook} />
            ))}
          </View>
        ) : null}
      </View>
      {suggestion.note ? (
        <Txt variant="small" style={styles.note} testID="household-incoming-note">
          „{suggestion.note}“
        </Txt>
      ) : null}
      <View style={styles.buttons}>
        <Button testID="household-incoming-save" small label={t('Als Outfit speichern')} icon="bookmark-outline" loading={busy} onPress={() => void answer('saved')} style={{ flex: 1 }} />
        <Button testID="household-incoming-dismiss" small variant="ghost" label={t('Nicht meins')} disabled={busy} onPress={() => void answer('dismissed')} />
      </View>
    </Card>
  );
}

const STATUS_TEXT = (s: PartnerSuggestion['status']) => (s === 'saved' ? t('gespeichert') : s === 'dismissed' ? t('nicht übernommen') : t('noch offen'));

/** Eigener Vorschlag: Teile des Partners klein, Stand, zurückziehen solange offen. */
function OutgoingRow({ suggestion, divider }: { suggestion: PartnerSuggestion; divider: boolean }) {
  const { garments } = usePartnerWardrobe();
  const byId = new Map(garments.map((g) => [g.id, g]));
  const items = suggestion.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  const when = new Date(suggestion.createdAt).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  return (
    <View style={[styles.outgoing, divider && styles.divider]} testID={`household-outgoing-${suggestion.id}`}>
      <OutfitCollage garments={items} aspect={null} layoutAspect={1} style={styles.outgoingThumb} />
      <View style={{ flex: 1 }}>
        <Txt variant="small">{tp(suggestion.garmentIds.length, 'Ein Teil', '{count} Teile')}</Txt>
        <Txt variant="caption">
          {when} · {STATUS_TEXT(suggestion.status)}
        </Txt>
      </View>
      {suggestion.status === 'new' ? <TextLink testID="household-withdraw" label={t('Zurückziehen')} onPress={() => void withdrawSuggestion(suggestion.id).catch(() => undefined)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  hero: { gap: spacing.sm },
  card: { gap: spacing.md },
  point: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pointIcon: { width: sizes.iconCircle, height: sizes.iconCircle, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.highlightBg },
  codeBox: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  code: { ...typo.headline, letterSpacing: tracking.code },
  footLink: { alignItems: 'center' },
  partner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: sizes.mark, height: sizes.mark, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.highlightBg },
  block: { gap: spacing.sm },
  blockTitle: { marginLeft: spacing.xs },
  blockNote: { marginHorizontal: spacing.xs },
  rows: { paddingVertical: spacing.xs },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizes.listRowTall, paddingVertical: spacing.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  suggestion: { gap: spacing.md },
  suggestionLooks: { flexDirection: 'row', gap: spacing.md, height: 220 },
  suggestionLook: { flex: 1, borderRadius: radius.md },
  mates: { width: 96, gap: spacing.xs },
  matesLook: { flex: 1, borderRadius: radius.md },
  note: { fontStyle: 'italic' },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  outgoing: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, minHeight: sizes.listRowTall },
  outgoingThumb: { width: 48, height: 48, borderRadius: radius.sm },
});

import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, IconButton, Notice, Screen, TextLink, Txt, type IconName } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { formatPrice } from '@/domain/catalog';
import { isInWardrobe, mailLogLine, ownedToUntick, type MailLogEntry } from '@/domain/mailImport';
import { acceptMailItems, createAddress, deleteAddress, dismissMailItems, refreshMailStatus, useMail, type PendingMailItem } from '@/services/mail/import';
import { isQuickImportAvailable } from '@/services/quickImport';
import { pullShopInbox } from '@/services/shop/inbox';
import { canAddGarment } from '@/store/account';
import { useWardrobe } from '@/store/wardrobe';
import { colors, GUTTER, radius, sizes, spacing } from '@/theme';

import { COPY_ADDRESS_DONE, COPY_ADDRESS_ICON, COPY_ADDRESS_LABEL, copyAddress } from './copyAddress';

const PRIVACY = 'Wir lesen die bestellten Artikel automatisch (per KI) aus. Die Mail selbst wird nicht gespeichert.';
/** Solange der Screen offen ist, so oft nach neuen Mails sehen. */
const POLL_MS = 10_000;

/**
 * „Aus Bestellungen“: persönliche Adresse, Anleitung zum Weiterleiten und Auswahl der Teile,
 * die aus weitergeleiteten Bestellbestätigungen erkannt wurden. Nichts landet ohne Zustimmung im Schrank.
 */
export function MailImportScreen() {
  const router = useRouter();
  const status = useMail((s) => s.status);
  const items = useMail((s) => s.items);
  const importing = useMail((s) => s.importing);
  const [checking, setChecking] = useState(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const check = async () => {
    setChecking(true);
    await Promise.all([refreshMailStatus(), pullShopInbox(true, false)]);
    setChecking(false);
  };

  // Beim Öffnen nachsehen; mit Adresse regelmäßig, aber nur solange der Screen sichtbar und die App im Vordergrund ist
  // (die Mail kommt meist in Sekunden).
  const address = status?.address ?? null;
  useFocusEffect(() => {
    void refreshMailStatus();
    void pullShopInbox(true, false);
    if (!address) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      void refreshMailStatus();
      void pullShopInbox(false, false);
    }, POLL_MS);
    return () => clearInterval(timer);
  });

  let body;
  if (!status) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  } else if (!status.enabled) {
    body = <EmptyState icon="mail-outline" title="Gerade nicht verfügbar" text="Bestellungen per Mail sind im Moment ausgeschaltet." />;
  } else if (!address) {
    body = <Intro />;
  } else if (items.length) {
    body = <PendingList items={items} address={address} onDone={() => router.navigate('/' as never)} />;
  } else {
    body = <Waiting address={address} recent={status.recent} importing={importing.length} checking={checking} onCheck={() => void check()} />;
  }

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <IconButton testID="mail-back" icon="chevron-back" size={26} label="Zurück" onPress={close} />
        <Txt variant="title" style={styles.headerTitle} numberOfLines={1}>
          Aus Bestellungen
        </Txt>
        <View style={styles.headerSide} />
      </View>
      {body}
    </Screen>
  );
}

// ── Ohne Adresse: drei Schritte ──────────────────────────────────────────────────

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'at-outline', title: 'Adresse erstellen', text: 'Du bekommst eine eigene Adresse nur für deinen Schrank.' },
  { icon: 'arrow-redo-outline', title: 'Bestellung weiterleiten', text: 'Leite die Bestellbestätigung deines Shops an diese Adresse weiter.' },
  { icon: 'checkmark-done-outline', title: 'Teile auswählen', text: 'Wir zeigen dir die bestellten Teile mit Bild, Größe und Preis. Du entscheidest, was in den Schrank kommt.' },
];

function Intro() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      await createAddress();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Das hat nicht geklappt.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <ScrollView contentContainerStyle={styles.content} testID="mail-intro">
      <Txt variant="display">Neue Teile ohne Fotografieren</Txt>
      <Txt muted>Online bestellt? Leite die Bestellbestätigung weiter, und die Teile landen mit Shop-Bild, Größe und Kaufpreis in deinem Schrank.</Txt>
      <View style={styles.steps}>
        {STEPS.map((s, i) => (
          <View key={s.title} style={styles.step}>
            <View style={styles.stepIcon}>
              <Ionicons name={s.icon} size={20} color={colors.onAccent} />
            </View>
            <View style={styles.flex}>
              <Txt variant="button">
                {i + 1}. {s.title}
              </Txt>
              <Txt variant="small" muted>
                {s.text}
              </Txt>
            </View>
          </View>
        ))}
      </View>
      <Privacy />
      <Button testID="mail-create-address" icon="at-outline" label="Meine Adresse erstellen" loading={busy} onPress={() => void create()} />
      {error ? <Notice style={styles.notice} tone="error" icon="alert-circle-outline" text={error} /> : null}
    </ScrollView>
  );
}

function Privacy() {
  return (
    <View style={styles.privacy} testID="mail-privacy">
      <Ionicons name="lock-closed-outline" size={18} color={colors.like} />
      <Txt variant="small" style={styles.flex}>
        {PRIVACY}
      </Txt>
    </View>
  );
}

// ── Adresse da, nichts wartet ────────────────────────────────────────────────────

function Waiting({
  address,
  recent,
  importing,
  checking,
  onCheck,
}: {
  address: string;
  recent: MailLogEntry[];
  importing: number;
  checking: boolean;
  onCheck: () => void;
}) {
  const router = useRouter();
  const last = recent[0];
  const fresh = last && Date.now() - last.at < 24 * 3600_000;
  return (
    <ScrollView contentContainerStyle={styles.content} testID="mail-waiting">
      <AddressCard address={address} />
      {importing ? <Notice style={styles.notice} tone="info" icon="sync-outline" text={`${importing === 1 ? '1 Teil wird' : `${importing} Teile werden`} gerade in deinen Schrank übernommen.`} /> : null}
      {fresh && last.status === 'no_order' ? (
        <View style={styles.noOrder} testID="mail-no-order">
          <Notice
            style={styles.notice}
            tone="info"
            icon="search-outline"
            text="In deiner letzten Mail haben wir keine bestellten Teile gefunden. Newsletter und Versandinfos ohne Artikelliste erkennen wir nicht – leite am besten die Bestellbestätigung selbst weiter."
          />
          <Button testID="mail-add-photo" small variant="outline" icon="camera-outline" label="Foto stattdessen hinzufügen" onPress={() => router.push('/add')} />
        </View>
      ) : null}
      {fresh && last.status === 'trial' ? (
        <Notice
          style={styles.notice}
          tone="info"
          icon="time-outline"
          text={mailLogLine(last)}
          action={<TextLink testID="mail-trial-plans" label="Abo" accessibilityLabel="Abo-Stufen ansehen" onPress={() => router.push('/plans' as never)} />}
        />
      ) : null}
      {fresh && last.status === 'verify' && last.code ? (
        <Notice style={styles.notice} tone="success" icon="key-outline" text={`Gmail-Bestätigungscode: ${last.code}. Trag ihn in Gmail unter „Weiterleitung“ ein.`} />
      ) : null}
      <Button testID="mail-check" variant="secondary" icon="refresh-outline" label="Nach neuen Mails sehen" loading={checking} onPress={onCheck} />
      <HowTo />
      {recent.length ? (
        <View style={styles.block}>
          <Txt variant="label" muted>
            Zuletzt empfangen
          </Txt>
          {recent.map((e) => (
            <View key={`${e.at}-${e.status}`} style={styles.logRow} testID="mail-log-row">
              <Ionicons name={e.status === 'ok' && e.items ? 'checkmark-circle-outline' : 'mail-outline'} size={18} color={e.status === 'ok' && e.items ? colors.like : colors.textMuted} />
              <Txt variant="small" style={styles.flex}>
                {mailLogLine(e)}
              </Txt>
              <Txt variant="caption">{when(e.at)}</Txt>
            </View>
          ))}
        </View>
      ) : null}
      <Privacy />
      <AddressActions />
    </ScrollView>
  );
}

function when(at: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return `heute ${time}`;
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
}

function AddressCard({ address }: { address: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    setCopied(await copyAddress(address));
    setTimeout(() => setCopied(null), 2500);
  };
  return (
    <Card soft style={styles.addressCard} testID="mail-address-card">
      <Txt variant="label" muted>
        Deine Adresse für Bestellungen
      </Txt>
      <Txt variant="title" selectable testID="mail-address" style={styles.address}>
        {address}
      </Txt>
      <Button
        testID="mail-copy-address"
        small
        variant={copied ? 'outline' : 'primary'}
        icon={copied ? 'checkmark' : COPY_ADDRESS_ICON}
        label={copied ? COPY_ADDRESS_DONE : COPY_ADDRESS_LABEL}
        onPress={() => void copy()}
      />
      {copied === false ? <Txt variant="caption">Kopieren ging nicht – halte die Adresse gedrückt, um sie zu markieren.</Txt> : null}
      <Txt variant="caption">Leite eine Bestellbestätigung an diese Adresse weiter. Die Teile erscheinen hier meist nach wenigen Sekunden.</Txt>
    </Card>
  );
}

const GUIDES: { id: string; title: string; once: string; auto: string }[] = [
  {
    id: 'gmail',
    title: 'Gmail',
    once: 'Bestellbestätigung öffnen → „⋯“ → „Weiterleiten“ → Adresse einfügen → Senden.',
    auto: 'Automatisch: In Gmail im Browser unter Einstellungen → „Weiterleitung und POP/IMAP“ die Adresse hinzufügen. Den Bestätigungscode von Google zeigen wir dir hier an. Danach einen Filter anlegen, z. B. Betreff enthält „Bestellbestätigung“ → weiterleiten.',
  },
  {
    id: 'apple',
    title: 'Apple Mail (iPhone)',
    once: 'Bestellbestätigung öffnen → Pfeil unten → „Weiterleiten“ → Adresse einfügen → Senden.',
    auto: 'Automatisch: Auf icloud.com unter Mail → Einstellungen → Regeln eine Regel anlegen, die Mails deiner Shops weiterleitet.',
  },
  {
    id: 'outlook',
    title: 'Outlook',
    once: 'Bestellbestätigung öffnen → „⋯“ → „Weiterleiten“ → Adresse einfügen → Senden.',
    auto: 'Automatisch: Auf outlook.com unter Einstellungen → E-Mail → Regeln eine Regel „Weiterleiten an“ anlegen.',
  },
  {
    id: 'gmx',
    title: 'GMX und Web.de',
    once: 'Bestellbestätigung öffnen → „Weiterleiten“ → Adresse einfügen → Senden.',
    auto: 'Automatisch: Unter Einstellungen → Filterregeln eine Regel „weiterleiten an“ anlegen (je nach Tarif verfügbar).',
  },
];

function HowTo() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View style={styles.block}>
      <Txt variant="label" muted>
        So leitest du weiter
      </Txt>
      <Card style={styles.howto}>
        {GUIDES.map((g, i) => {
          const isOpen = open === g.id;
          return (
            <View key={g.id} style={i > 0 && styles.howtoDivider}>
              <Pressable
                testID={`mail-howto-${g.id}`}
                accessibilityRole="button"
                accessibilityLabel={`Anleitung ${g.title}`}
                accessibilityState={{ expanded: isOpen }}
                onPress={() => setOpen(isOpen ? null : g.id)}
                style={({ pressed }) => [styles.howtoRow, pressed && { opacity: 0.7 }]}>
                <Txt variant="button" style={styles.flex}>
                  {g.title}
                </Txt>
                <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
              </Pressable>
              {isOpen ? (
                <View style={styles.howtoBody}>
                  <Txt variant="small">{g.once}</Txt>
                  <Txt variant="small" muted>
                    {g.auto}
                  </Txt>
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>
    </View>
  );
}

function AddressActions() {
  const [busy, setBusy] = useState<'new' | 'off' | null>(null);
  const run = async (kind: 'new' | 'off') => {
    const ok =
      kind === 'new'
        ? await confirmAction('Neue Adresse erzeugen?', 'Die bisherige Adresse nimmt danach keine Mails mehr an. Automatische Weiterleitungen musst du anpassen.', 'Neue Adresse')
        : await confirmAction('Adresse abschalten?', 'Mails an diese Adresse werden danach abgewiesen. Du kannst jederzeit eine neue erstellen.', 'Abschalten');
    if (!ok) return;
    setBusy(kind);
    try {
      await (kind === 'new' ? createAddress() : deleteAddress());
    } catch {
      // Status bleibt; erneut versuchen möglich
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={styles.actions}>
      <Button testID="mail-rotate" small variant="ghost" icon="refresh-circle-outline" label="Neue Adresse" loading={busy === 'new'} onPress={() => void run('new')} />
      <Button testID="mail-disable" small variant="ghost" icon="close-circle-outline" label="Abschalten" loading={busy === 'off'} onPress={() => void run('off')} />
    </View>
  );
}

// ── Teile warten ───────────────────────────────────────────────────────────────

function PendingList({ items, address, onDone }: { items: PendingMailItem[]; address: string; onDone: () => void }) {
  const router = useRouter();
  const garments = useWardrobe((s) => s.garments);
  // Schon im Schrank (gleiche Produktseite): nicht vorab angehakt – auch bei Teilen, die erst während des Ansehens eintreffen.
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(() => new Set());
  const arrived = ownedToUntick(items, seen, (i) => isInWardrobe(i.item, garments));
  if (arrived) {
    setSeen(arrived.seen);
    if (arrived.untick.length) setUnticked(new Set([...unticked, ...arrived.untick]));
  }
  const ticked = items.filter((i) => !unticked.has(i.id));
  const rest = items.filter((i) => unticked.has(i.id));
  const own = garments.filter((g) => !g.demo).length;
  const room = canAddGarment(own);
  const canImport = isQuickImportAvailable();
  const toggle = (id: string) =>
    setUnticked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const shops = [...new Set(items.map((i) => i.item.shop).filter(Boolean))];
  const batches = new Set(items.map((i) => i.batch ?? i.id)).size;
  const n = ticked.length;
  // Übernehmen: angehakte in den Schrank, nicht angehakte verwerfen – sonst meldet sich der Rest immer wieder.
  const accept = () => {
    if (!acceptMailItems(ticked.map((i) => i.id))) return;
    if (rest.length) void dismissMailItems(rest.map((i) => i.id));
    onDone();
  };
  const dismissRest = async () => {
    const ok = await confirmAction(
      rest.length === 1 ? '1 Teil verwerfen?' : `${rest.length} Teile verwerfen?`,
      'Die nicht angehakten Teile werden aus der Liste entfernt.',
      'Verwerfen',
    );
    if (ok) await dismissMailItems(rest.map((i) => i.id));
  };
  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.content} testID="mail-pending">
        <Txt variant="display">
          {items.length === 1 ? 'Ein Teil aus deiner Bestellung' : `${items.length} Teile aus ${batches > 1 ? 'deinen Bestellungen' : 'deiner Bestellung'}`}
        </Txt>
        <Txt muted>
          {shops.length ? `Von ${shops.join(', ')}. ` : ''}Hake an, was du behalten hast. Du kannst alles später im Teil noch ändern.
        </Txt>
        <View style={styles.list}>
          {items.map((p) => (
            <PendingRow key={p.id} pending={p} checked={!unticked.has(p.id)} owned={isInWardrobe(p.item, garments)} onToggle={() => toggle(p.id)} />
          ))}
        </View>
        {rest.length ? (
          <View style={styles.actions}>
            <TextLink testID="mail-dismiss-rest" label={`Nicht angehakte verwerfen (${rest.length})`} onPress={() => void dismissRest()} />
          </View>
        ) : null}
        <Privacy />
        <Txt variant="caption" center>
          Weitere Bestellungen an {address}
        </Txt>
      </ScrollView>
      <View style={styles.footer}>
        {!room.ok ? (
          <Notice
            style={styles.notice}
            icon="albums-outline"
            text={room.reason === 'trial' ? 'Deine Testphase ist vorbei. Mit einem Abo kommen neue Teile in den Schrank.' : 'Dein Schrank ist voll.'}
            action={<TextLink testID="mail-open-plans" label="Abo" accessibilityLabel="Abo-Stufen ansehen" color={colors.warningText} onPress={() => router.push('/plans' as never)} />}
          />
        ) : !canImport ? (
          <Notice style={styles.notice} icon="key-outline" text="Für die Übernahme fehlt der KI-Zugang." />
        ) : null}
        <Button
          testID="mail-accept"
          icon="add"
          label={n === 0 ? 'Nichts ausgewählt' : n === 1 ? '1 Teil in den Schrank' : `${n} Teile in den Schrank`}
          disabled={n === 0 || !room.ok || !canImport}
          onPress={accept}
        />
        {n > 0 && rest.length ? (
          <Txt variant="caption" center testID="mail-accept-hint">
            {rest.length === 1 ? 'Das nicht angehakte Teil wird dabei verworfen.' : `Die ${rest.length} nicht angehakten Teile werden dabei verworfen.`}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

function PendingRow({ pending, checked, owned, onToggle }: { pending: PendingMailItem; checked: boolean; owned: boolean; onToggle: () => void }) {
  const { item } = pending;
  const details = [item.colors?.[0], item.size ? `Größe ${item.size}` : undefined, item.quantity && item.quantity > 1 ? `${item.quantity} Stück` : undefined].filter(Boolean).join(' · ');
  return (
    <Pressable
      testID={`mail-item-${pending.id}`}
      accessibilityRole="checkbox"
      accessibilityLabel={[item.brand, item.name, item.size ? `Größe ${item.size}` : '', item.price != null ? formatPrice(item.price) : ''].filter(Boolean).join(', ')}
      accessibilityState={{ checked }}
      onPress={onToggle}
      style={({ pressed }) => [styles.row, checked && styles.rowChecked, pressed && { opacity: 0.85 }]}>
      <View style={styles.thumb}>
        <Image source={{ uri: pending.imageUri }} style={styles.thumbImage} resizeMode="contain" accessibilityIgnoresInvertColors />
      </View>
      <View style={styles.rowText}>
        <Txt variant="label" numberOfLines={1}>
          {item.brand || item.shop || 'Bestellung'}
        </Txt>
        <Txt variant="small" numberOfLines={2}>
          {item.name}
        </Txt>
        {details ? (
          <Txt variant="caption" numberOfLines={1}>
            {details}
          </Txt>
        ) : null}
        {item.price != null ? (
          <Txt variant="button" style={styles.price}>
            {formatPrice(item.price)}
          </Txt>
        ) : null}
        {owned ? (
          <Txt variant="caption" style={{ color: colors.highlight }}>
            Schon in deinem Schrank
          </Txt>
        ) : null}
      </View>
      <View style={[styles.check, checked && styles.checkOn]}>{checked ? <Ionicons name="checkmark" size={18} color={colors.onAccent} /> : null}</View>
    </Pressable>
  );
}

const THUMB_W = 84;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 56 },
  headerTitle: { flex: 1, textAlign: 'center' },
  headerSide: { width: sizes.icon },
  content: { paddingHorizontal: GUTTER, paddingTop: spacing.sm, paddingBottom: spacing.xxl, gap: spacing.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  steps: { gap: spacing.lg, marginTop: spacing.xs },
  step: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  stepIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  notice: { marginHorizontal: 0 },
  noOrder: { gap: spacing.sm },
  privacy: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.likeBg },
  addressCard: { gap: spacing.sm },
  address: { flexWrap: 'wrap' },
  block: { gap: spacing.sm },
  howto: { paddingVertical: 0, paddingHorizontal: 0 },
  howtoDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  howtoRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: spacing.lg },
  howtoBody: { gap: spacing.xs, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md, flexWrap: 'wrap' },
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    paddingRight: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  rowChecked: { borderColor: colors.text },
  thumb: { width: THUMB_W, aspectRatio: 3 / 4, borderRadius: radius.sm, backgroundColor: colors.tile, overflow: 'hidden' },
  thumbImage: { width: '100%', height: '100%' },
  rowText: { flex: 1, gap: spacing.xxs },
  price: { marginTop: spacing.xxs },
  check: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  footer: { paddingHorizontal: GUTTER, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.bg },
});

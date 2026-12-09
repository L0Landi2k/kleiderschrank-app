import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Notice, Screen, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import {
  canDo,
  CLAIM_REASON_LABEL,
  CLAIM_REASONS,
  claimNeedsPhotos,
  DISCOUNT_STEPS,
  discountRefundCents,
  formatCents,
  MARKET,
  ORDER_STATUS_LABEL,
  type ClaimReason,
  type OrderAction,
} from '@/domain/market';
import {
  errorText,
  fetchMessages,
  fetchOrder,
  orderAction,
  rateOrder,
  sendMessage,
  uploadClaimPhoto,
  type Claim,
  type Listing,
  type Message,
  type Order,
} from '@/services/market';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { ListingPhoto, PhotoStrip, pickPhotos, timeLeft, TopBar } from './parts';

/** Was als Nächstes zu tun ist, je Rolle und Status (kurz, in Du-Form). */
function nextStep(o: Order): string | null {
  const buyer = o.role === 'buyer';
  switch (o.status) {
    case 'pending_payment':
      return buyer ? 'Bitte die Zahlung abschließen. Ohne Zahlung wird die Reservierung nach einer Stunde aufgehoben.' : null;
    case 'paid':
      return buyer ? 'Der Verkäufer hat 5 Tage Zeit zum Versenden, sonst bekommst du dein Geld automatisch zurück.' : 'Bitte innerhalb von 5 Tagen versenden und die Sendungsnummer eintragen.';
    case 'shipped':
    case 'delivered':
      return buyer
        ? 'Prüf das Teil nach der Ankunft. Ist alles in Ordnung, gib es frei. Ohne Meldung wird es 3 Tage nach Zustellung automatisch freigegeben.'
        : 'Die Käuferin prüft das Teil. Spätestens 3 Tage nach Zustellung wird es automatisch freigegeben.';
    case 'released':
      return buyer ? 'Danke! Der Kauf ist abgeschlossen.' : 'Freigegeben. Die Auszahlung folgt nach einem Tag.';
    case 'claimed':
      return buyer ? 'Der Verkäufer hat 48 Stunden Zeit zu antworten. Ohne Antwort gilt deine Reklamation als anerkannt.' : 'Bitte innerhalb von 48 Stunden reagieren. Ohne Antwort gilt die Reklamation als anerkannt.';
    case 'disputed':
      return 'Unser Support prüft die Fotos und meldet sich innerhalb von 48 Stunden.';
    case 'claim_valid':
      return buyer ? 'Die Reklamation ist berechtigt. Der Verkäufer bietet gleich einen Preisnachlass oder die Rücknahme an.' : 'Biete einen Preisnachlass an oder nimm das Teil zurück.';
    case 'offer_discount':
      return buyer ? 'Nimmst du den Preisnachlass an? Wenn nicht, schickst du das Teil zurück und bekommst alles erstattet.' : 'Die Käuferin entscheidet über deinen Nachlass.';
    case 'return_requested':
      return buyer ? 'Bitte schick das Teil innerhalb von 5 Tagen zurück und trag die Sendungsnummer ein.' : 'Die Käuferin schickt das Teil zurück.';
    case 'return_shipped':
      return buyer ? 'Sobald der Verkäufer den Eingang bestätigt, bekommst du dein Geld zurück.' : 'Bitte den Eingang der Rücksendung bestätigen.';
    case 'frozen':
      return 'Diese Bestellung wird gerade geprüft.';
    default:
      return null;
  }
}

export function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<{ order: Order; listing: Listing; claim: Claim | null } | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState<string | null>(null);
  const [tracking, setTracking] = useState('');
  const [note, setNote] = useState('');
  const [chat, setChat] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [reason, setReason] = useState<ClaimReason | undefined>();
  const [claimText, setClaimText] = useState('');
  const [claimPhotos, setClaimPhotos] = useState<string[]>([]);
  const [rated, setRated] = useState(false);

  const load = async () => {
    if (!id) return;
    try {
      setData(await fetchOrder(id));
      setMessages(await fetchMessages(id));
    } catch (e) {
      setError(errorText(e));
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  if (!data) {
    return (
      <Screen>
        <TopBar title="Bestellung" testID="order" fallback="/market/mine" />
        <View style={styles.content}>{error ? <Notice tone="error" text={error} /> : <Txt muted>Wird geladen …</Txt>}</View>
      </Screen>
    );
  }

  const { order: o, listing: l } = data;
  const can = (a: OrderAction) => canDo(a, o.role, o.status);

  const run = async (action: OrderAction, body: Record<string, unknown> = {}) => {
    setBusy(action);
    setError(undefined);
    try {
      const order = await orderAction(o.id, action, body);
      setData((d) => (d ? { ...d, order } : d));
      setTracking('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const submitClaim = async () => {
    if (!reason) return;
    setBusy('claim');
    setError(undefined);
    try {
      for (let i = 0; i < claimPhotos.length; i++) await uploadClaimPhoto(o.id, i + 1, claimPhotos[i]);
      const order = await orderAction(o.id, 'claim', { reason, text: claimText });
      setData((d) => (d ? { ...d, order } : d));
      setClaiming(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    const text = chat.trim();
    if (!text) return;
    setError(undefined);
    try {
      setMessages(await sendMessage(o.id, text));
      setChat('');
    } catch (e) {
      setError(errorText(e));
    }
  };

  const left = timeLeft(o.deadline);
  const step = nextStep(o);
  const photosNeeded = reason ? (claimNeedsPhotos(reason) ? MARKET.minClaimPhotos : 0) : MARKET.minClaimPhotos;

  return (
    <Screen>
      <TopBar title="Bestellung" testID="order" fallback="/market/mine" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="order-scroll">
        <View style={styles.head}>
          <ListingPhoto id={l.id} n={l.hasCover ? 0 : 1} style={styles.thumb} contain={l.hasCover} />
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <Txt variant="button">{l.title}</Txt>
            <Txt variant="headline" testID="order-status">
              {ORDER_STATUS_LABEL[o.status]}
            </Txt>
            {left ? <Txt variant="caption">{left}</Txt> : null}
          </View>
        </View>
        {step ? <Notice tone="info" text={step} /> : null}

        <Card soft style={styles.card}>
          <Txt variant="small">
            Preis {formatCents(o.priceCents)}
            {o.shippingCents ? ` + Versand ${formatCents(o.shippingCents)}` : ''}
            {o.discountPercent ? ` · Nachlass ${o.discountPercent} %` : ''}
          </Txt>
          {o.role === 'seller' ? <Txt variant="small">Gebühr {formatCents(o.feeCents)} · Du bekommst {formatCents(o.payoutCents)}</Txt> : null}
          {o.refundedCents ? <Txt variant="small">Erstattet: {formatCents(o.refundedCents)}</Txt> : null}
          {o.tracking ? <Txt variant="small">Sendungsnummer: {o.tracking}</Txt> : null}
          {o.returnTracking ? <Txt variant="small">Rücksendung: {o.returnTracking}</Txt> : null}
        </Card>

        {data.claim ? (
          <Card soft style={styles.card}>
            <Txt variant="label" muted>
              Reklamation
            </Txt>
            <Txt variant="small">
              {CLAIM_REASON_LABEL[data.claim.reason]}: {data.claim.text}
            </Txt>
            <Txt variant="caption">{data.claim.photo_count} Fotos</Txt>
            {data.claim.seller_note ? <Txt variant="caption">Verkäufer: {data.claim.seller_note}</Txt> : null}
          </Card>
        ) : null}

        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}

        {/* Verkäufer */}
        {can('ship') || can('return_ship') ? (
          <TextField testID="order-tracking" accessibilityLabel="Sendungsnummer" value={tracking} onChangeText={setTracking} placeholder="Sendungsnummer" autoCapitalize="characters" />
        ) : null}
        {can('ship') ? <Button testID="order-ship" icon="cube-outline" label="Versendet" onPress={() => void run('ship', { tracking })} loading={busy === 'ship'} disabled={tracking.trim().length < 6} /> : null}
        {can('claim_accept') ? (
          <>
            <Button testID="order-claim-accept" label="Reklamation anerkennen" onPress={() => void run('claim_accept')} loading={busy === 'claim_accept'} />
            <TextField testID="order-dispute-note" accessibilityLabel="Begründung für den Widerspruch" value={note} onChangeText={setNote} placeholder="Warum stimmt die Reklamation nicht?" multiline />
            <Button testID="order-claim-dispute" variant="outline" label="Widersprechen (Support prüft)" onPress={() => void run('claim_dispute', { note })} loading={busy === 'claim_dispute'} disabled={note.trim().length < 5} />
          </>
        ) : null}
        {can('offer_discount') ? (
          <>
            <Txt variant="label">Preisnachlass anbieten</Txt>
            <View style={styles.chips}>
              {DISCOUNT_STEPS.map((p) => (
                <Chip key={p} testID={`order-discount-${p}`} label={`${p} % (${formatCents(discountRefundCents(o.priceCents, p))} zurück)`} onPress={() => void run('offer_discount', { percent: p })} />
              ))}
            </View>
            <Button testID="order-offer-return" variant="outline" label="Teil zurücknehmen" onPress={() => void run('offer_return')} loading={busy === 'offer_return'} />
          </>
        ) : null}
        {can('return_received') ? <Button testID="order-return-received" label="Rücksendung angekommen" onPress={() => void run('return_received')} loading={busy === 'return_received'} /> : null}

        {/* Käuferin */}
        {can('accept') ? <Button testID="order-accept" icon="checkmark-circle-outline" label="Alles in Ordnung, freigeben" onPress={() => void run('accept')} loading={busy === 'accept'} /> : null}
        {can('received') ? <Button testID="order-received" variant="secondary" label="Paket ist angekommen" onPress={() => void run('received')} loading={busy === 'received'} /> : null}
        {can('claim') && !claiming ? <Button testID="order-claim-open" variant="outline" icon="alert-circle-outline" label="Problem melden" onPress={() => setClaiming(true)} /> : null}
        {can('claim') && claiming ? (
          <Card soft style={styles.card}>
            <Txt variant="label">Was stimmt nicht?</Txt>
            <View style={styles.chips}>
              {CLAIM_REASONS.map((r) => (
                <Chip key={r} testID={`order-reason-${r}`} label={CLAIM_REASON_LABEL[r]} selected={reason === r} onPress={() => setReason(r)} />
              ))}
            </View>
            {photosNeeded ? (
              <>
                <Txt variant="small">Bitte mindestens {photosNeeded} Fotos aufnehmen: das Etikett und den Mangel aus der Nähe. Die Inseratsfotos zum Vergleich siehst du oben.</Txt>
                <PhotoStrip uris={claimPhotos} onRemove={(i) => setClaimPhotos((p) => p.filter((_, j) => j !== i))} testID="order-claim-photo" />
                <Chip
                  testID="order-claim-camera"
                  icon="camera-outline"
                  label="Foto aufnehmen"
                  onPress={() =>
                    void pickPhotos(Platform.OS === 'web' ? 'library' : 'camera', MARKET.maxClaimPhotos - claimPhotos.length)
                      .then((u) => setClaimPhotos((p) => [...p, ...u].slice(0, MARKET.maxClaimPhotos)))
                      .catch((e) => setError(errorText(e)))
                  }
                />
              </>
            ) : null}
            <TextField testID="order-claim-text" accessibilityLabel="Kurze Beschreibung" value={claimText} onChangeText={setClaimText} placeholder="In einem Satz, z. B. „Loch am linken Ärmel“" multiline />
            <Button
              testID="order-claim-submit"
              label="Reklamation senden"
              onPress={() => void submitClaim()}
              loading={busy === 'claim'}
              disabled={!reason || claimText.trim().length < 5 || claimPhotos.length < photosNeeded}
            />
          </Card>
        ) : null}
        {can('discount_accept') ? (
          <>
            <Button testID="order-discount-accept" label={`Nachlass annehmen (${formatCents(discountRefundCents(o.priceCents, o.discountPercent))} zurück)`} onPress={() => void run('discount_accept')} loading={busy === 'discount_accept'} />
            <Button testID="order-discount-decline" variant="outline" label="Ablehnen und zurückschicken" onPress={() => void run('discount_decline')} loading={busy === 'discount_decline'} />
          </>
        ) : null}
        {can('return_ship') ? <Button testID="order-return-ship" label="Zurückgeschickt" onPress={() => void run('return_ship', { tracking })} loading={busy === 'return_ship'} disabled={tracking.trim().length < 6} /> : null}

        {(o.status === 'released' || o.status === 'paid_out') && !rated ? (
          <View style={styles.chips}>
            <Txt variant="small" style={{ alignSelf: 'center' }}>
              Bewerten:
            </Txt>
            {[1, 2, 3, 4, 5].map((s) => (
              <Chip key={s} testID={`order-rate-${s}`} label={'★'.repeat(s)} onPress={() => void rateOrder(o.id, s).then(() => setRated(true)).catch((e) => setError(errorText(e)))} />
            ))}
          </View>
        ) : null}

        <View style={styles.section}>
          <Txt variant="label">Nachrichten</Txt>
          {messages.map((m, i) => (
            <View key={`${m.at}-${i}`} style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
              <Txt variant="small" style={m.mine ? { color: colors.onAccent } : undefined}>
                {m.text}
              </Txt>
            </View>
          ))}
          <TextField
            testID="order-chat"
            accessibilityLabel="Nachricht schreiben"
            value={chat}
            onChangeText={setChat}
            placeholder="Nachricht"
            onSubmitEditing={() => void send()}
            returnKeyType="send"
            right={<Chip testID="order-chat-send" label="Senden" onPress={() => void send()} />}
          />
          <Txt variant="caption">Bezahlen und Kontakt nur über die App, sonst gilt der Käuferschutz nicht.</Txt>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  head: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  thumb: { width: 72, height: 96 },
  card: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  section: { marginTop: spacing.lg, gap: spacing.sm },
  bubble: { padding: spacing.sm, borderRadius: radius.md, maxWidth: '85%' },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.accent },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface },
});

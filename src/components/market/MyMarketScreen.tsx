import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Notice, Screen, Txt } from '@/components/ui';
import { formatCents, ORDER_STATUS_LABEL } from '@/domain/market';
import { t } from '@/i18n';
import { errorText, fetchMine, refreshMarketStatus, refreshSeller, removeListing, sellerOnboardUrl, useMarket, type Listing, type Order } from '@/services/market';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { ListingPhoto, timeLeft, TopBar } from './parts';

const LISTING_STATUS: Record<Listing['status'], string> = {
  draft: t('Entwurf'),
  active: t('Online'),
  reserved: t('Verkauft, läuft'),
  sold: t('Verkauft'),
  removed: t('Zurückgezogen'),
};

/** Eigene Inserate, Käufe und Verkäufe; Einrichtung des Auszahlungskontos. */
export function MyMarketScreen() {
  const router = useRouter();
  const status = useMarket((s) => s.status);
  const [data, setData] = useState<{ listings: Listing[]; orders: Order[] } | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(undefined);
    try {
      setData(await fetchMine());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onboard = async () => {
    try {
      await WebBrowser.openBrowserAsync(await sellerOnboardUrl());
      await refreshSeller();
      await refreshMarketStatus();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const withdraw = async (id: string) => {
    try {
      await removeListing(id);
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const buying = data?.orders.filter((o) => o.role === 'buyer') ?? [];
  const selling = data?.orders.filter((o) => o.role === 'seller') ?? [];
  const openOrder = (id: string) => router.push({ pathname: '/market/order/[id]', params: { id } } as never);

  return (
    <Screen>
      <TopBar title={t('Meine Käufe und Verkäufe')} testID="mine" fallback="/market" />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />} testID="mine-scroll">
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}

        {status?.canTrade && !status.seller?.payoutsEnabled ? (
          <Card soft style={styles.card}>
            <Txt variant="button">{t('Auszahlungskonto einrichten')}</Txt>
            <Txt variant="small" muted>
              {t('Damit wir dir Verkäufe auszahlen können, prüft unser Zahlungsdienst einmal deinen Ausweis und deine IBAN. Wir selbst speichern keine Ausweisdaten.')}
            </Txt>
            <Button testID="mine-onboard" small icon="card-outline" label={t('Jetzt einrichten')} onPress={() => void onboard()} />
          </Card>
        ) : null}

        <Section title={t('Verkäufe')}>
          {selling.length ? selling.map((o) => <OrderRow key={o.id} order={o} onPress={() => openOrder(o.id)} />) : <Txt muted>{t('Noch keine.')}</Txt>}
        </Section>
        <Section title={t('Käufe')}>
          {buying.length ? buying.map((o) => <OrderRow key={o.id} order={o} onPress={() => openOrder(o.id)} />) : <Txt muted>{t('Noch keine.')}</Txt>}
        </Section>
        <Section title={t('Meine Inserate')}>
          {data?.listings.length ? (
            data.listings.map((l) => (
              <View key={l.id} style={styles.row}>
                <Pressable
                  testID={`mine-listing-${l.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('{title} öffnen', { title: l.title })}
                  onPress={() => router.push({ pathname: '/market/[id]', params: { id: l.id } } as never)}
                  style={styles.rowMain}>
                  <ListingPhoto id={l.id} n={l.hasCover ? 0 : 1} style={styles.thumb} contain={l.hasCover} />
                  <View style={{ flex: 1, gap: spacing.xxs }}>
                    <Txt variant="button" numberOfLines={1}>
                      {l.title}
                    </Txt>
                    <Txt variant="caption">
                      {formatCents(l.priceCents)} · {LISTING_STATUS[l.status]}
                    </Txt>
                  </View>
                </Pressable>
                {l.status === 'active' || l.status === 'draft' ? <Chip testID={`mine-withdraw-${l.id}`} label={t('Zurückziehen')} onPress={() => void withdraw(l.id)} /> : null}
              </View>
            ))
          ) : (
            <Txt muted>{t('Aussortierte Teile kannst du im Schrank unter „Verkaufshilfe“ anbieten.')}</Txt>
          )}
        </Section>
      </ScrollView>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Txt variant="label">{title}</Txt>
      {children}
    </View>
  );
}

function OrderRow({ order, onPress }: { order: Order; onPress: () => void }) {
  const left = timeLeft(order.deadline);
  return (
    <Pressable
      testID={`mine-order-${order.id}`}
      accessibilityRole="button"
      accessibilityLabel={t('Bestellung öffnen, {status}', { status: ORDER_STATUS_LABEL[order.status] })}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}>
      <ListingPhoto id={order.listingId} n={0} style={styles.thumb} contain />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Txt variant="button">{ORDER_STATUS_LABEL[order.status]}</Txt>
        <Txt variant="caption">
          {order.role === 'seller' ? t('Du bekommst {amount}', { amount: formatCents(order.payoutCents) }) : t('Bezahlt {amount}', { amount: formatCents(order.priceCents + order.shippingCents) })}
          {left ? ` · ${left}` : ''}
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  card: { gap: spacing.sm },
  section: { marginTop: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.md, minHeight: 44 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 56, height: 72 },
});

import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Button, Chip, EmptyState, Notice, Screen, Txt } from '@/components/ui';
import { CATEGORY_LABEL } from '@/domain/catalog';
import { rankListings } from '@/domain/marketMatch';
import { CATEGORIES, type Category } from '@/domain/types';
import { t } from '@/i18n';
import { errorText, fetchFeed, refreshMarketStatus, useMarket, type Listing } from '@/services/market';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { ListingPhoto, PriceLine, TopBar } from './parts';

/**
 * Marktplatz „Für dich“: Inserate anderer, auf dem Gerät nach Passung zum eigenen Schrank sortiert
 * (Stil, Farben, Lücken, Größe). Der Schrank verlässt dafür das Handy nicht.
 */
export function MarketFeedScreen() {
  const router = useRouter();
  const garments = useActiveGarments();
  const prefs = useWardrobe((s) => s.prefs);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const status = useMarket((s) => s.status);
  const [category, setCategory] = useState<Category | undefined>();
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(undefined);
    try {
      await refreshMarketStatus();
      setListings(await fetchFeed(category));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [category]);

  const ranked = listings ? rankListings(listings.map((l) => ({ ...l.traits, id: l.id, listing: l })), garments, prefs, wardrobeType) : [];

  return (
    <Screen>
      <TopBar title={t('Marktplatz')} testID="market" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
        testID="market-feed">
        <Txt variant="headline">{t('Für dich ausgesucht')}</Txt>
        <Txt muted>{t('Aussortierte Teile anderer, sortiert nach deinem Stil. Probier sie vor dem Kauf auf deinem Modell an. Käuferschutz ist immer inklusive.')}</Txt>
        {status?.enabled && !status.canTrade ? (
          <Notice
            text={status.denial === 'banned' ? t('Dein Konto ist für den Marktplatz gesperrt.') : t('Kaufen und Verkaufen geht mit Plus oder Premium. Stöbern und Anprobieren kannst du jederzeit.')}
            action={status.denial === 'subscription' ? <Chip testID="market-plans" label={t('Abos')} onPress={() => router.push('/plans' as never)} /> : undefined}
          />
        ) : null}
        <Button testID="market-mine" variant="secondary" small icon="receipt-outline" label={t('Meine Käufe und Verkäufe')} onPress={() => router.push('/market/mine' as never)} />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip testID="market-cat-all" label={t('Alle')} selected={!category} onPress={() => setCategory(undefined)} />
          {CATEGORIES.map((c) => (
            <Chip key={c} testID={`market-cat-${c}`} label={CATEGORY_LABEL[c]} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>

        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
        {listings && !ranked.length ? <EmptyState icon="pricetags-outline" title={t('Noch nichts da')} text={t('Sobald jemand passende Teile anbietet, erscheinen sie hier.')} /> : null}

        <View style={styles.grid}>
          {ranked.map((r) => (
            <Pressable
              key={r.id}
              testID={`market-listing-${r.id}`}
              accessibilityRole="button"
              accessibilityLabel={t('{title} öffnen', { title: r.listing.title })}
              onPress={() => router.push({ pathname: '/market/[id]', params: { id: r.id } } as never)}
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
              <ListingPhoto id={r.id} n={r.listing.hasCover ? 0 : 1} style={styles.cover} contain={r.listing.hasCover} />
              <View style={styles.cardBody}>
                <Txt variant="button" numberOfLines={2}>
                  {r.listing.title}
                </Txt>
                <PriceLine priceCents={r.listing.priceCents} shippingCents={r.listing.shippingCents} />
                {[r.listing.traits.size, r.listing.traits.brand].filter(Boolean).length ? (
                  <Txt variant="caption" muted numberOfLines={1}>
                    {[r.listing.traits.size && t('Gr. {size}', { size: r.listing.traits.size }), r.listing.traits.brand].filter(Boolean).join(' · ')}
                  </Txt>
                ) : null}
                {r.match.eligible ? (
                  <Badge tone={r.match.score >= 60 ? 'success' : 'neutral'} label={r.match.reasons[0] ?? t('{score} % Passung', { score: r.match.score })} />
                ) : (
                  <Txt variant="caption" muted>
                    {t('Andere Größe als deine')}
                  </Txt>
                )}
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  chips: { gap: spacing.sm, paddingVertical: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  card: { flexBasis: '46%', flexGrow: 1, maxWidth: 340, borderRadius: radius.md, backgroundColor: colors.bg },
  cover: { width: '100%', aspectRatio: 3 / 4 },
  cardBody: { paddingVertical: spacing.sm, gap: spacing.xs },
});

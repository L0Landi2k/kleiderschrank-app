import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Notice, Screen, Txt } from '@/components/ui';
import { Field, TextField } from '@/components/wardrobe/fields';
import { parsePrice } from '@/components/wardrobe/GarmentForm';
import { formatCents, MARKET, marketFeeCents, sellerPayoutCents } from '@/domain/market';
import { estimateResale, listingText } from '@/domain/resale';
import { errorText, publishGarment, RUNS_SIZE, RUNS_SIZE_LABEL, useMarket, WORN_FIT, WORN_FIT_LABEL, type RunsSize, type WornFit } from '@/services/market';
import { useGarment, useWardrobe } from '@/store/wardrobe';
import { MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { PhotoStrip, pickPhotos, TopBar } from './parts';

const SHIPPING_OPTIONS = [0, 399, 499, 699] as const;

/**
 * Teil auf dem Marktplatz anbieten. Merkmale kommen aus der Erkennung, das Shop-Foto wird
 * Titelbild. Pflicht sind 3 echte Fotos (Vorderseite, Rückseite, Etikett) – sie sind bei
 * einer Reklamation der Vergleichsmaßstab.
 */
export function SellScreen() {
  const { garment: garmentId } = useLocalSearchParams<{ garment: string }>();
  const router = useRouter();
  const garment = useGarment(garmentId);
  const status = useMarket((s) => s.status);
  const estimate = garment ? estimateResale(garment) : null;
  const suggestion = garment ? listingText(garment) : null;
  const [title, setTitle] = useState(suggestion?.title ?? '');
  const [description, setDescription] = useState(suggestion?.body ?? '');
  const [priceText, setPriceText] = useState(estimate ? String(estimate.mid) : '');
  const [shipping, setShipping] = useState<number>(499);
  const [runsSize, setRunsSize] = useState<RunsSize | undefined>();
  const [wornFit, setWornFit] = useState<WornFit | undefined>();
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();

  if (!garment) {
    return (
      <Screen>
        <TopBar title="Verkaufen" testID="sell" fallback="/market" />
        <View style={styles.content}>
          <Notice tone="error" text="Teil nicht gefunden." />
        </View>
      </Screen>
    );
  }

  const price = parsePrice(priceText);
  const priceCents = price != null ? Math.round(price * 100) : 0;
  const priceOk = priceCents >= MARKET.minPriceCents && priceCents <= MARKET.maxPriceCents;
  const enoughPhotos = photos.length >= MARKET.minPhotos;

  const add = async (source: 'camera' | 'library') => {
    setError(undefined);
    try {
      const more = await pickPhotos(source, MARKET.maxPhotos - photos.length);
      setPhotos((p) => [...p, ...more].slice(0, MARKET.maxPhotos));
    } catch (e) {
      setError(errorText(e));
    }
  };

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const listing = await publishGarment({ garment, title, description, priceCents, shippingCents: shipping, runsSize, wornFit, photos, onProgress: setProgress });
      if (!garment.archivedAt) useWardrobe.getState().updateGarment(garment.id, { archivedAt: Date.now() });
      router.replace({ pathname: '/market/[id]', params: { id: listing.id } } as never);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      setProgress(undefined);
    }
  };

  return (
    <Screen>
      <TopBar title="Verkaufen" testID="sell" fallback="/market" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="sell-scroll">
        {status && !status.canTrade ? (
          <Notice text="Verkaufen geht mit Plus oder Premium." action={<Chip testID="sell-plans" label="Abos" onPress={() => router.push('/plans' as never)} />} />
        ) : null}

        <Field label="Titel">
          <TextField testID="sell-title" accessibilityLabel="Titel" value={title} onChangeText={setTitle} maxLength={80} />
        </Field>
        <Field label="Beschreibung" hint="Mängel ehrlich nennen, das schützt dich bei Reklamationen.">
          <TextField testID="sell-description" accessibilityLabel="Beschreibung" value={description} onChangeText={setDescription} multiline maxLength={1000} />
        </Field>
        <Field label="Preis" hint={estimate ? `Unsere Schätzung: ca. ${estimate.low}–${estimate.high} €` : undefined}>
          <TextField testID="sell-price" accessibilityLabel="Preis in Euro" value={priceText} onChangeText={setPriceText} keyboardType="decimal-pad" right={<Txt muted>€</Txt>} />
        </Field>
        <Field label="Versand">
          <View style={styles.chips}>
            {SHIPPING_OPTIONS.map((c) => (
              <Chip key={c} testID={`sell-shipping-${c}`} label={c ? formatCents(c) : 'Inklusive'} selected={shipping === c} onPress={() => setShipping(c)} />
            ))}
          </View>
        </Field>
        <Field label="Passform" hint="Hilft Käufern bei der Anprobe und der Größenwahl.">
          <View style={styles.chips}>
            {RUNS_SIZE.map((r) => (
              <Chip key={r} testID={`sell-runs-${r}`} label={RUNS_SIZE_LABEL[r]} selected={runsSize === r} onPress={() => setRunsSize(r)} />
            ))}
          </View>
          <View style={styles.chips}>
            {WORN_FIT.map((w) => (
              <Chip key={w} testID={`sell-worn-${w}`} label={WORN_FIT_LABEL[w]} selected={wornFit === w} onPress={() => setWornFit(w)} />
            ))}
          </View>
        </Field>

        <Field label="Echte Fotos" hint={`Mindestens ${MARKET.minPhotos}: Vorderseite, Rückseite und Etikett mit Größe. Mängel bitte aus der Nähe.`}>
          <PhotoStrip uris={photos} onRemove={(i) => setPhotos((p) => p.filter((_, j) => j !== i))} testID="sell-photo" />
          <View style={styles.chips}>
            <Chip testID="sell-camera" icon="camera-outline" label="Foto aufnehmen" onPress={() => void add('camera')} />
            <Chip testID="sell-library" icon="images-outline" label="Aus Galerie" onPress={() => void add('library')} />
          </View>
          <Txt variant="caption">Das Shop-Foto aus deinem Schrank wird zusätzlich als Titelbild gezeigt und als KI-Darstellung gekennzeichnet.</Txt>
        </Field>

        {priceOk ? (
          <Card soft style={styles.card}>
            <Txt variant="small">Verkaufspreis {formatCents(priceCents)}{shipping ? ` + Versand ${formatCents(shipping)}` : ''}</Txt>
            <Txt variant="small">Gebühr (10 % + 0,50 €) − {formatCents(marketFeeCents(priceCents))}</Txt>
            <Txt variant="button">Du bekommst {formatCents(sellerPayoutCents(priceCents, shipping))}</Txt>
            <Txt variant="caption">Auszahlung einen Tag, nachdem die Käuferin das Teil freigegeben hat (spätestens 3 Tage nach Zustellung).</Txt>
          </Card>
        ) : null}

        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
        {progress ? <Txt variant="caption" center>{progress}</Txt> : null}
        <Button
          testID="sell-submit"
          icon="pricetag-outline"
          label={enoughPhotos ? 'Inserat veröffentlichen' : `Noch ${MARKET.minPhotos - photos.length} Fotos nötig`}
          onPress={() => void submit()}
          loading={busy}
          disabled={!priceOk || !enoughPhotos || title.trim().length < 3 || !status?.canTrade}
        />
        <Txt variant="caption" center>Mit dem Veröffentlichen wird das Teil im Schrank aussortiert. Du kannst das Inserat zurückziehen, solange niemand gekauft hat.</Txt>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { gap: spacing.xs },
});

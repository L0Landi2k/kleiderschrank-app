import { aiLanguageNote } from '@/i18n/ai';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { SHOP_CUTS, SIZE_ADVICE, type ShopProductInfo } from '@/domain/shopProduct';
import { SHOP_VERDICTS } from '@/domain/shopCheck';
import { t } from '@/i18n';
import { useSettings } from '@/store/settings';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';
import { GarmentAnalysisSchema } from './garmentSchema';

/**
 * Shop-Anprobe: ein einziger Claude-Aufruf liest den Screenshot (Teil, Shop-Angaben,
 * Passform-Hinweise) und beurteilt das Teil gegen den eigenen Schrank und – falls
 * vorhanden – das persönliche Modell (Farbtyp).
 */

const ShopCheckSchema = z.object({
  garment: GarmentAnalysisSchema.omit({ condition: true, condition_notes: true }),
  shop: z
    .object({
      shop_name: z.string().describe('Name des Shops, falls im Bild erkennbar (Logo, Adresszeile); sonst leer'),
      product_name: z.string().describe('Produktname wie im Shop angezeigt; sonst leer'),
      price_eur: z.number().describe('Angezeigter Preis in Euro (bei Rabatt der reduzierte); 0, wenn nicht sichtbar'),
      cut: z.enum([...SHOP_CUTS, 'unknown']).describe('Schnitt laut Shop-Text (Slim/Regular/Relaxed=loose/Oversized); unknown ohne Angabe'),
      size_advice: z
        .enum([...SIZE_ADVICE, 'unknown'])
        .describe('„fällt klein aus“ = larger, „fällt groß aus“ = smaller, „fällt normal aus“ = true; unknown ohne Angabe'),
      model_height_cm: z.number().describe('Größe des Shop-Models in cm laut Text; 0 ohne Angabe'),
      model_size: z.string().describe('Größe, die das Model trägt, laut Text; sonst leer'),
      fit_notes: z.array(z.string()).describe('Weitere Passform-Hinweise aus dem Text in wenigen deutschen Worten, z. B. „körpernah“, „verkürzte Länge“'),
    })
    .describe('Nur Angaben, die im Screenshot als Text stehen – nichts erfinden'),
  feedback: z.object({
    verdict: z.enum(SHOP_VERDICTS).describe('match = passt zum bisherigen Stil, addition = neu, aber gut kombinierbar, exotic = ungewohnt, wenig Bezug zum Schrank'),
    score: z.number().describe('Gesamtnote 1–10: Wie sinnvoll ist das Teil für genau diesen Schrank?'),
    headline: z.string().describe('Ein kurzer Satz, höchstens zehn Worte, freundlich und ehrlich'),
    colors: z.string().describe('Ein bis zwei Sätze: Passen die Farben zum Schrank und, falls ein Foto der Person dabei ist, zu Haut-, Haar- und Augenfarbe?'),
    style: z.string().describe('Ein bis zwei Sätze: Passt der Stil zum Schrank oder ist es eher exotisch? Womit kombinieren?'),
    similar_ids: z.array(z.string()).describe('IDs sehr ähnlicher Teile aus dem Schrank (Doppelkauf-Warnung); sonst leer'),
    pair_ids: z.array(z.string()).describe('Zwei bis drei IDs aus dem Schrank, mit denen das Teil am besten aussieht (z. B. Hose und Schuhe zu einem Oberteil)'),
  }),
});
export type ShopCheck = z.infer<typeof ShopCheckSchema>;

const SYSTEM = `Du bist die Stilberatung einer Kleiderschrank-App. Die Nutzerin schickt einen Screenshot aus einem Online-Shop (z. B. H&M, Zara, Zalando) mit einem Teil, das sie vielleicht kaufen möchte. Auf dem Bild sind oft ein Shop-Model, Bedienelemente, Text, Preise und weitere Produkte zu sehen.

Aufgabe 1 – das Teil: Bestimme das eine Produkt, um das es geht (meist das größte Produktbild bzw. das zum Produktnamen passende). Beschreibe nur dieses Teil (nicht die übrige Kleidung des Models). bounding_box umrahmt dieses Teil im Bild, eng, ohne Text. Marke aus Logo oder Shop-Name, falls eindeutig (H&M, Zara …); est_new_price_eur = angezeigter Preis.

Aufgabe 2 – Shop-Angaben: Lies Preis, Produktname und Passform-Hinweise („Slim Fit“, „fällt klein aus“, „Das Model ist 1,78 m groß und trägt Größe S“) nur aus dem sichtbaren Text ab. Nichts erfinden.

Aufgabe 3 – Beurteilung für genau diesen Schrank: Ehrlich, konkret und kurz, auf Deutsch, Du-Form. Nenne passende Teile aus dem Schrank beim Namen (nicht mit ID im Text). Wenn sehr Ähnliches schon im Schrank ist, sag es. Ist ein Foto der Person dabei, beurteile, ob die Farbe ihr steht (Kontrast, warmer oder kühler Unterton); ohne Foto nur zum Schrank. „exotic“ ist kein Verbot: Manchmal ist ein ungewohntes Teil genau richtig – sag dann, wie es sich einfügen ließe.

Kategorien: tops (Shirts, Blusen, Hemden, Pullover, Strick), bottoms (Hosen, Jeans, Röcke, Shorts), dresses (Kleider, Jumpsuits), outerwear (Jacken, Mäntel, Blazer), shoes, bags, accessories (Gürtel, Schals, Mützen, Schmuck, Uhren). Farben wie eine Stylistin benennen (dunkles Blau = navy, Jeansstoff = denim).`;

export interface ShopCheckInput {
  screenshot: { base64: string; mime: 'image/jpeg' | 'image/png' };
  /** Persönliches Modell (für den Farbtyp), klein. */
  person?: { base64: string; mime: 'image/jpeg' | 'image/png' };
  /** Kurzfassung des Schranks (`wardrobeDigest`). */
  digest: string;
  /** Angaben, die schon bekannt sind (z. B. von der Browser-Erweiterung). */
  product?: ShopProductInfo;
  /** ID der Anprobe (Kosten-Protokoll). */
  ref: string;
}

export async function checkShopItem(input: ShopCheckInput): Promise<ShopCheck> {
  const client = await getAiClient('shop-check', input.ref);
  const { model } = useSettings.getState();
  const known = input.product && Object.keys(input.product).length ? `\n\nBereits bekannte Angaben von der Produktseite (verlässlich, übernehmen):\n${JSON.stringify(input.product)}` : '';
  const content: ({ type: 'image'; source: { type: 'base64'; media_type: 'image/jpeg' | 'image/png'; data: string } } | { type: 'text'; text: string })[] = [
    { type: 'text', text: 'Screenshot aus dem Shop:' },
    { type: 'image', source: { type: 'base64', media_type: input.screenshot.mime, data: input.screenshot.base64 } },
  ];
  if (input.person) {
    content.push({ type: 'text', text: 'Foto der Person (nur für die Farbberatung):' });
    content.push({ type: 'image', source: { type: 'base64', media_type: input.person.mime, data: input.person.base64 } });
  }
  content.push({ type: 'text', text: `Mein Kleiderschrank:\n${input.digest}${known}\n\nWie passt dieses Teil zu mir?` });
  const response = await client.messages.parse({
    model,
    max_tokens: 4000,
    system: SYSTEM + aiLanguageNote(),
    output_config: { effort: 'low', format: zodOutputFormat(ShopCheckSchema) },
    messages: [{ role: 'user', content }],
  });
  recordClaudeUsage('shop-check', model, response.usage, input.ref);
  if (response.stop_reason === 'refusal') throw new Error(t('Die KI konnte diesen Screenshot nicht auswerten.'));
  if (!response.parsed_output) throw new Error(t('Die KI hat keine auswertbare Antwort geliefert.'));
  return response.parsed_output;
}

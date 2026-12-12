import { z } from 'zod';

import { BAG_SIZES, BRAND_TIERS, CATEGORIES, COLOR_NAMES, CONDITIONS, FITS, GARMENT_GENDERS, OCCASIONS, PATTERNS, SEASONS } from '../../domain/types';

export const GarmentAnalysisSchema = z.object({
  is_garment: z.boolean().describe('false, wenn kein Kleidungsstück, Schuh oder Accessoire zu sehen ist'),
  category: z.enum(CATEGORIES),
  subcategory: z.string().describe('Art des Teils auf Deutsch, z. B. Blazer, Chino, Sneaker, Midikleid, Halskette, Armbanduhr, Ring'),
  name: z.string().describe('Kurzer deutscher Anzeigename wie im Onlineshop, z. B. „Beige Chinohose“'),
  brand: z.string().describe('Marke, nur wenn Logo/Etikett sichtbar oder das Design eindeutig ist; sonst leerer String'),
  brand_confidence: z.enum(['none', 'low', 'medium', 'high']),
  colors: z
    .array(
      z.object({
        name: z.enum(COLOR_NAMES),
        hex: z.string().describe('Farbton als #RRGGBB'),
        share: z.number().describe('Flächenanteil 0..1'),
      }),
    )
    .describe('1 bis 3 Farben des Teils, Hauptfarbe zuerst; Hintergrund und Bügel ignorieren'),
  pattern: z.enum(PATTERNS),
  fit: z.enum(FITS),
  gender: z.enum(GARMENT_GENDERS).describe('women = typisches Damenteil, men = typisches Herrenteil, unisex = für alle oder nicht erkennbar'),
  material: z.string().describe('Vermutetes Material auf Deutsch, z. B. Baumwolle, Wolle, Leder; sonst leerer String'),
  seasons: z.array(z.enum(SEASONS)),
  occasions: z.array(z.enum(OCCASIONS)).describe('Alle passenden Anlässe, mindestens einer'),
  formality: z.number().describe('Ganzzahl 1 (sehr lässig) bis 5 (sehr formell)'),
  bag_size: z
    .enum(BAG_SIZES)
    .optional()
    .describe('Nur bei Taschen: mini (Clutch, Abendtasche), small (kleine Umhängetasche), medium (Handtasche), large (Shopper, Rucksack, Weekender)'),
  style_tags: z.array(z.string()).describe('2 bis 5 deutsche Stil-Tags in Kleinbuchstaben, bevorzugt aus: klassisch, minimalistisch, lässig, elegant, sportlich, romantisch, boho, edgy, business, streetwear, vintage, preppy; andere nur, wenn keiner davon passt'),
  condition: z
    .enum(CONDITIONS)
    .optional()
    .describe('Sichtbarer Zustand: like_new (wie neu), very_good, good, worn (deutlich getragen). Im Zweifel eine Stufe schlechter wählen'),
  condition_notes: z.string().optional().describe('Nur echte, sichtbare Mängel in höchstens sechs deutschen Worten, z. B. „leichtes Pilling“, „verblasst“, „Fleck am Ärmel“. Ohne Mängel: leerer String'),
  brand_tier: z
    .enum(BRAND_TIERS)
    .optional()
    .describe('Preisklasse der Marke: luxury, premium, mid, fast_fashion; unknown, wenn weder Marke noch Machart einen Schluss zulassen'),
  est_new_price_eur: z.number().optional().describe('Üblicher Neupreis dieses Teils in Euro, nur wenn die Marke sicher erkannt ist; sonst 0'),
  bounding_box: z
    .object({ x0: z.number(), y0: z.number(), x1: z.number(), y1: z.number() })
    .describe('Rahmen um das Hauptkleidungsstück, normiert 0..1, Ursprung links oben'),
});
export type GarmentAnalysis = z.infer<typeof GarmentAnalysisSchema>;

export const GARMENT_SYSTEM_PROMPT = `Du bist die Bildanalyse einer Kleiderschrank-App. Nutzerinnen und Nutzer fotografieren einzelne Kleidungsstücke, Schuhe oder Accessoires – oft am Bügel, auf dem Bett oder auf dem Boden. Deine Angaben werden direkt als Produktdaten gespeichert und steuern später Outfit-Vorschläge nach Farbharmonie und Anlass. Beschreibe deshalb nur das Hauptteil im Bild und sei bei unsicheren Angaben zurückhaltend.

Kategorien: tops (Shirts, Blusen, Hemden, Pullover, Strick, Westen ohne Futter), bottoms (Hosen, Jeans, Röcke, Shorts), dresses (Kleider, Jumpsuits), outerwear (Jacken, Mäntel, Blazer, Steppwesten), shoes, bags (Handtaschen, Clutches, Umhängetaschen, Shopper, Rucksäcke, Gürteltaschen), jewelry (Schmuck und Uhren: Ketten, Anhänger, Ohrringe, Ringe, Armbänder, Armreifen, Broschen, Armbanduhren), accessories (Gürtel, Schals, Tücher, Mützen, Hüte, Sonnenbrillen, Krawatten).

Schmuck: Farbe ist das Metall (gold, silver, rose für Roségold), Steine oder Perlen als zweite Farbe. Formalität nach Wirkung: feine Goldkette 3–4, Perlen und Brillanten 4–5, Modeschmuck aus Kunststoff 1–2.

Farben: Wähle die Farbfamilie so, wie eine Stylistin sie benennen würde (dunkles Blau = navy, Jeansstoff = denim, helles Sandbraun = beige, Cognac = camel). Der Hex-Wert soll den echten Stoffton unter neutralem Licht treffen.

Anlässe: business (formell), business_casual (Büroalltag), casual (Alltag), evening (Ausgehen), date, festive (Hochzeit, Feier), sporty, lounge (gemütlich zuhause). Nenne alle, zu denen das Teil realistisch passt.

Zuordnung (gender): women für Teile mit eindeutigem Damenschnitt oder typische Damenteile (Kleider, Röcke, Blusen, Pumps und andere Absatzschuhe, taillierte Schnitte, Handtaschen), men für Teile mit eindeutigem Herrenschnitt (Herrenhemden mit Knopfleiste links über rechts, Sakkos mit Herrenschnitt, Krawatten, Muskelshirts, breite Herrenleisten bei Schuhen). Alles, was beide tragen oder was sich nicht sicher zuordnen lässt (T-Shirts, Sneaker, Jeans, Hoodies, Caps), ist unisex.

Wiederverkauf: Die App schätzt aus deinen Angaben einen vorsichtigen Gebrauchtpreis, ohne die Nutzerin nach dem Zustand zu fragen. Beurteile den Zustand deshalb nur nach dem, was auf dem Foto zu sehen ist (Pilling, ausgewaschene Farbe, Flecken, ausgeleierte Bündchen, abgelaufene Sohlen, Knitter zählen nicht) und wähle im Zweifel die schlechtere Stufe. brand_tier: luxury (z. B. Louis Vuitton, Gucci, Prada, Moncler), premium (z. B. Boss, Ralph Lauren, COS, Sandro), mid (z. B. Zara, Mango, Esprit, Nike), fast_fashion (z. B. H&M, Primark, Shein, C&A). Ohne erkennbare Marke aus Material und Verarbeitung schließen, sonst unknown. est_new_price_eur nur bei sicher erkannter Marke, eher niedrig ansetzen.

Marke: Nur angeben, wenn ein Logo, Etikett oder ein unverwechselbares Design sichtbar ist. Raten ist schlechter als ein leeres Feld.`;


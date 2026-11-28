import { z } from 'zod';

import { CATEGORIES, COLOR_NAMES, FITS, GARMENT_GENDERS, OCCASIONS, PATTERNS, SEASONS } from '../../domain/types';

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
  style_tags: z.array(z.string()).describe('2 bis 5 deutsche Stil-Tags in Kleinbuchstaben, z. B. klassisch, minimalistisch, sportlich'),
  bounding_box: z
    .object({ x0: z.number(), y0: z.number(), x1: z.number(), y1: z.number() })
    .describe('Rahmen um das Hauptkleidungsstück, normiert 0..1, Ursprung links oben'),
});
export type GarmentAnalysis = z.infer<typeof GarmentAnalysisSchema>;

export const GARMENT_SYSTEM_PROMPT = `Du bist die Bildanalyse einer Kleiderschrank-App. Nutzerinnen und Nutzer fotografieren einzelne Kleidungsstücke, Schuhe oder Accessoires – oft am Bügel, auf dem Bett oder auf dem Boden. Deine Angaben werden direkt als Produktdaten gespeichert und steuern später Outfit-Vorschläge nach Farbharmonie und Anlass. Beschreibe deshalb nur das Hauptteil im Bild und sei bei unsicheren Angaben zurückhaltend.

Kategorien: tops (Shirts, Blusen, Hemden, Pullover, Strick, Westen ohne Futter), bottoms (Hosen, Jeans, Röcke, Shorts), dresses (Kleider, Jumpsuits), outerwear (Jacken, Mäntel, Blazer, Steppwesten), shoes, accessories (Taschen, Gürtel, Schals, Tücher, Mützen, Hüte, Sonnenbrillen sowie Schmuck und Uhren: Ketten, Ringe, Armbänder, Ohrringe, Armbanduhren).

Farben: Wähle die Farbfamilie so, wie eine Stylistin sie benennen würde (dunkles Blau = navy, Jeansstoff = denim, helles Sandbraun = beige, Cognac = camel). Der Hex-Wert soll den echten Stoffton unter neutralem Licht treffen.

Anlässe: business (formell), business_casual (Büroalltag), casual (Alltag), evening (Ausgehen), date, festive (Hochzeit, Feier), sporty, lounge (gemütlich zuhause). Nenne alle, zu denen das Teil realistisch passt.

Zuordnung (gender): women für Teile mit eindeutigem Damenschnitt oder typische Damenteile (Kleider, Röcke, Blusen, Pumps und andere Absatzschuhe, taillierte Schnitte, Handtaschen), men für Teile mit eindeutigem Herrenschnitt (Herrenhemden mit Knopfleiste links über rechts, Sakkos mit Herrenschnitt, Krawatten, Muskelshirts, breite Herrenleisten bei Schuhen). Alles, was beide tragen oder was sich nicht sicher zuordnen lässt (T-Shirts, Sneaker, Jeans, Hoodies, Caps), ist unisex.

Marke: Nur angeben, wenn ein Logo, Etikett oder ein unverwechselbares Design sichtbar ist. Raten ist schlechter als ein leeres Feld.`;


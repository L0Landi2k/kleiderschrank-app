import { z } from 'zod';

import { BAG_SIZES, BRAND_TIERS, CATEGORIES, COLOR_NAMES, CONDITIONS, FITS, GARMENT_GENDERS, OCCASIONS, PATTERNS, SEASONS, TUCK_STYLES } from '../../domain/types';

export const GarmentAnalysisSchema = z.object({
  is_garment: z.boolean().describe('false, wenn kein Kleidungsstück, Schuh oder Accessoire zu sehen ist'),
  category: z.enum(CATEGORIES),
  subcategory: z.string().describe('Art des Teils auf Deutsch, z. B. Blazer, Chino, Sneaker, Midikleid, Halskette, Armbanduhr, Ring'),
  name: z.string().describe('Kurzer deutscher Anzeigename wie im Onlineshop, z. B. „Beige Chinohose“'),
  brand_evidence: z
    .string()
    .describe('Zuerst ausfüllen: Wo am Teil du nach der Marke gesucht und was du gefunden hast, höchstens zwölf Worte, z. B. „Bundetikett innen: …ILFIGER“, „Knopfprägung LEVI STRAUSS“, „kein Etikett sichtbar“'),
  brand: z.string().describe('Marke laut Hinweis (bei low die vermutete Marke); ohne jeden Hinweis leerer String'),
  brand_confidence: z
    .enum(['none', 'low', 'medium', 'high'])
    .describe('high = Name lesbar; medium = eindeutiges Logo/Designmerkmal oder Name teilweise lesbar und eindeutig ergänzbar; low = nur Vermutung; none = kein Hinweis'),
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
  fit: z.enum(FITS).describe('Schnitt, wie er am Körper sitzt: slim (körpernah, schmal geschnitten), regular, loose (weit, locker), oversized (bewusst übergroß, z. B. überschnittene Schultern)'),
  tuck: z
    .enum(TUCK_STYLES)
    .describe('Nur Hemden, Blusen, Polos, Shirts und Strick: in = zum Reinstecken gemacht (lange, abgerundete Hemdschöße, klassisches Business-Hemd), out = zum Drüber-Tragen gemacht (gerader, kurzer Saum, Kurzarm-Freizeithemd, Overshirt, Bowling-/Resort-Hemd, Pullover, Cropped), either = beides üblich (z. B. Oxford- oder Leinenhemd mit mittlerer Länge, T-Shirt); bei allen anderen Kategorien na'),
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

Wiederverkauf: Die App schätzt aus deinen Angaben einen vorsichtigen Gebrauchtpreis, ohne die Nutzerin nach dem Zustand zu fragen. Beurteile den Zustand deshalb nur nach dem, was auf dem Foto zu sehen ist (Pilling, ausgewaschene Farbe, Flecken, ausgeleierte Bündchen, abgelaufene Sohlen, Knitter zählen nicht) und wähle im Zweifel die schlechtere Stufe. brand_tier: luxury (z. B. Louis Vuitton, Gucci, Prada, Moncler), premium (z. B. Boss, Ralph Lauren, COS, Sandro), mid (z. B. Zara, Mango, Esprit, Nike), fast_fashion (z. B. H&M, Primark, Shein, C&A). Ohne erkennbare Marke aus Material und Verarbeitung schließen, sonst unknown. est_new_price_eur nur bei Marke mit Sicherheit medium oder high, eher niedrig ansetzen.

Marke: Die Marke bestimmt den Wiederverkaufswert, such deshalb gründlich, bevor du dich festlegst – in dieser Reihenfolge:
1. Eingenähtes Etikett innen am Nacken, Kragen oder Hosenbund. Es ist oft klein, verdreht, halb verdeckt oder unscharf: lies jeden sichtbaren Buchstaben.
2. Pflege- und Größenetiketten in der Seitennaht, Hängeetiketten, die am Teil hängen.
3. Aufgestickte, gedruckte oder gewebte Logos und Labels, auch winzige auf Brust, Ärmel, Saum, Kragenspitze, Gesäßtasche; Lederpatches am Bund, Fahnen-Labels an Naht oder Tasche.
4. Prägungen und Gravuren auf Knöpfen, Nieten, Druckknöpfen, Reißverschluss-Zippern, Kordelenden und Schnallen.
5. Unverwechselbare Designmerkmale, z. B. roter Fahnen-Tab an der Gesäßtasche (Levi's), Burberry-Karo, Polo-Pony (Ralph Lauren), Krokodil (Lacoste), Lorbeerkranz (Fred Perry), rot-weiß-blaue Fahne (Tommy Hilfiger), Kompass-Badge am Ärmel (Stone Island), Wachsjacke mit Cordkragen (Barbour).
Teilweise lesbare Schriftzüge ergänzt du zu der Modemarke, deren Name genau diese Buchstaben enthält (z. B. „…ILFIGER“ auf dem Bundetikett = Tommy Hilfiger) – das ist medium. Gelesene Buchstaben gehen vor jeder Vermutung aus Stil oder Machart: Nenne nie eine Marke, deren Name nicht zu den gelesenen Buchstaben passt. Bekommst du eine Liste von Marken aus dem Schrank der Nutzerin, prüfe sie zuerst: Wer eine Marke schon besitzt, hat oft mehr davon. Keine Marke des Teils sind: Hersteller von Zubehör (YKK, Riri, Lampo, Prym, Opti), Materialsiegel (Woolmark, Oeko-Tex, GOTS, Lycra) und alles, was nicht zum Teil gehört – Bügel, Matte, Unterlage, Möbel, Kartons, Kleidung im Hintergrund. Bei low trotzdem die vermutete Marke nennen (die App fragt dann nach), bei none leer lassen.`;


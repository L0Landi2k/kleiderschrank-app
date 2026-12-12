import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { t } from '@/i18n';
import { aiLanguageNote } from '@/i18n/ai';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';
import { GARMENT_SYSTEM_PROMPT, GarmentAnalysisSchema, type GarmentAnalysis } from './garmentSchema';

export type { GarmentAnalysis };

export interface AnalyzeInput {
  /** JPEG als Base64 ohne Data-URI-Präfix. */
  base64: string;
  mediaType?: 'image/jpeg' | 'image/png' | 'image/webp';
  /** ID, unter der das Teil später gespeichert wird (Kontingent auf dem Server). */
  ref: string;
  /** Marken, die schon im Schrank sind (Hinweis für halb lesbare Etiketten). */
  knownBrands?: string;
}

/**
 * Modell der Teile-Erkennung, fest (nicht die Einstellung): Im Blindtest mit 17 echten Fotos (12.12.2026) war Sonnet so gut
 * wie Opus (Marke, Farben, Muster, Bildausschnitt) bei halben Kosten (1,3 statt 2,7 Cent). Haiku war schwächer (Zustand,
 * Muster, Neupreis) und wird hier nicht verwendet.
 */
export const GARMENT_ANALYSIS_MODEL = 'claude-sonnet-5-5';

export async function analyzeGarment(input: AnalyzeInput): Promise<GarmentAnalysis> {
  const client = await getAiClient('garment-analysis', input.ref);
  const model = GARMENT_ANALYSIS_MODEL;
  const response = await client.messages.parse({
    model,
    max_tokens: 4000,
    // Fester Teil (Anleitung + Schema, gut 5000 Tokens) wird zwischengespeichert: Ab dem zweiten Teil innerhalb von
    // 5 Minuten kostet er nur noch ein Zwanzigstel. Sprache und Markenliste stehen dahinter.
    system: [{ type: 'text', text: GARMENT_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }, ...languageBlock()],
    output_config: { effort: 'low', format: zodOutputFormat(GarmentAnalysisSchema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: input.mediaType ?? 'image/jpeg', data: input.base64 } },
          {
            type: 'text',
            text: input.knownBrands
              ? `Marken, die schon in meinem Schrank sind: ${input.knownBrands}\n\nAnalysiere das Kleidungsstück auf diesem Foto.`
              : 'Analysiere das Kleidungsstück auf diesem Foto.',
          },
        ],
      },
    ],
  });
  recordClaudeUsage('garment-analysis', model, response.usage, input.ref);
  if (response.stop_reason === 'refusal') throw new Error(t('Die KI konnte dieses Bild nicht analysieren.'));
  if (!response.parsed_output) throw new Error(t('Die KI hat keine auswertbare Antwort geliefert.'));
  return response.parsed_output;
}

function languageBlock(): { type: 'text'; text: string }[] {
  const note = aiLanguageNote().trim();
  return note ? [{ type: 'text', text: note }] : [];
}

const LabelSchema = z.object({
  evidence: z.string().describe('Was auf dem Etikett lesbar ist, höchstens zwölf Worte'),
  brand: z.string().describe('Marke laut Etikett; ohne lesbaren Hinweis leerer String'),
  confidence: z.enum(['none', 'low', 'medium', 'high']),
  size: z.string().describe('Größe, falls auf dem Etikett lesbar (z. B. M, 38, W32/L32); sonst leer'),
  material: z.string().describe('Materialangabe laut Pflegeetikett auf Deutsch, z. B. „100 % Leinen“; sonst leer'),
});
export type LabelReading = z.infer<typeof LabelSchema>;

const LABEL_SYSTEM = `Du liest Etiketten von Kleidungsstücken für eine Kleiderschrank-App: eingenähte Markenetiketten, Pflege- und Größenetiketten, Hängeetiketten, Knopf- oder Nietenprägungen. Lies jeden sichtbaren Buchstaben. Teilweise lesbare Namen ergänzt du zu der Modemarke, deren Name genau diese Buchstaben enthält (medium). Keine Marke sind Zubehörhersteller (YKK, Riri, Prym), Materialsiegel (Woolmark, Oeko-Tex) und Hinweise wie „Made in …“. Bekommst du Marken aus dem Schrank der Nutzerin, prüfe sie zuerst.`;

/**
 * Zweites Foto nur vom Etikett (auf Wunsch der Nutzerin, wenn die Marke fehlt). Gehört zur Erkennung
 * desselben Teils (Art `garment-analysis`, gleiches Teil-Kontingent), kleines Bild, kurze Antwort: ca. 0,5 Cent.
 */
export async function readGarmentLabel(input: AnalyzeInput): Promise<LabelReading> {
  const client = await getAiClient('garment-analysis', input.ref);
  const model = GARMENT_ANALYSIS_MODEL;
  const response = await client.messages.parse({
    model,
    max_tokens: 1000,
    system: LABEL_SYSTEM + aiLanguageNote(),
    output_config: { effort: 'low', format: zodOutputFormat(LabelSchema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: input.mediaType ?? 'image/jpeg', data: input.base64 } },
          { type: 'text', text: `${input.knownBrands ? `Marken in meinem Schrank: ${input.knownBrands}\n\n` : ''}Welche Marke steht auf diesem Etikett?` },
        ],
      },
    ],
  });
  recordClaudeUsage('garment-analysis', model, response.usage, input.ref);
  if (response.stop_reason === 'refusal') throw new Error(t('Die KI konnte dieses Bild nicht analysieren.'));
  if (!response.parsed_output) throw new Error(t('Die KI hat keine auswertbare Antwort geliefert.'));
  return response.parsed_output;
}

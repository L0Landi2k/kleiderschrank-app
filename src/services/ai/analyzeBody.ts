import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import type { BodyAnchors } from '@/domain/types';
import { useSettings } from '@/store/settings';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';

const BodySchema = z.object({
  person_visible: z.boolean().describe('true, wenn eine stehende Person von Kopf bis mindestens Knie sichtbar ist'),
  shoulder_y: z.number(),
  waist_y: z.number(),
  hip_y: z.number(),
  knee_y: z.number(),
  ankle_y: z.number(),
  center_x: z.number(),
  shoulder_width: z.number().describe('Abstand der Schultern relativ zur Bildbreite'),
});

const SYSTEM = `Du bestimmst Körper-Ankerpunkte in einem Ganzkörperfoto, damit eine Kleiderschrank-App Kleidungsstücke passend über das Foto legen kann. Alle Werte sind normiert auf 0..1 mit Ursprung links oben (y wächst nach unten). shoulder_y ist die Höhe der Schulterlinie, waist_y die Taille, hip_y die breiteste Stelle der Hüfte, knee_y die Knie, ankle_y die Knöchel. center_x ist die horizontale Körpermitte. Sind Füße nicht sichtbar, schätze ankle_y plausibel (darf nahe 1 liegen).`;

/** Schätzt Ankerpunkte im Mannequin-Foto. Liefert null, wenn keine Person erkennbar ist. */
export async function analyzeBody(base64: string, mediaType: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<BodyAnchors | null> {
  const client = await getAiClient('body-anchors');
  const { model } = useSettings.getState();
  const response = await client.messages.parse({
    model,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(BodySchema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } },
          { type: 'text', text: 'Bestimme die Ankerpunkte der Person.' },
        ],
      },
    ],
  });
  recordClaudeUsage('body-anchors', model, response.usage);
  const r = response.parsed_output;
  if (!r || !r.person_visible) return null;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return {
    shoulderY: clamp(r.shoulder_y),
    waistY: clamp(r.waist_y),
    hipY: clamp(r.hip_y),
    kneeY: clamp(r.knee_y),
    ankleY: clamp(r.ankle_y),
    centerX: clamp(r.center_x),
    shoulderWidth: Math.min(0.8, Math.max(0.1, r.shoulder_width)),
  };
}

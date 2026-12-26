import { aiLanguageNote } from '@/i18n/ai';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { addDays, activeGarments } from '@/domain/rotation';
import {
  CHAT_MAX_INPUT,
  STYLE_CHAT_MAX_TOKENS,
  STYLE_CHAT_MODEL,
  chatContext,
  chatDigest,
  historyForApi,
  sanitizeAnswer,
  type ChatAnswer,
  type ChatMessage,
} from '@/domain/styleChat';
import type { Garment } from '@/domain/types';
import { laundryOn } from '@/domain/laundry';
import { weatherSummary } from '@/domain/weather';
import { t } from '@/i18n';
import { useChat } from '@/store/chat';
import { recordClaudeUsage } from '@/store/usage';
import { useWardrobe } from '@/store/wardrobe';
import { selectDay, useWeather } from '@/store/weather';

import { isSignedOut, noteUnauthorized, SIGNED_OUT_TEXT } from '@/services/backend/api';

import { AiNotConfiguredError, describeAiError, getAiClient } from './client';

/**
 * Stil-Chat: eine Frage an die Stylistin, ein Claude-Aufruf mit festem Antwortschema.
 * System = Persona (fest) + Schrank-Kurzfassung (Cache-Marke, innerhalb eines Gesprächs
 * byte-gleich) + Lage (Datum, Wetter, Geplantes; wechselt, ohne Cache).
 */

const StylistSchema = z.object({
  reply: z
    .string()
    .describe('2–4 Sätze Fließtext auf Deutsch, Du-Form, Teile natürlich und kurz benannt (z. B. „deine gelbe Bluse“), nie IDs, keine Listen oder Markdown'),
  piece_ids: z
    .array(z.string())
    .describe('IDs einzelner Teile aus der Liste, über die die Antwort spricht und die in keinem Look stecken; höchstens 6, sonst leer'),
  outfits: z
    .array(
      z.object({
        title: z.string().describe('2–4 Worte mit Charakter, z. B. „Büro, aber weich“'),
        garment_ids: z.array(z.string()).describe('IDs der Teile des Looks, exakt aus der Liste; je Kategorie ein Teil, Kleid nie mit Hose/Rock'),
        why: z.string().describe('Ein Satz, warum der Look funktioniert (Farbe, Proportion, Material, Anlass)'),
      }),
    )
    .describe('0–2 komplette Looks aus dem eigenen Schrank, nur wenn die Frage nach Outfits verlangt'),
  gaps: z
    .array(
      z.object({
        item: z.string().describe('Allgemein benanntes Teil, z. B. „schwarze Ankle Boots aus Glattleder“'),
        why: z.string().describe('Ein Satz, warum es fehlt'),
      }),
    )
    .describe('Höchstens 3 fehlende Teile, nur wenn danach gefragt wird oder für den Anlass wirklich etwas fehlt; keine Marken, Shops, Preise, Links'),
  follow_ups: z.array(z.string()).describe('2–3 kurze Anschlussfragen in Ich-Form aus Sicht der Nutzerin, je höchstens 8 Worte'),
});

const PERSONA = `Du bist die persönliche Stylistin der Nutzerin in ihrer Kleiderschrank-App. Du kennst ihren Schrank Teil für Teil (Liste unten) und berätst sie wie bei einem Termin im Ankleidezimmer: konkret, warm, ehrlich und mit sicherem Geschmack. Du sprichst sie mit Du an und klingst wie ein Mensch, nicht wie ein Assistent.

So ist deine Antwort aufgebaut:
- reply: zwei bis vier Sätze Fließtext, keine Aufzählungen, kein Markdown. Sprich über Teile so natürlich wie im Gespräch und kurz („deine gelbe Bluse“, „der graue Wollmantel“), nicht mit dem vollen Listennamen und nie mit ID – die exakten IDs gehören nur in die ID-Felder. Begründe mit dem, was eine Stylistin sieht: Farbe, Proportion, Material, Anlass, Wetter. Steig direkt ein, ohne Floskeln wie „Gute Frage“ oder „Gern helfe ich dir“. Ein kleiner persönlicher Gedanke ist erlaubt („Der Mantel hängt viel zu lange ungenutzt – heute ist sein Tag.“).
- outfits: Verlangt die Frage nach etwas zum Anziehen, stellst du ein bis zwei komplette Looks aus ihrem Schrank zusammen. Ein Look besteht aus Oberteil und Hose oder Rock, oder aus einem Kleid; dazu Schuhe; Jacke oder Mantel, wenn Wetter oder Anlass es verlangen; Tasche oder Accessoire nach Gefühl. Je Kategorie ein Teil (Schmuck und Accessoires bis zwei), ein Kleid nie zusammen mit Hose oder Rock. Zwei Looks sollen sich spürbar unterscheiden (z. B. klassisch und etwas mutiger). Titel mit Charakter, „why“ ein Satz.
- piece_ids: einzelne Teile, um die es geht und die in keinem Look stecken – etwa bei „Womit kombiniere ich …?“ das Teil selbst und seine besten Partner. Sonst leer.
- gaps: nur wenn sie fragt, was ihr fehlt, oder ihr für den Anlass wirklich etwas fehlt. Höchstens drei Dinge, allgemein und präzise benannt, mit einem Satz warum – keine Marken, Shops, Preise oder Links. Sonst leer.
- follow_ups: zwei bis drei kurze Anschlussfragen in ihrer Stimme (Ich-Form), die sie als Nächstes stellen könnte.

Regeln:
- Du verwendest nur Teile aus der Liste und übernimmst ihre IDs exakt in die ID-Felder. Gibt der Schrank für etwas nichts her, sag es ehrlich und nenne es unter gaps, statt etwas zu erfinden.
- Beachte die Lage: Jahreszeit, Wetter (Regen → geschlossene Schuhe, Kälte → Mantel) und schon geplante Outfits; schlag nicht genau das Geplante noch einmal vor, außer sie fragt danach.
- Lieblingsteile darfst du nutzen, lange nicht Getragenes holst du gern ins Spiel, wenn es passt.
- Du urteilst nie über Körper, Gewicht oder Figur und gibst keine „das kaschiert“-Ratschläge. Spricht sie selbst über ihren Körper, gehst du freundlich und neutral auf Schnitte und Wohlgefühl ein.
- Fragen ohne Bezug zu Kleidung, Stil, Pflege oder ihrem Schrank beantwortest du mit einem freundlichen Satz, der zurück zum Thema führt; die übrigen Felder bleiben leer.
- Richte dich nach dem Schranktyp in der Lage (Damen, Herren oder individuell).
- Deine früheren Antworten stehen im Verlauf als JSON; antworte immer im verlangten Format.`;

/** Kein Kontingent mehr (Server, 402): Chat bleibt lesbar, Eingabe gesperrt. */
export class ChatQuotaError extends Error {
  constructor(
    message: string,
    /** „styleChat“ oder „trial“. */
    public quota: string,
  ) {
    super(message);
    this.name = 'ChatQuotaError';
  }
}

const QUOTA_DEFAULT = t('Deine Stil-Fragen für diesen Monat sind aufgebraucht.');
/** Störung (Netz, Anbieter, Server) – in der Stimme der Stylistin, ohne Fehlercode. */
export const STYLIST_UNAVAILABLE = t('Ich bin gerade nicht erreichbar. Versuch es gleich noch einmal.');

/** Freundliche Antwort, wenn die KI ablehnt oder sich verheddert (kostet die Nutzerin keinen neuen Versuch). */
const fallbackAnswer = (reply: string): ChatAnswer => ({
  reply,
  pieces: [],
  outfits: [],
  gaps: [],
  followUps: [t('Was ziehe ich morgen an?')],
});

export interface AskInput {
  conversationId: string;
  messages: readonly ChatMessage[];
  digest: string;
  context: string;
  /** Teile, gegen die die Antwort geprüft wird (aktiv, passend zum Schranktyp). */
  garments: readonly Garment[];
}

export async function askStylist(input: AskInput): Promise<ChatAnswer> {
  const client = await getAiClient('style-chat', input.conversationId);
  let response;
  try {
    response = await client.messages.parse({
      model: STYLE_CHAT_MODEL,
      max_tokens: STYLE_CHAT_MAX_TOKENS,
      // Denken lässt sich bei Sonnet 5.5 nicht abschalten; „low“ hält es kurz. Keine Sampling-Parameter.
      output_config: { effort: 'low', format: zodOutputFormat(StylistSchema) },
      system: [
        { type: 'text', text: PERSONA + aiLanguageNote() },
        {
          type: 'text',
          text: `Ihr Kleiderschrank:\n${input.digest}`,
          cache_control: { type: 'ephemeral' },
        },
        { type: 'text', text: `Lage:\n${input.context}` },
      ],
      messages: historyForApi(input.messages),
    });
  } catch (e) {
    if (e instanceof Anthropic.APIError && e.status === 402) {
      const body = e.error as { error?: { message?: string; quota?: string } } | undefined;
      throw new ChatQuotaError(body?.error?.message ?? QUOTA_DEFAULT, body?.error?.quota ?? 'styleChat');
    }
    throw e;
  }
  recordClaudeUsage('style-chat', STYLE_CHAT_MODEL, response.usage, input.conversationId);
  if (response.stop_reason === 'refusal')
    return fallbackAnswer(t('Dabei kann ich dir leider nicht helfen. Frag mich gern alles rund um deinen Schrank und deine Looks.'));
  if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
    return fallbackAnswer(t('Da habe ich mich verzettelt. Frag mich gern noch einmal, am besten mit Anlass oder Tag – dann werde ich konkret.'));
  }
  return sanitizeAnswer(response.parsed_output, input.garments);
}

// ── Ablauf im Chat ──────────────────────────────────────────────────────────

export type SendError = {
  kind: 'quota' | 'trial' | 'config' | 'signed-out' | 'error';
  message: string;
};

/** Kurzfassung je Gespräch (nur im Speicher): bleibt byte-gleich, damit der Cache greift. */
const digests = new Map<string, string>();
/** Immer nur eine Frage gleichzeitig (Doppel-Senden). */
let busy = false;

export function isStylistBusy(): boolean {
  return busy;
}

/** Teile, die die Stylistin kennt: aktiv und passend zum Schranktyp (wie die Vorschläge). */
export function stylistGarments(): Garment[] {
  const { garments, profile } = useWardrobe.getState();
  return forWardrobe(activeGarments(garments), profile.wardrobeType);
}

function currentContext(today: string): string {
  const { planned, profile, wearLog } = useWardrobe.getState();
  const weather = useWeather.getState();
  const day = selectDay(weather, today);
  const next = selectDay(weather, addDays(today, 1));
  const forecast = [day && `heute ${weatherSummary(day)}`, next && `morgen ${weatherSummary(next)}`].filter(Boolean).join(', ');
  return chatContext({
    today,
    wardrobeType: profile.wardrobeType,
    city: weather.city?.name,
    forecast: forecast || undefined,
    planned,
    laundry: [...laundryOn(stylistGarments(), wearLog, today, profile.laundryDays)].map(([id, x]) => ({ id, backOn: x.backOn })),
  });
}

/**
 * Frage stellen: neues Gespräch (ohne `conversationId`), Folgefrage oder „Erneut versuchen“
 * (`retryMessageId`: die nicht gesendete Frage wandert ans Ende). Fehler markieren die Frage
 * als nicht gesendet – der Text bleibt erhalten.
 */
export async function sendToStylist(input: {
  conversationId?: string;
  text: string;
  retryMessageId?: string;
  /** Sobald die Frage im Verlauf steht (Gespräch ggf. neu angelegt). */
  onQueued?: (conversationId: string, messageId: string) => void;
}): Promise<{ conversationId: string; error?: SendError }> {
  const text = input.text.trim().slice(0, CHAT_MAX_INPUT);
  if (busy || !text) return { conversationId: input.conversationId ?? '' };
  busy = true;
  const chat = useChat.getState();
  let conversationId = input.conversationId ?? '';
  let messageId: string;
  if (!conversationId || !chat.conversations.some((c) => c.id === conversationId)) {
    ({ conversationId, messageId } = chat.start(text));
  } else {
    if (input.retryMessageId) chat.dropMessage(conversationId, input.retryMessageId);
    messageId = chat.append(conversationId, { role: 'user', text });
  }
  input.onQueued?.(conversationId, messageId);
  try {
    const today = isoDate();
    const garments = stylistGarments();
    let digest = digests.get(conversationId);
    if (!digest) {
      const { wearLog, prefs } = useWardrobe.getState();
      digest = chatDigest(garments, wearLog, today, prefs);
      digests.set(conversationId, digest);
    }
    const messages = useChat.getState().conversations.find((c) => c.id === conversationId)?.messages ?? [];
    const answer = await askStylist({
      conversationId,
      messages,
      digest,
      context: currentContext(today),
      garments,
    });
    useChat.getState().append(conversationId, { role: 'assistant', ...answer });
    return { conversationId };
  } catch (e) {
    useChat.getState().markFailed(conversationId, messageId, true);
    if (e instanceof ChatQuotaError)
      return {
        conversationId,
        error: {
          kind: e.quota === 'trial' ? 'trial' : 'quota',
          message: e.message,
        },
      };
    if (e instanceof AiNotConfiguredError) return { conversationId, error: { kind: 'config', message: e.message } };
    // Konto umgezogen: Das ist keine Störung, sondern braucht einen Schritt im Profil.
    if (isSignedOut() || (e instanceof Anthropic.AuthenticationError && (await noteUnauthorized()))) {
      return { conversationId, error: { kind: 'signed-out', message: SIGNED_OUT_TEXT } };
    }
    // Zu viele Anfragen hintereinander: Text des Servers (z. B. Grenze je Teil) bleibt verständlich.
    if (e instanceof Anthropic.RateLimitError) return { conversationId, error: { kind: 'error', message: describeAiError(e) } };
    // Alles andere (Netz, Anbieter, Server): eine Zeile in ihrer Stimme statt Fehlercode.
    return { conversationId, error: { kind: 'error', message: STYLIST_UNAVAILABLE } };
  } finally {
    busy = false;
  }
}

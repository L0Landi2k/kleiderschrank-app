import type { GeminiUsage, UsageKind } from '@/domain/costs';
import { HEM_FIX_PROMPT, TRY_ON_CHECK_MAX_TOKENS, TRY_ON_CHECK_MODEL, TRY_ON_CHECK_PROMPT, TRY_ON_CHECK_SCHEMA, waistbandVisible } from '@/domain/tryOnCheck';
import { t } from '@/i18n';
import { BACKEND_URL, getToken, isBackendMode, isSignedOut, SIGNED_OUT_TEXT } from '@/services/backend/api';
import { useSettings } from '@/store/settings';
import { recordCallTiming, recordOffline } from '@/services/network/quality';
import { recordImageUsage } from '@/store/usage';

import { pickModel, type ModelQuality } from './models';
import { buildAvatarBackPrompt, buildAvatarPrompt, buildExtractPrompt, buildFitPrompt, buildMattePrompt, buildStudioPrompt, buildTryOnPrompt } from './prompt';
import { retryNoImage, StudioError, type ExtractInput, type FitInput, type MatteInput, type StudioInput, type StudioProvider, type TryOnInput } from './types';

/**
 * Anbieter „Google Gemini“ für Shop-Fotos und virtuelle Anprobe.
 * Shop-Fotos: Aus einem Handyfoto wird ein
 * einheitliches Katalogbild – gebügelt, wie auf einer unsichtbaren Puppe,
 * mittig auf hellgrauem Grund. Claude kann keine Bilder erzeugen, daher hier
 * ein eigener Dienst. Der Schlüssel liegt im Geräte-Keystore (settings.ts).
 */

const GOOGLE_API = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Zugang: mit Backend über den eigenen Server (Schlüssel und Kontingent dort),
 * sonst direkt mit dem eigenen Google-Schlüssel.
 */
async function access(usage?: { kind: UsageKind; ref?: string }): Promise<{ api: string; key: string; headers: Record<string, string> }> {
  if (isBackendMode()) {
    if (isSignedOut()) throw new StudioError(SIGNED_OUT_TEXT, 401);
    const token = await getToken();
    const headers: Record<string, string> = { authorization: `Bearer ${token}` };
    if (usage) headers['x-ks-kind'] = usage.kind;
    if (usage?.ref) headers['x-ks-ref'] = usage.ref;
    return { api: `${BACKEND_URL}/v1/gemini/v1beta`, key: 'backend', headers };
  }
  const { geminiKey } = useSettings.getState();
  if (!geminiKey) throw new StudioError(t('Für Shop-Fotos fehlt der Google-Schlüssel (Profil → Shop-Fotos).'));
  return { api: GOOGLE_API, key: geminiKey, headers: { 'x-goog-api-key': geminiKey } };
}

let modelCache: { key: string; models: string[] } | null = null;

/** Verfügbare Bildmodelle des Schlüssels (Namen ändern sich häufig, daher dynamisch). */
async function listImageModels(): Promise<string[]> {
  const { api, key, headers } = await access();
  if (modelCache?.key === key) return modelCache.models;
  const res = await fetch(`${api}/models?pageSize=200`, { headers });
  if (!res.ok) throw await toError(res);
  const json = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const models = (json.models ?? [])
    .filter((m) => /image/i.test(m.name) && !/imagen/i.test(m.name) && (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''));
  modelCache = { key, models };
  return models;
}

async function toError(res: Response): Promise<StudioError> {
  let detail = '';
  let serverError: { message?: string; type?: string } | undefined;
  try {
    const body = (await res.json()) as { type?: string; error?: { message?: string; type?: string } };
    detail = body.error?.message ?? '';
    if (body.type === 'error') serverError = body.error;
  } catch {
    // Antwort ohne JSON
  }
  // Antwort des eigenen Servers (Kontingent, Anmeldung): Meldung direkt anzeigen.
  if (isBackendMode() && serverError?.message && res.status !== 500) return new StudioError(serverError.message, res.status);
  if (res.status === 400 && /api key/i.test(detail)) return new StudioError(t('Der Google-Schlüssel ist ungültig. Bitte im Profil prüfen.'), 400);
  if (res.status === 401 || res.status === 403) return new StudioError(t('Der Google-Schlüssel ist ungültig oder hat keinen Zugriff auf die Bildmodelle.'), res.status);
  if (res.status === 402) return new StudioError(t('Das Google-Guthaben ist aufgebraucht. Bitte in AI Studio (ai.studio/projects) aufladen.'), 402);
  if (res.status === 429) return new StudioError(t('Zu viele Anfragen oder Abrechnung bei Google nicht aktiviert. Bitte kurz warten.'), 429);
  return new StudioError(t('Fehler beim Erzeugen des Shop-Fotos ({status}). {detail}', { status: res.status, detail }).trim(), res.status);
}


type InlineImage = { base64: string; mime: string };
type RequestPart = { inline_data: { mime_type: string; data: string } } | { text: string };

/** Ein Aufruf an ein Gemini-Bildmodell: Bilder + Text rein, ein Bild raus. */
async function callImageModel(
  parts: RequestPart[],
  quality: ModelQuality,
  /** Art des Aufrufs und Bezug (ID des Teils) für das Kosten-Protokoll. */
  usage: { kind: UsageKind; ref?: string },
  /** Seitenverhältnis des Ergebnisses (Breite:Höhe), Standard 3:4. */
  aspectRatio = '3:4',
): Promise<{ dataUri: string; model: string }> {
  const { api, headers } = await access(usage);
  const model = pickModel(await listImageModels(), quality);
  if (!model) throw new StudioError(t('Mit diesem Google-Schlüssel ist kein Bildmodell verfügbar.'));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  let res: Response;
  let text = '';
  const body = JSON.stringify({
    contents: [{ parts }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio } },
  });
  const started = Date.now();
  try {
    res = await fetch(`${api}/models/${model}:generateContent`, {
      method: 'POST',
      signal: controller.signal,
      headers: { ...headers, 'content-type': 'application/json' },
      body,
    });
    if (res.ok) text = await res.text();
  } catch {
    if (!controller.signal.aborted) recordOffline();
    throw new StudioError(
      controller.signal.aborted ? t('Das Erzeugen hat zu lange gedauert. Bitte erneut versuchen.') : t('Keine Verbindung. Bitte prüfe dein Internet und versuche es erneut.'),
      undefined,
      controller.signal.aborted ? 'timeout' : 'lost',
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw await toError(res);
  type Part = { inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } };
  // Verbindungsanzeige: Gesamtdauer gegen die Rechenzeit beim Bilddienst (meldet der eigene Server).
  const upstream = Number(res.headers.get('x-ks-upstream-ms'));
  recordCallTiming({ totalMs: Date.now() - started, upstreamMs: Number.isFinite(upstream) && upstream > 0 ? upstream : undefined, sentBytes: body.length });
  const json = JSON.parse(text) as { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; usageMetadata?: GeminiUsage };
  const inputImages = parts.filter((p) => 'inline_data' in p).length;
  const record = (images: number) => recordImageUsage(usage.kind, model, json.usageMetadata, images, inputImages, usage.ref);
  for (const part of json.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData || part.inline_data) record(1);
    if (part.inlineData) return { dataUri: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`, model };
    if (part.inline_data) return { dataUri: `data:${part.inline_data.mime_type};base64,${part.inline_data.data}`, model };
  }
  // Auch ohne Bild berechnet Google die Eingabe, sofern ein Verbrauch gemeldet wird.
  if (json.usageMetadata) record(0);
  throw new StudioError(t('Google hat kein Bild geliefert (evtl. vom Inhaltsfilter blockiert). Bitte ein anderes Foto versuchen.'), undefined, undefined, json.candidates?.[0]?.finishReason === 'NO_IMAGE');
}

const image = (img: InlineImage): RequestPart => ({ inline_data: { mime_type: img.mime, data: img.base64 } });

/** Shop-Foto: Handyfoto → Katalogbild auf hellgrauem Grund. */
function generate(input: StudioInput): Promise<{ dataUri: string; model: string }> {
  return callImageModel(
    [image({ base64: input.base64, mime: input.mime }), { text: buildStudioPrompt(input.category, input.subcategory, input.facts) }],
    input.quality,
    { kind: 'shop-photo', ref: input.ref },
  );
}

/** Virtuelle Anprobe: (Foto der Person) + Einzelteile → Ganzkörperbild. */
function tryOn(input: TryOnInput): Promise<{ dataUri: string; model: string }> {
  const parts: RequestPart[] = [];
  if (input.person) parts.push(image(input.person));
  for (const item of input.items) parts.push(image(item));
  parts.push({ text: buildTryOnPrompt(
      input.items.map((i) => i.label),
      !!input.person,
      input.wardrobeType,
      input.notes,
      input.items.every((i) => i.category) ? input.items.map((i) => i.category!) : undefined,
    ) });
  return retryNoImage(() => callImageModel(parts, input.quality, { kind: 'try-on', ref: input.ref }));
}

/** Falsch gestecktes Oberteil im fertigen Foto über den Bund ziehen, alles andere bleibt. */
function fixHem(photo: InlineImage, quality: ModelQuality): Promise<{ dataUri: string; model: string }> {
  return retryNoImage(() => callImageModel([image(photo), { text: HEM_FIX_PROMPT }], quality, { kind: 'try-on-redo' }));
}

/** Anprobe prüfen: Ist der Hosenbund zu sehen, obwohl das Oberteil drüber getragen wird? (siehe `domain/tryOnCheck.ts`) */
async function waistVisible(crop: InlineImage): Promise<boolean | null> {
  const { api, headers } = await access({ kind: 'try-on-check' });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${api}/models/${TRY_ON_CHECK_MODEL}:generateContent`, {
      method: 'POST',
      signal: controller.signal,
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [image(crop), { text: TRY_ON_CHECK_PROMPT }] }],
        generationConfig: { maxOutputTokens: TRY_ON_CHECK_MAX_TOKENS, responseMimeType: 'application/json', responseSchema: TRY_ON_CHECK_SCHEMA },
      }),
    });
    if (!res.ok) throw await toError(res);
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: GeminiUsage };
    recordImageUsage('try-on-check', TRY_ON_CHECK_MODEL, json.usageMetadata, 0, 1);
    return waistbandVisible((json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(''));
  } finally {
    clearTimeout(timer);
  }
}

/** Persönliches Modell: Nano Banana 2.1 – im Test gleiche Identitätstreue wie Pro, aber etwa doppelt so schnell. */
function avatar(photo: InlineImage): Promise<{ dataUri: string; model: string }> {
  return callImageModel([image(photo), { text: buildAvatarPrompt() }], 'fast', { kind: 'avatar' });
}

/** Von Gemini unterstützte Seitenverhältnisse (Hochformat und quadratisch). */
const ASPECTS: [string, number][] = [
  ['1:1', 1],
  ['4:5', 4 / 5],
  ['3:4', 3 / 4],
  ['2:3', 2 / 3],
  ['9:16', 9 / 16],
];

export function nearestAspect(aspect: number): string {
  return ASPECTS.reduce((best, a) => (Math.abs(Math.log(a[1] / aspect)) < Math.abs(Math.log(best[1] / aspect)) ? a : best))[0];
}

/** Teil ans Studio-Modell anpassen: dasselbe Bild, nur mit diesem einen Teil angezogen. */
function fit(input: FitInput): Promise<{ dataUri: string; model: string }> {
  return callImageModel(
    [image(input.base), image(input.item), { text: buildFitPrompt(input.category, input.label, input.hint, { view: input.view, itemBack: input.itemBack }) + (input.correction ? `\n\n${input.correction}` : '') }],
    'fast',
    { kind: 'garment-fit', ref: input.ref },
    nearestAspect(input.aspect),
  );
}

/** Maskenbild: dasselbe Bild, alles außer dem Teil reines Grün (nur die Form wird verwendet). */
function matte(input: MatteInput): Promise<{ dataUri: string; model: string }> {
  return callImageModel(
    [image(input.dressed), { text: buildMattePrompt(input.category, input.label, input.hint, input.view) }],
    'fast',
    { kind: 'garment-fit', ref: input.ref },
    nearestAspect(input.aspect),
  );
}

/** Rückansicht des persönlichen Modells: einmal je Modell (Nano Banana 2.1 hält Statur und Haare im Test so gut wie Pro). */
function avatarBack(avatar: InlineImage, aspect: number, backPhoto?: InlineImage): Promise<{ dataUri: string; model: string }> {
  const parts = backPhoto ? [image(avatar), image(backPhoto), { text: buildAvatarBackPrompt(true) }] : [image(avatar), { text: buildAvatarBackPrompt() }];
  return callImageModel(parts, 'fast', { kind: 'avatar-back' }, nearestAspect(aspect));
}

/** Teil aus einem Gruppenfoto lösen: ein Aufruf mit dem schnellen Modell, Ergebnis wie ein Einzelfoto auf hellem Grund. */
function extract(input: ExtractInput): Promise<{ dataUri: string; model: string }> {
  return callImageModel([image(input.crop), { text: buildExtractPrompt(input.category, input.label) }], 'fast', { kind: 'garment-extract', ref: input.ref }, nearestAspect(input.aspect));
}

export const geminiProvider: StudioProvider = {
  id: 'gemini',
  label: 'Google Gemini',
  isConfigured: () => isBackendMode() || !!useSettings.getState().geminiKey,
  generate,
  tryOn,
  waistVisible,
  fixHem,
  avatar,
  avatarBack,
  fit,
  matte,
  extract,
};

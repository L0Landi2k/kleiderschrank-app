/**
 * Kostenschätzung für KI-Aufrufe (reine Logik, ohne React/Expo).
 *
 * Dient nur dem internen Überblick: Was kostet ein Teil, eine Anprobe, eine Woche Nutzung?
 * Preise sind Listenpreise der Anbieter in US-Dollar je 1 Mio. Tokens (Stand siehe PRICES_AS_OF)
 * und müssen bei Preisänderungen hier angepasst werden.
 */

import { t } from '../i18n';

export const PRICES_AS_OF = '2026-11-28';

export const USAGE_KINDS = ['garment-analysis', 'shop-photo', 'studio-check', 'try-on', 'avatar', 'body-anchors', 'garment-fit', 'avatar-back', 'shop-check', 'price-lookup', 'style-chat', 'mail-import', 'photo-detect', 'garment-extract', 'fit-check', 'trip-read', 'occasion-read', 'try-on-check', 'try-on-redo'] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

export const USAGE_KIND_LABEL: Record<UsageKind, string> = {
  'garment-analysis': t('Teil erkennen'),
  'shop-photo': t('Shop-Foto'),
  'studio-check': t('KI-Prüfung Shop-Foto'),
  'try-on': t('Anprobe'),
  avatar: t('Persönliches Modell'),
  'body-anchors': t('Körperpunkte im Foto'),
  'garment-fit': t('Teil ans Modell anpassen'),
  'avatar-back': t('Modell von hinten'),
  'shop-check': t('Shop-Teil prüfen'),
  'price-lookup': t('Neupreis-Suche'),
  'style-chat': t('Stil-Chat'),
  'mail-import': t('Bestellung aus Mail'),
  'photo-detect': t('Teile auf Gruppenfoto finden'),
  'garment-extract': t('Teil aus Gruppenfoto lösen'),
  'fit-check': t('Anpassung prüfen'),
  'trip-read': t('Reise aus Screenshot'),
  'occasion-read': t('Eigenen Anlass verstehen'),
  'try-on-check': t('Anprobe prüfen'),
  'try-on-redo': t('Anprobe nachbessern'),
};

export type UsageProvider = 'anthropic' | 'google';

/** Ein protokollierter KI-Aufruf. */
export interface UsageEvent {
  id: string;
  /** Zeitpunkt (ms seit 1970). */
  at: number;
  kind: UsageKind;
  provider: UsageProvider;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** Erzeugte Bilder (nur Bildmodelle). */
  images: number;
  /** Geschätzte Kosten in US-Dollar. */
  costUsd: number;
  /** Bezug, z. B. die ID des Teils – für „Kosten pro Teil“. */
  ref?: string;
}

/** Preise in US-Dollar je 1 Mio. Tokens. */
interface ClaudePrice {
  input: number;
  output: number;
}

const CLAUDE_PRICES: { match: RegExp; price: ClaudePrice }[] = [
  { match: /opus/, price: { input: 4, output: 20 } },
  { match: /sonnet/, price: { input: 2, output: 10 } },
  { match: /haiku/, price: { input: 0.1, output: 0.5 } },
];

export interface ClaudeUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  /** Websuche (Server-Werkzeug): 10 $ je 1000 Suchen. */
  server_tool_use?: { web_search_requests?: number | null } | null;
}

/** Preis je Websuche in US-Dollar. */
export const WEB_SEARCH_USD = 0.01;

/** Kosten eines Claude-Aufrufs. Unbekannte Modelle werden wie Opus (teuerstes) gerechnet. */
export function claudeCostUsd(model: string, usage: ClaudeUsage): number {
  const price = (CLAUDE_PRICES.find((p) => p.match.test(model)) ?? CLAUDE_PRICES[0]).price;
  const input = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) * 1.25 + (usage.cache_read_input_tokens ?? 0) * 0.1;
  const searches = usage.server_tool_use?.web_search_requests ?? 0;
  return (input * price.input + (usage.output_tokens ?? 0) * price.output) / 1e6 + searches * WEB_SEARCH_USD;
}

interface ImagePrice {
  input: number;
  /** Text- und Denk-Ausgabe. */
  outputText: number;
  outputImage: number;
  /** Tokens je erzeugtem Bild (1K), falls die Antwort keinen Verbrauch nennt. */
  tokensPerImage: number;
}

const IMAGE_PRICES: { match: RegExp; price: ImagePrice }[] = [
  // Nano Banana Pro: ca. 13,4 Cent je Bild
  { match: /pro/, price: { input: 2, outputText: 12, outputImage: 120, tokensPerImage: 1120 } },
  // Nano Banana 2.1: ca. 3,4 Cent je Bild
  { match: /nano-banana-2\.1|lite/, price: { input: 1.5, outputText: 7.5, outputImage: 30, tokensPerImage: 1120 } },
  // Textmodell der Anprobe-Prüfung (`tryOnCheck.ts`), gibt keine Bilder aus
  { match: /^gemini-3\.8-flash$/, price: { input: 0.75, outputText: 3.75, outputImage: 3.75, tokensPerImage: 0 } },
  // Nano Banana 2 (3.1 Flash Image): ca. 6,7 Cent je Bild
  { match: /flash/, price: { input: 0.5, outputText: 3, outputImage: 60, tokensPerImage: 1120 } },
];

/** Verbrauchsangaben einer Gemini-Antwort (`usageMetadata`). */
export interface GeminiUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  candidatesTokensDetails?: { modality?: string; tokenCount?: number }[];
}

export interface ImageCost {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/**
 * Kosten eines Bildmodell-Aufrufs. Nennt die Antwort keinen Verbrauch, wird mit dem
 * Festpreis je Bild und einer groben Eingabe (560 Tokens je Eingabebild) gerechnet.
 */
export function imageCost(model: string, usage: GeminiUsage | undefined, images: number, inputImages: number): ImageCost {
  const price = (IMAGE_PRICES.find((p) => p.match.test(model)) ?? IMAGE_PRICES[IMAGE_PRICES.length - 1]).price;
  const inputTokens = usage?.promptTokenCount ?? inputImages * 560 + 300;
  const outTotal = (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0);
  const imageDetail = usage?.candidatesTokensDetails?.filter((d) => d.modality === 'IMAGE').reduce((n, d) => n + (d.tokenCount ?? 0), 0);
  // Ohne Aufschlüsselung: Bild-Tokens = Festwert je Bild, höchstens die gemeldete Ausgabe.
  const fallbackImage = images * price.tokensPerImage;
  const imageTokens = imageDetail || (usage?.candidatesTokenCount ? Math.min(fallbackImage, usage.candidatesTokenCount) : fallbackImage);
  const textTokens = Math.max(0, outTotal - imageTokens);
  return {
    inputTokens,
    outputTokens: imageTokens + textTokens,
    costUsd: (inputTokens * price.input + imageTokens * price.outputImage + textTokens * price.outputText) / 1e6,
  };
}

export interface UsageSum {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  images: number;
  costUsd: number;
}

const EMPTY_SUM: UsageSum = { calls: 0, inputTokens: 0, outputTokens: 0, images: 0, costUsd: 0 };

export function sumUsage(events: UsageEvent[]): UsageSum {
  return events.reduce<UsageSum>(
    (s, e) => ({
      calls: s.calls + 1,
      inputTokens: s.inputTokens + e.inputTokens,
      outputTokens: s.outputTokens + e.outputTokens,
      images: s.images + e.images,
      costUsd: s.costUsd + e.costUsd,
    }),
    EMPTY_SUM,
  );
}

/** Summen je Aufrufart, in fester Reihenfolge; Arten ohne Aufrufe entfallen. */
export function byKind(events: UsageEvent[]): { kind: UsageKind; sum: UsageSum }[] {
  return USAGE_KINDS.map((kind) => ({ kind, sum: sumUsage(events.filter((e) => e.kind === kind)) })).filter((r) => r.sum.calls > 0);
}

/** Summen je Modell, teuerstes zuerst. */
export function byModel(events: UsageEvent[]): { model: string; sum: UsageSum }[] {
  const models = [...new Set(events.map((e) => e.model))];
  return models.map((model) => ({ model, sum: sumUsage(events.filter((e) => e.model === model)) })).sort((a, b) => b.sum.costUsd - a.sum.costUsd);
}

function dayOf(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Summen je Kalendertag (lokale Zeit), neuester Tag zuerst. */
export function byDay(events: UsageEvent[]): { day: string; sum: UsageSum }[] {
  const days = [...new Set(events.map((e) => dayOf(e.at)))].sort().reverse();
  return days.map((day) => ({ day, sum: sumUsage(events.filter((e) => dayOf(e.at) === day)) }));
}

/**
 * Richtwerte je Vorgang in US-Dollar, solange noch nichts gemessen wurde
 * (Opus für Claude, Nano Banana 2.1 für Bilder, Pro für das Modell).
 */
export const REFERENCE_UNIT_USD: Record<UsageKind, number> = {
  'garment-analysis': 0.02,
  'shop-photo': 0.036,
  'studio-check': 0.018,
  'try-on': 0.04,
  avatar: 0.136,
  'body-anchors': 0.012,
  'garment-fit': 0.039,
  'avatar-back': 0.136,
  // Screenshot + Kurzfassung des Schranks + Urteil (Opus).
  'shop-check': 0.035,
  // Haiku + 1–2 Websuchen; nur Teile mit Marke, und je Marke + Art nur einmal für alle.
  'price-lookup': 0.012,
  // Sonnet 5.5, Aufwand „low“: Mittel aus erster Frage (Cache-Aufbau) und Folgefragen.
  'style-chat': 0.012,
  // Haiku liest eine Bestellmail (ca. 8 k Tokens Text, kurze JSON-Antwort).
  'mail-import': 0.002,
  // Gruppenfoto: Opus findet die Teile (ca. 2 k Tokens Bild, kurze JSON-Antwort), einmal je Foto.
  'photo-detect': 0.02,
  // Gruppenfoto: Nano Banana 2.1 löst je Teil das Teil heraus (wie ein Shop-Foto).
  'garment-extract': 0.039,
  // Anpassung prüfen: Sonnet vergleicht Produktfoto und angezogenes Bild (2 Bilder, kurze JSON-Antwort).
  'fit-check': 0.012,
  // Haiku liest einen Buchungs-Screenshot (1 Bild, kurze JSON-Antwort).
  'trip-read': 0.003,
  // Haiku liest ein bis zwei Sätze zum eigenen Anlass (kurzer Text, kurze JSON-Antwort).
  'occasion-read': 0.003,
  // Gemini Flash schaut auf den Taillen-Ausschnitt (1 Bild, kurze JSON-Antwort plus Denken).
  'try-on-check': 0.003,
  // Kostenloser zweiter Versuch, wenn das Oberteil falsch gesteckt war.
  'try-on-redo': 0.04,
};

export interface UnitCost {
  usd: number;
  /** true = aus echten Aufrufen gemittelt, false = Richtwert. */
  measured: boolean;
  /** Anzahl der Vorgänge, über die gemittelt wurde. */
  samples: number;
}

export interface UnitCosts {
  /** Ein Foto erkennen (Art, Farbe, Marke …). */
  analysis: UnitCost;
  /** Shop-Foto für ein Teil, inklusive KI-Prüfung und eventueller Wiederholung mit Pro. */
  shopPhoto: UnitCost;
  /** Ein Teil komplett: erkennen + Shop-Foto + Anpassen + Neupreis-Suche. */
  garment: UnitCost;
  /** Eine Anprobe-Vorschau. */
  tryOn: UnitCost;
  /** Persönliches Modell einrichten (einmalig): Modellbild + Körperpunkte. */
  avatar: UnitCost;
}

function avg(events: UsageEvent[], kind: UsageKind): UnitCost {
  const own = events.filter((e) => e.kind === kind);
  if (!own.length) return { usd: REFERENCE_UNIT_USD[kind], measured: false, samples: 0 };
  return { usd: sumUsage(own).costUsd / own.length, measured: true, samples: own.length };
}

/** Durchschnittskosten je Vorgang aus dem Protokoll; ohne Daten gelten die Richtwerte. */
export function unitCosts(events: UsageEvent[]): UnitCosts {
  const analysis = avg(events, 'garment-analysis');

  // Shop-Foto je Teil: alle Bild- und Prüfaufrufe geteilt durch die Zahl der bearbeiteten Teile.
  const shopEvents = events.filter((e) => e.kind === 'shop-photo' || e.kind === 'studio-check');
  const photos = shopEvents.filter((e) => e.kind === 'shop-photo');
  const withRef = photos.filter((e) => e.ref);
  const jobs = new Set(withRef.map((e) => e.ref)).size + (photos.length - withRef.length);
  const shopPhoto: UnitCost = jobs
    ? { usd: sumUsage(shopEvents).costUsd / jobs, measured: true, samples: jobs }
    : { usd: REFERENCE_UNIT_USD['shop-photo'] + REFERENCE_UNIT_USD['studio-check'], measured: false, samples: 0 };

  const fit = avg(events, 'garment-fit');
  const price = avg(events, 'price-lookup');
  const avatarImage = avg(events, 'avatar');
  const anchors = avg(events, 'body-anchors');
  return {
    analysis,
    shopPhoto,
    garment: { usd: analysis.usd + shopPhoto.usd + fit.usd + price.usd, measured: analysis.measured && shopPhoto.measured, samples: Math.min(analysis.samples, shopPhoto.samples) },
    tryOn: avg(events, 'try-on'),
    avatar: { usd: avatarImage.usd + anchors.usd, measured: avatarImage.measured, samples: avatarImage.samples },
  };
}

export interface Projection {
  id: string;
  label: string;
  usd: number;
  measured: boolean;
}

/** Hochrechnungen für typische Nutzung. Outfit-Vorschläge selbst rechnet die App lokal (kostenlos). */
export function projections(units: UnitCosts): Projection[] {
  return [
    { id: 'wardrobe-50', label: t('Schrank mit 50 Teilen anlegen'), usd: 50 * units.garment.usd, measured: units.garment.measured },
    { id: 'week-1', label: t('Eine Woche, täglich 1 Outfit anprobieren'), usd: 7 * units.tryOn.usd, measured: units.tryOn.measured },
    { id: 'week-2', label: t('Eine Woche, täglich 2 Outfits anprobieren'), usd: 14 * units.tryOn.usd, measured: units.tryOn.measured },
    { id: 'month-2', label: t('Ein Monat, täglich 2 Outfits anprobieren'), usd: 60 * units.tryOn.usd, measured: units.tryOn.measured },
  ];
}

/** „3,4 ct“ bzw. „1,70 $“ – Beträge unter einem Dollar in US-Cent. */
export function formatUsd(usd: number): string {
  if (usd < 0.995) {
    const ct = usd * 100;
    return t('{amount} ct', { amount: ct.toFixed(ct < 10 ? 1 : 0).replace('.', ',') });
  }
  return t('{amount} $', { amount: usd.toFixed(2).replace('.', ',') });
}

/** CSV des Protokolls (für die spätere Auswertung). */
export function usageCsv(events: UsageEvent[]): string {
  const rows = events.map((e) =>
    [new Date(e.at).toISOString(), e.kind, e.provider, e.model, e.inputTokens, e.outputTokens, e.images, e.costUsd.toFixed(5), e.ref ?? ''].join(';'),
  );
  return ['zeit;art;anbieter;modell;eingabe_tokens;ausgabe_tokens;bilder;kosten_usd;bezug', ...rows].join('\n');
}

import { create } from 'zustand';

import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { getSecret, setSecret } from '@/services/storage/secret';

/**
 * KI-Zugang. Zwei Betriebsarten:
 *  1. Backend (Produktion): EXPO_PUBLIC_API_URL zeigt auf den eigenen Server
 *     (siehe /server und services/backend). Die Schlüssel liegen nur dort.
 *  2. Eigener Schlüssel (Prototyp): Der Schlüssel wird in den Einstellungen
 *     eingegeben und im Keystore des Geräts abgelegt. Er steht weder im Repo
 *     noch im App-Paket.
 */
/** Nur für lokale Entwicklung (.env.local, nicht eingecheckt). */
const DEV_KEY: string = process.env.EXPO_PUBLIC_ANTHROPIC_API_KEY ?? '';

export const AI_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', hint: t('Beste Erkennung') },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', hint: t('Schneller') },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', hint: t('Am schnellsten und günstigsten') },
] as const;
export type AiModelId = (typeof AI_MODELS)[number]['id'];
export const DEFAULT_MODEL: AiModelId = 'claude-opus-5-5';

const KEY_API = 'anthropic_api_key';
const KEY_MODEL = 'ai_model';
const KEY_GEMINI = 'gemini_api_key';
const KEY_STUDIO_QUALITY = 'studio_quality';
const KEY_STUDIO_AUTO = 'studio_auto';
const KEY_CALENDAR = 'calendar_hints';
const KEY_DEV_TOOLS = 'dev_tools';

/**
 * Shop-Fotos: Google-Bildmodell. „auto“ = Nano Banana 2.1, Claude prüft das
 * Ergebnis, bei Mängeln automatisch neu mit Pro. „fast“ = nur 2.1, „best“ = nur Pro.
 */
export const STUDIO_QUALITIES = [
  { id: 'auto', label: t('Automatisch (empfohlen)'), hint: t('Nano Banana 2.1 mit KI-Prüfung, bei Mängeln neu mit Pro. Meist ca. 3 Cent pro Bild') },
  { id: 'fast', label: t('Nur Standard'), hint: t('Nano Banana 2.1 ohne Prüfung, ca. 3 Cent pro Bild') },
  { id: 'best', label: t('Immer Pro'), hint: t('Nano Banana Pro, ca. 13 Cent pro Bild') },
] as const;
export type StudioQuality = (typeof STUDIO_QUALITIES)[number]['id'];
/** Nur für lokale Entwicklung (.env.local, nicht eingecheckt). */
const DEV_GEMINI_KEY: string = process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '';

interface SettingsState {
  loaded: boolean;
  apiKey: string;
  model: AiModelId;
  /** Google-Gemini-Schlüssel für Shop-Fotos (Bildbearbeitung). */
  geminiKey: string;
  studioQuality: StudioQuality;
  /** Neue Teile nach dem Speichern automatisch in Shop-Fotos umwandeln. */
  studioAuto: boolean;
  /** Anlass aus dem Kalender vorschlagen (nur dieses Gerät, nicht in der Sicherung). */
  calendarHints: boolean;
  /** Das Kalender-Angebot auf „Heute“ wurde beantwortet oder weggeklickt. */
  calendarAsked: boolean;
  /** Entwickler-Bereich im Profil (Kosten, Diagnose, Demo). Für Kundinnen verborgen, freischalten per 7× Tippen auf die Version. */
  devTools: boolean;
  load: () => Promise<void>;
  setApiKey: (key: string) => Promise<void>;
  setModel: (model: AiModelId) => Promise<void>;
  setGeminiKey: (key: string) => Promise<void>;
  setStudioQuality: (q: StudioQuality) => Promise<void>;
  setStudioAuto: (on: boolean) => Promise<void>;
  /** Kalender-Vorschläge an/aus; jede Antwort (auch „Nicht jetzt“ = aus) zählt als gefragt. */
  setCalendarHints: (on: boolean) => Promise<void>;
  setDevTools: (on: boolean) => Promise<void>;
}

export const useSettings = create<SettingsState>((set) => ({
  loaded: false,
  apiKey: DEV_KEY,
  model: DEFAULT_MODEL,
  geminiKey: DEV_GEMINI_KEY,
  studioQuality: 'auto',
  studioAuto: true,
  calendarHints: false,
  calendarAsked: false,
  devTools: false,
  load: async () => {
    const [key, model, gemini, quality, auto, calendar, devTools] = await Promise.all([
      getSecret(KEY_API),
      getSecret(KEY_MODEL),
      getSecret(KEY_GEMINI),
      getSecret(KEY_STUDIO_QUALITY),
      getSecret(KEY_STUDIO_AUTO),
      getSecret(KEY_CALENDAR),
      getSecret(KEY_DEV_TOOLS),
    ]).catch(() => [null, null, null, null, null, null, null]);
    set({
      loaded: true,
      apiKey: key || DEV_KEY,
      model: AI_MODELS.some((m) => m.id === model) ? (model as AiModelId) : DEFAULT_MODEL,
      geminiKey: gemini || DEV_GEMINI_KEY,
      // Mit Backend entscheidet die App die Qualität (Kosten sind im Abo eingepreist).
      studioQuality: !isBackendMode() && (quality === 'best' || quality === 'fast') ? quality : 'auto',
      studioAuto: auto !== 'off',
      // „on“ / „off“ = beantwortet; leer = noch nie gefragt.
      calendarHints: calendar === 'on',
      calendarAsked: calendar === 'on' || calendar === 'off',
      devTools: devTools === 'on',
    });
  },
  setApiKey: async (key) => {
    const clean = key.trim();
    await setSecret(KEY_API, clean);
    set({ apiKey: clean || DEV_KEY });
  },
  setModel: async (model) => {
    await setSecret(KEY_MODEL, model);
    set({ model });
  },
  setGeminiKey: async (key) => {
    const clean = key.trim();
    await setSecret(KEY_GEMINI, clean);
    set({ geminiKey: clean || DEV_GEMINI_KEY });
  },
  setStudioQuality: async (studioQuality) => {
    await setSecret(KEY_STUDIO_QUALITY, studioQuality);
    set({ studioQuality });
  },
  setStudioAuto: async (studioAuto) => {
    await setSecret(KEY_STUDIO_AUTO, studioAuto ? 'on' : 'off');
    set({ studioAuto });
  },
  setCalendarHints: async (calendarHints) => {
    await setSecret(KEY_CALENDAR, calendarHints ? 'on' : 'off');
    set({ calendarHints, calendarAsked: true });
  },
  setDevTools: async (devTools) => {
    await setSecret(KEY_DEV_TOOLS, devTools ? 'on' : 'off');
    set({ devTools });
  },
}));

/** true, wenn Shop-Fotos erzeugt werden können. */
export function isStudioConfigured(state: Pick<SettingsState, 'geminiKey'> = useSettings.getState()): boolean {
  return isBackendMode() || !!state.geminiKey;
}

/** true, wenn KI-Aufrufe möglich sind (Proxy konfiguriert oder Schlüssel vorhanden). */
export function isAiConfigured(state: Pick<SettingsState, 'apiKey'> = useSettings.getState()): boolean {
  return isBackendMode() || !!state.apiKey;
}

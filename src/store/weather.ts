import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { addDays } from '@/domain/rotation';
import { weatherFor, type DayWeather, type WeatherCity } from '@/domain/weather';
import { fetchForecast } from '@/services/weather';
import { kvStorage } from '@/services/storage/kv';

export { searchCity } from '@/services/weather';

/** Höchstens ein Abruf in diesem Abstand (außer der Ort hat sich geändert). */
const REFRESH_MS = 3 * 60 * 60 * 1000;
/** Nach einem Fehlschlag frühestens nach dieser Pause erneut versuchen. */
const RETRY_MS = 60 * 1000;

interface WeatherState {
  /** Gewählter Ort; ohne Ort gibt es kein Wetter. */
  city?: WeatherCity;
  days: DayWeather[];
  /** Zeitpunkt des letzten erfolgreichen Abrufs (ms). */
  fetchedAt: number;
  /** Für welchen Ort `days` gilt (Koordinaten als Schlüssel). */
  fetchedFor?: string;
  /** Die Einladung „Ort festlegen“ auf „Heute“ wurde weggeklickt. */
  setupDismissed: boolean;
  /** Stand des letzten Abrufs (nicht gespeichert). */
  status: 'idle' | 'loading' | 'error';

  setCity: (city: WeatherCity | undefined) => void;
  dismissSetup: () => void;
  /** Lädt die Vorhersage, wenn nötig. Fehler bleiben stumm (dann eben ohne Wetter). */
  refreshWeather: (options?: { force?: boolean }) => Promise<void>;
}

const cityKey = (c: Pick<WeatherCity, 'lat' | 'lon'>) => `${c.lat.toFixed(3)},${c.lon.toFixed(3)}`;

/** Laufender Abruf – verhindert doppelte Anfragen bei schnellem Fokuswechsel. */
let inflight: { key: string; promise: Promise<void> } | null = null;
/** Letzter Versuch (auch erfolglos), damit offline nicht bei jedem Rendern neu gefragt wird. */
let lastAttempt: { key: string; at: number } | null = null;

export const useWeather = create<WeatherState>()(
  persist(
    (set, get) => ({
      city: undefined,
      days: [],
      fetchedAt: 0,
      fetchedFor: undefined,
      setupDismissed: false,
      status: 'idle',

      setCity: (city) => {
        set({ city, days: [], fetchedAt: 0, fetchedFor: undefined, status: 'idle' });
        if (city) void get().refreshWeather({ force: true });
      },

      dismissSetup: () => set({ setupDismissed: true }),

      refreshWeather: async (options) => {
        const { city, fetchedAt, fetchedFor } = get();
        if (!city) return;
        const key = cityKey(city);
        const fresh = fetchedFor === key && Date.now() - fetchedAt < REFRESH_MS;
        if (fresh && !options?.force) return;
        if (inflight?.key === key) return inflight.promise;
        if (!options?.force && lastAttempt?.key === key && Date.now() - lastAttempt.at < RETRY_MS) return;
        lastAttempt = { key, at: Date.now() };
        const promise: Promise<void> = (async () => {
          set({ status: 'loading' });
          try {
            const days = await fetchForecast(city);
            // Ort inzwischen gewechselt oder entfernt: Ergebnis verwerfen.
            const current = get().city;
            if (!current || cityKey(current) !== key) return;
            if (!days) set({ status: 'error' });
            else set({ days, fetchedAt: Date.now(), fetchedFor: key, status: 'idle' });
          } finally {
            if (inflight?.key === key) inflight = null;
          }
        })();
        inflight = { key, promise };
        return promise;
      },
    }),
    {
      name: 'weather-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ city, days, fetchedAt, fetchedFor, setupDismissed }) => ({ city, days, fetchedAt, fetchedFor, setupDismissed }),
    },
  ),
);

/** Vorhersage für einen Tag (YYYY-MM-DD), nur wenn sie zum aktuellen Ort gehört. */
export function selectDay(s: Pick<WeatherState, 'city' | 'days' | 'fetchedFor'>, date: string): DayWeather | undefined {
  if (!s.city || s.fetchedFor !== cityKey(s.city)) return undefined;
  return weatherFor(s.days, date);
}

/** Wetter für heute bzw. morgen (Datum des Geräts). */
export function useDayWeather(today: string, which: 'today' | 'tomorrow' = 'today'): DayWeather | undefined {
  const date = which === 'today' ? today : addDays(today, 1);
  return useWeather((s) => selectDay(s, date));
}

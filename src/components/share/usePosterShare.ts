import { useRef, useState, type ComponentRef } from 'react';
import type { View } from 'react-native';

import { shareImageAvailable, shareView } from '@/services/shareImage';

export type PosterShareState = 'idle' | 'busy' | 'done' | 'error';

/** Wartezeit vor der Aufnahme, damit gerade geladene Bilder sicher gezeichnet sind. */
const SETTLE_MS = 300;

/**
 * Poster als Bild teilen: `ref` an die Poster-Ansicht hängen, `share()` nimmt sie auf und öffnet
 * das Teilen-Menü. `available` = false auf alten APKs, in Expo Go und im Web (dann Text teilen).
 */
export function usePosterShare(aspect: number) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [state, setState] = useState<PosterShareState>('idle');
  const available = shareImageAvailable();

  const share = async (title: string, aspectOverride?: number) => {
    if (state === 'busy') return;
    setState('busy');
    try {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      const ok = await shareView(ref, { title, aspect: aspectOverride ?? aspect });
      setState(ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  };

  return { ref, state, share, available };
}

import { router } from 'expo-router';
import { create } from 'zustand';

/** Bildschirmfoto, das der Knopf am Rand für die Meldung aufgenommen hat (nicht gespeichert). */
export const useFeedbackDraft = create<{ shot: string | null }>(() => ({ shot: null }));

/** Meldeseite öffnen, wahlweise mit gerade aufgenommenem Bildschirmfoto. */
export function openFeedback(shot: string | null = null): void {
  useFeedbackDraft.setState({ shot });
  router.push('/feedback' as never);
}

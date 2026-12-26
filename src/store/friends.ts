import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { EMPTY_OVERVIEW, type AskView, type FriendsOverview } from '@/domain/friends';
import { kvStorage } from '@/services/storage/kv';

/** Frage, die ohne Internet entstanden ist: Teile statt Bilder, gebaut wird erst beim Senden. */
export interface OutboxAsk {
  id: string;
  createdAt: number;
  question: string;
  view: AskView;
  looks: { title: string; garmentIds: string[] }[];
  to: string[];
  groups: string[];
  /** Vom Server abgelehnt (z. B. Freundschaft beendet): bleibt mit Grund stehen, bis sie jemand löscht. */
  error?: string;
}

/**
 * Freunde und Gruppen: Zwischenspeicher dessen, was der Server weiß, damit die App sofort etwas zeigt, plus
 * Ausgang für Fragen ohne Internet. Bewusst nicht in der Cloud-Sicherung: Nach einem Handywechsel kommt alles vom Server.
 */
export interface FriendsState {
  overview: FriendsOverview;
  hydrated: boolean;
  /** Eigene offene Einladungen (der Server kennt nur den Hash des Codes). */
  invites: { code: string; url: string; expiresAt: number }[];
  outbox: OutboxAsk[];
  /** „Doppelt tippen für ein Herz“ schon erklärt. */
  heartHintSeen: boolean;
  /** „Mitteilung bei Antwort?“ beantwortet. */
  pushAsked: boolean;
  /** „Heute tragen“ sagt den Freunden Bescheid. */
  tellFriends: boolean;
  // Nur zur Laufzeit:
  loading: boolean;
}

const EMPTY = { overview: EMPTY_OVERVIEW, invites: [] as FriendsState['invites'], outbox: [] as OutboxAsk[], heartHintSeen: false, pushAsked: false, tellFriends: true };

export const useFriendsStore = create<FriendsState & { reset: () => void }>()(
  persist(
    (set) => ({
      ...EMPTY,
      hydrated: false,
      loading: false,
      reset: () => set({ ...EMPTY, loading: false }),
    }),
    {
      name: 'friends-v1',
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ overview, invites, outbox, heartHintSeen, pushAsked, tellFriends }) => ({ overview, invites, outbox, heartHintSeen, pushAsked, tellFriends }),
      onRehydrateStorage: () => () => useFriendsStore.setState({ hydrated: true }),
    },
  ),
);

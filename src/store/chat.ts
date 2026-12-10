import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { newId } from '@/domain/id';
import { CHAT_KEEP_CONVERSATIONS, CHAT_KEEP_MESSAGES, conversationTitle, type ChatMessage } from '@/domain/styleChat';
import { kvStorage } from '@/services/storage/kv';

/** Ein Gespräch mit der Stylistin. Gespeichert werden nur Text und Teil-IDs (keine Bilder). */
export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

/** Nachricht ohne ID und Zeitpunkt (vergibt der Store). */
type NewMessage = ChatMessage extends infer M ? (M extends ChatMessage ? Omit<M, 'id' | 'at'> : never) : never;

interface ChatState {
  hydrated: boolean;
  /** Neueste zuerst. */
  conversations: Conversation[];
  /** Neues Gespräch mit der ersten Frage; liefert Gespräch- und Nachrichten-ID. */
  start: (firstQuestion: string) => {
    conversationId: string;
    messageId: string;
  };
  /** Nachricht anhängen; liefert ihre ID. */
  append: (conversationId: string, message: NewMessage) => string;
  /** Frage als „nicht gesendet“ markieren bzw. die Markierung aufheben. */
  markFailed: (conversationId: string, messageId: string, failed: boolean) => void;
  /** Einzelne Nachricht entfernen (nicht gesendete Frage, die erneut ans Ende gestellt wird). */
  dropMessage: (conversationId: string, messageId: string) => void;
  remove: (conversationId: string) => void;
  clear: () => void;
}

/** Auf 10 Gespräche × 40 Nachrichten kürzen, neueste zuerst. */
function trim(list: Conversation[]): Conversation[] {
  return [...list]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, CHAT_KEEP_CONVERSATIONS)
    .map((c) => (c.messages.length > CHAT_KEEP_MESSAGES ? { ...c, messages: c.messages.slice(-CHAT_KEEP_MESSAGES) } : c));
}

export const useChat = create<ChatState>()(
  persist(
    (set) => ({
      hydrated: false,
      conversations: [],

      start: (firstQuestion) => {
        const now = Date.now();
        const conversationId = newId('c_');
        const messageId = newId('m_');
        const conversation: Conversation = {
          id: conversationId,
          title: conversationTitle(firstQuestion),
          createdAt: now,
          updatedAt: now,
          messages: [{ id: messageId, at: now, role: 'user', text: firstQuestion }],
        };
        set((s) => ({
          conversations: trim([conversation, ...s.conversations]),
        }));
        return { conversationId, messageId };
      },

      append: (conversationId, message) => {
        const id = newId('m_');
        const now = Date.now();
        set((s) => ({
          conversations: trim(
            s.conversations.map((c) =>
              c.id === conversationId
                ? {
                    ...c,
                    updatedAt: now,
                    messages: [...c.messages, { ...message, id, at: now } as ChatMessage],
                  }
                : c,
            ),
          ),
        }));
        return id;
      },

      markFailed: (conversationId, messageId, failed) =>
        set((s) => ({
          conversations: s.conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) => (m.id === messageId && m.role === 'user' ? { ...m, failed: failed || undefined } : m)),
                }
              : c,
          ),
        })),

      dropMessage: (conversationId, messageId) =>
        set((s) => ({
          conversations: s.conversations.map((c) => (c.id === conversationId ? { ...c, messages: c.messages.filter((m) => m.id !== messageId) } : c)),
        })),

      remove: (conversationId) =>
        set((s) => ({
          conversations: s.conversations.filter((c) => c.id !== conversationId),
        })),
      clear: () => set({ conversations: [] }),
    }),
    {
      name: 'chat-v1',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: ({ conversations }) => ({ conversations }),
      onRehydrateStorage: () => (state) => {
        if (state) state.conversations ??= [];
        // Auch bei Fehlern: ohne Flag bliebe der Chat beim Laden stehen.
        useChat.setState({ hydrated: true });
      },
    },
  ),
);

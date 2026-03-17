/**
 * Chat Session Store
 *
 * Zustand store with localStorage persistence for managing chat sessions.
 * Sessions are lightweight metadata -- actual messages are managed by AI SDK's useChat.
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Maximum number of sessions to retain */
const MAX_SESSIONS = 50;

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
}

export interface ChatStore {
  sessions: ChatSession[];
  currentSessionId: string | null;
  createSession: () => string;
  deleteSession: (id: string) => void;
  switchSession: (id: string) => void;
  updateSessionTitle: (id: string, title: string) => void;
  updateSessionMessageCount: (id: string, count: number) => void;
}

/** Generate a short random ID */
function generateId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const useChatStore = create<ChatStore>()(
  persist(
    (set, get) => ({
      sessions: [],
      currentSessionId: null,

      createSession: () => {
        const id = generateId();
        const now = new Date().toISOString();
        const session: ChatSession = {
          id,
          title: "New Chat",
          createdAt: now,
          updatedAt: now,
          messageCount: 0,
        };

        set((state) => {
          // Prepend new session, prune oldest if over max
          const updated = [session, ...state.sessions];
          if (updated.length > MAX_SESSIONS) {
            updated.splice(MAX_SESSIONS);
          }
          return {
            sessions: updated,
            currentSessionId: id,
          };
        });

        return id;
      },

      deleteSession: (id: string) => {
        set((state) => {
          const filtered = state.sessions.filter((s) => s.id !== id);
          const newCurrentId =
            state.currentSessionId === id ? (filtered[0]?.id ?? null) : state.currentSessionId;
          return {
            sessions: filtered,
            currentSessionId: newCurrentId,
          };
        });
      },

      switchSession: (id: string) => {
        const { sessions } = get();
        if (sessions.some((s) => s.id === id)) {
          set({ currentSessionId: id });
        }
      },

      updateSessionTitle: (id: string, title: string) => {
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === id ? { ...s, title, updatedAt: new Date().toISOString() } : s
          ),
        }));
      },

      updateSessionMessageCount: (id: string, count: number) => {
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === id ? { ...s, messageCount: count, updatedAt: new Date().toISOString() } : s
          ),
        }));
      },
    }),
    {
      name: "mythx-chat-sessions",
    }
  )
);

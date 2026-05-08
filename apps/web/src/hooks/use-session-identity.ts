"use client";

/**
 * useSessionIdentity — server-authoritative player identity for a session.
 *
 * Reads identity from the server-issued httpOnly cookie via GET /api/session-identity.
 * Falls back to sessionStorage for legacy sessions (pre-cookie) and auto-migrates.
 */

import { useState, useEffect } from "react";
import { SessionIdentitySchema, type SessionTokenPayload } from "@/lib/session-token";

export type SessionIdentity = SessionTokenPayload;

export type SessionIdentityState = SessionIdentity | "loading" | "unauthenticated";

export function useSessionIdentity(sessionId: string): SessionIdentityState {
  const [state, setState] = useState<SessionIdentityState>("loading");

  useEffect(() => {
    let cancelled = false;
    setState("loading");

    async function resolve() {
      // Try cookie-based identity
      try {
        const res = await fetch("/api/session-identity");
        if (res.ok) {
          const data = await res.json();
          if (data.sessionId === sessionId && !cancelled) {
            setState(SessionIdentitySchema.parse(data));
            return;
          }
        }
      } catch {
        // Fall through to legacy check
      }

      // Legacy migration: sessionStorage → cookie
      if (typeof window !== "undefined") {
        const legacyPlayerId = sessionStorage.getItem(`session:${sessionId}:playerId`);
        if (legacyPlayerId) {
          try {
            const res = await fetch(`/api/sessions/${sessionId}/token`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ playerId: legacyPlayerId }),
            });
            if (res.ok) {
              const identityRes = await fetch("/api/session-identity");
              if (identityRes.ok) {
                const data = await identityRes.json();
                if (data.sessionId === sessionId && !cancelled) {
                  setState(SessionIdentitySchema.parse(data));
                  return;
                }
              }
            }
          } catch {
            // Migration failed
          }
        }
      }

      // Host claim fallback — for sessions created on this machine
      // outside the normal browser flow (e.g. via the chat harness,
      // or in another browser whose cookies didn't carry over). The
      // server picks the first human player and mints a cookie.
      // Multiplayer being deferred makes this safe; tighten when it
      // returns. Only attempt this if the session has at least one
      // human player — otherwise the call 404s and we'd flap.
      try {
        const res = await fetch(`/api/sessions/${sessionId}/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "",
        });
        if (res.ok) {
          const identityRes = await fetch("/api/session-identity");
          if (identityRes.ok) {
            const data = await identityRes.json();
            if (data.sessionId === sessionId && !cancelled) {
              setState(SessionIdentitySchema.parse(data));
              return;
            }
          }
        }
      } catch {
        // Host-claim failed — fall through to unauthenticated.
      }

      if (!cancelled) setState("unauthenticated");
    }

    resolve();

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return state;
}

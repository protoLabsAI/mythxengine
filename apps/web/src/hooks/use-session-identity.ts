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

      if (!cancelled) setState("unauthenticated");
    }

    resolve();

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return state;
}

"use client";

/**
 * useSessionIdentity — server-authoritative player identity for a session.
 *
 * Replaces the old sessionStorage-based useIsHost approach. Reads identity
 * from the server-issued httpOnly cookie via GET /api/session-identity.
 *
 * Falls back to sessionStorage for legacy sessions (pre-cookie) and
 * auto-migrates by calling POST /api/sessions/[sessionId]/token.
 */

import { useState, useEffect } from "react";
import { SessionIdentitySchema, type SessionTokenPayload } from "@/lib/session-token";

export type SessionIdentity = SessionTokenPayload;

export type SessionIdentityState = SessionIdentity | "loading" | "unauthenticated";

export function useSessionIdentity(sessionId: string): SessionIdentityState {
  const [state, setState] = useState<SessionIdentityState>("loading");

  useEffect(() => {
    let cancelled = false;
    // Reset to loading when sessionId changes
    setState("loading");

    async function resolve() {
      console.log(`[useSessionIdentity] resolving for sessionId=${sessionId}`);

      // Try the cookie-based identity first
      try {
        const res = await fetch("/api/session-identity");
        console.log(`[useSessionIdentity] session-identity status=${res.status}`);
        if (res.ok) {
          const data = await res.json();
          console.log(
            `[useSessionIdentity] cookie sessionId=${data.sessionId}, url sessionId=${sessionId}, match=${data.sessionId === sessionId}`
          );
          // Cookie may be for a different session — validate
          if (data.sessionId === sessionId) {
            if (!cancelled) setState(SessionIdentitySchema.parse(data));
            return;
          }
        }
      } catch (err) {
        console.error("[useSessionIdentity] fetch error:", err);
      }

      // Legacy migration: check sessionStorage for pre-cookie sessions
      if (typeof window !== "undefined") {
        const legacyPlayerId = sessionStorage.getItem(`session:${sessionId}:playerId`);
        console.log(`[useSessionIdentity] legacy playerId=${legacyPlayerId}`);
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

      console.warn(`[useSessionIdentity] falling to unauthenticated, cancelled=${cancelled}`);
      if (!cancelled) setState("unauthenticated");
    }

    resolve();

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return state;
}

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
      // Track whether the identity probe reached a definitive
      // "no cookie" verdict (401/404 or success-with-mismatched-sid).
      // Only an explicit miss — not a transient 5xx or network error —
      // should let us proceed to the host-claim fallback below;
      // otherwise a server hiccup would happily mint a fresh host
      // cookie and overwrite a still-valid session identity.
      let identityProbeWasUnauthenticated = false;

      try {
        const res = await fetch("/api/session-identity");
        if (res.ok) {
          const data = await res.json();
          if (data.sessionId === sessionId && !cancelled) {
            setState(SessionIdentitySchema.parse(data));
            return;
          }
          // 200 but for a different session — treat as unauthenticated
          // for this sessionId, the legacy/host-claim paths are valid.
          identityProbeWasUnauthenticated = true;
        } else if (res.status === 401 || res.status === 404) {
          identityProbeWasUnauthenticated = true;
        }
        // Any other status (5xx, etc.) leaves the flag false → we
        // bail out as "unauthenticated" without minting a new cookie.
      } catch {
        // Network failure — same treatment as 5xx. Don't host-claim.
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
      // returns. Gated on the explicit-unauthenticated flag so a
      // transient identity-endpoint failure doesn't replace a valid
      // cookie with a freshly-minted one.
      if (identityProbeWasUnauthenticated) {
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

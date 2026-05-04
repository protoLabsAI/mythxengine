"use client";

/**
 * Deep-link bridge for `mythxengine://activate?token=<TOKEN>`.
 *
 * The customer's purchase email contains a clickable link with this
 * scheme. The OS hands the URL to our Tauri app (or opens it on
 * cold start), which forwards it to the JS layer via the
 * `@tauri-apps/plugin-deep-link` API. We parse the token and open
 * the activation modal pre-filled, which auto-submits.
 *
 * Architecture:
 *
 *   Email link     →   OS    →   Tauri runtime   →   This provider
 *   (mythxengine://...)         (deep-link plugin)    (parses + dispatches)
 *                                                             ↓
 *                                                    LicenseActivationModal
 *                                                    (initialToken = parsed)
 *
 * Why a CustomEvent rather than a Context value: any component
 * anywhere can render the modal without having to be wrapped by this
 * provider. The provider mounts once at the app root and fires events
 * the modal listens for.
 *
 * Web preview (non-Tauri) is a no-op: the dynamic import of the plugin
 * fails gracefully and the listener never wires. We don't ship a
 * fallback URL handler in the browser because the only realistic
 * route there is "user clicks an http(s) link," which the existing
 * pricing/email-template flow handles separately.
 */

import { useEffect } from "react";

const DEEP_LINK_EVENT = "mythx:license-deep-link" as const;

/**
 * Custom event payload dispatched on `window` whenever a deep-link
 * activation URL lands. Components like the activation modal can
 * listen via `window.addEventListener(DEEP_LINK_EVENT, handler)`.
 */
export interface LicenseDeepLinkEventDetail {
  /** The raw token from the URL's `token` query param. */
  token: string;
  /** The full URL string for logging / future-routing. */
  url: string;
}

export type LicenseDeepLinkEvent = CustomEvent<LicenseDeepLinkEventDetail>;

export const LICENSE_DEEP_LINK_EVENT = DEEP_LINK_EVENT;

/**
 * Parse a `mythxengine://...` URL and pull out the token if it's the
 * activation form. Returns null for malformed URLs, wrong host
 * (`mythxengine://something-else`), or missing token. Anything
 * non-null is safe to pass to the activation modal — the modal
 * itself runs full Ed25519 verification before persisting, so we
 * don't need to validate the format here beyond "non-empty string".
 */
export function parseActivationDeepLink(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  if (parsed.protocol !== "mythxengine:") return null;

  // The two URL forms we accept:
  //   mythxengine://activate?token=...        (host = "activate")
  //   mythxengine:activate?token=...          (opaque path; host = "")
  // The second form is what some OS link handlers produce. Normalize.
  const isActivate =
    parsed.hostname === "activate" ||
    parsed.pathname === "//activate" ||
    parsed.pathname === "activate" ||
    // URL with no host: pathname is the part after the colon.
    (parsed.hostname === "" && parsed.pathname.replace(/^\/+/, "") === "activate");

  if (!isActivate) return null;

  const token = parsed.searchParams.get("token");
  if (!token || token.trim() === "") return null;
  return token.trim();
}

/**
 * Mount once at the app root. Subscribes to the Tauri deep-link
 * plugin's onOpenUrl + reads any URLs the OS handed the app on cold
 * start, then fires `LICENSE_DEEP_LINK_EVENT` for each token.
 *
 * Renders nothing — purely an effect host.
 */
export function LicenseDeepLinkProvider() {
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let cancelled = false;

    async function setup() {
      // Dynamic import so non-Tauri builds (browser preview, SSR)
      // don't even try to load the plugin — the import itself
      // throws on web because it tries to call into the Tauri IPC.
      let plugin: typeof import("@tauri-apps/plugin-deep-link");
      try {
        plugin = await import("@tauri-apps/plugin-deep-link");
      } catch (err) {
        // Browser / web preview — no Tauri runtime. Bail silently.
        console.debug("[license-deep-link] plugin not available (non-Tauri build):", err);
        return;
      }

      if (cancelled) return;

      // Cold-start URLs: if the user clicked the email link with the
      // app closed, the OS opens us with the URL pre-loaded. The
      // plugin returns it here. Note: only fires once per launch.
      try {
        const initial = await plugin.getCurrent();
        if (initial && initial.length > 0 && !cancelled) {
          for (const url of initial) {
            handleUrl(url);
          }
        }
      } catch (err) {
        console.warn("[license-deep-link] getCurrent failed:", err);
      }

      if (cancelled) return;

      // Subsequent URLs: the user clicked the email link while the
      // app was already running. The plugin fires this for every
      // delivery; we de-dupe by checking if the token would land us
      // on a no-op (modal already showing) downstream.
      //
      // Race guard: if unmount fires while we're awaiting
      // onOpenUrl(), the subscribe call still resolves and could
      // leave a live listener attached because cleanup ran with
      // unlisten === null. Capture the stop handle locally, recheck
      // cancelled, and call stop() immediately if so.
      try {
        const stop = await plugin.onOpenUrl((urls) => {
          if (cancelled) return;
          for (const url of urls) {
            handleUrl(url);
          }
        });
        if (cancelled) {
          try {
            stop();
          } catch {
            // Best-effort cleanup of the racing subscription.
          }
          return;
        }
        unlisten = stop;
      } catch (err) {
        console.warn("[license-deep-link] onOpenUrl subscribe failed:", err);
      }
    }

    void setup();

    return () => {
      cancelled = true;
      if (unlisten) {
        try {
          unlisten();
        } catch {
          // Best-effort — listener may already be gone.
        }
      }
    };
  }, []);

  return null;
}

/**
 * Redact the `token` query param before logging — the URL might
 * contain a real activation token even when the rest of the URL is
 * malformed (e.g. wrong host, opaque-path quirks). Console output
 * lands in devtools / telemetry / shared dashboards; treat it as
 * untrusted-by-default and never log raw tokens.
 */
function redactDeepLinkForLog(raw: string): string {
  try {
    const u = new URL(raw);
    if (u.searchParams.has("token")) u.searchParams.set("token", "[redacted]");
    return u.toString();
  } catch {
    return "[malformed-url]";
  }
}

function handleUrl(url: string): void {
  const token = parseActivationDeepLink(url);
  if (!token) {
    console.warn(
      "[license-deep-link] ignored malformed/non-activate url:",
      redactDeepLinkForLog(url)
    );
    return;
  }
  if (typeof window === "undefined") return;
  const event: LicenseDeepLinkEvent = new CustomEvent(DEEP_LINK_EVENT, {
    detail: { token, url },
  });
  window.dispatchEvent(event);
}

"use client";

/**
 * App-root host that:
 *   1. Mounts the deep-link provider (subscribes to mythxengine:// URLs)
 *   2. Listens for the `mythx:license-deep-link` custom event
 *   3. Opens `LicenseActivationModal` with the parsed token
 *
 * This is the "deep-link plumbing" piece — separate from any explicit
 * "Activate" buttons in the UI. Those mount their own modal instance
 * with their own state. This host's modal only opens in response to a
 * URL hand-off from the OS.
 *
 * Render once at the layout root. Renders nothing visible until a
 * deep-link arrives.
 */

import { useEffect, useState } from "react";
import { LicenseActivationModal } from "./LicenseActivationModal";
import {
  LicenseDeepLinkProvider,
  LICENSE_DEEP_LINK_EVENT,
  type LicenseDeepLinkEvent,
} from "./LicenseDeepLinkProvider";

export function LicenseDeepLinkActivationHost() {
  const [pendingToken, setPendingToken] = useState<string | null>(null);

  useEffect(() => {
    const onDeepLink = (e: Event) => {
      const detail = (e as LicenseDeepLinkEvent).detail;
      // Trim before checking truthiness so a whitespace-only token
      // (e.g. "   ") doesn't open + auto-submit the modal — the parser
      // already trims the URL form, but a synthetic event with a
      // whitespace `token` would otherwise slip through here.
      const trimmed = detail?.token?.trim();
      if (!trimmed) return;
      setPendingToken(trimmed);
    };
    window.addEventListener(LICENSE_DEEP_LINK_EVENT, onDeepLink);
    return () => window.removeEventListener(LICENSE_DEEP_LINK_EVENT, onDeepLink);
  }, []);

  return (
    <>
      <LicenseDeepLinkProvider />
      <LicenseActivationModal
        open={pendingToken !== null}
        onClose={() => setPendingToken(null)}
        initialToken={pendingToken ?? undefined}
        onActivated={() => {
          // Modal stays open showing the success panel; user clicks
          // "Continue" which calls onClose. Don't auto-dismiss here
          // so the customer sees the confirmation.
        }}
      />
    </>
  );
}

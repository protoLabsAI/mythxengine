/**
 * React binding around the license-kit status helpers.
 *
 * Single shared cache + subscriber set per page. Components that gate
 * on entitlement just `const license = useLicense()` and check
 * `isPaid(license)` — no per-component re-verification, no prop drilling.
 *
 * Re-fires after `activateLicense` / `deactivateLicense`, on window
 * focus, and on a manual `refreshLicense()` call (for the URL-scheme
 * handler that lands tokens out-of-band from the React tree).
 */

"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  getLicenseStatus,
  activateLicense as kitActivate,
  deactivateLicense as kitDeactivate,
  type LicenseStatusOptions,
} from "@mythxengine/license-kit/status";
import type { LicenseStatus } from "@mythxengine/license-kit";
import { getLicenseStorage, getLicensePublicKey, getBuildDate } from "@/lib/license/client";

// ─── shared cache ───────────────────────────────────────────────────────────

const DEMO_STATUS: LicenseStatus = Object.freeze({
  tier: "demo",
  id: null,
  updatesUntil: null,
  expired: false,
  payload: null,
});

let cached: LicenseStatus = DEMO_STATUS;
const subscribers = new Set<() => void>();

// Monotonic counter — every cache write claims a sequence number.
// Async results that resolve out of order check their seq against the
// latest before applying. Without this guard a slow `refreshLicense`
// resolving after a fresh `activateLicense` could clobber the new
// status with a stale demo read.
let writeSeq = 0;

function nextSeq(): number {
  writeSeq += 1;
  return writeSeq;
}

function commit(seq: number, next: LicenseStatus): boolean {
  // Drop the write if a later operation has already committed.
  if (seq < writeSeq) return false;
  cached = next;
  notify();
  return true;
}

function notify(): void {
  for (const fn of subscribers) fn();
}

function subscribe(fn: () => void): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

function snapshot(): LicenseStatus {
  return cached;
}

function statusOpts(): LicenseStatusOptions {
  return {
    storage: getLicenseStorage(),
    publicKey: getLicensePublicKey(),
    buildDate: getBuildDate(),
  };
}

/**
 * Re-read storage + verify. Updates the cache and notifies subscribers
 * iff the status actually changed (`id`, `expired`, OR `updatesUntil`
 * — covers renewal-with-same-id where the user re-activated against a
 * later updates_until).
 *
 * Out-of-order safe via the writeSeq guard in commit().
 */
export async function refreshLicense(): Promise<LicenseStatus> {
  const seq = nextSeq();
  const next = await getLicenseStatus(statusOpts());
  if (
    next.id !== cached.id ||
    next.expired !== cached.expired ||
    next.updatesUntil !== cached.updatesUntil
  ) {
    commit(seq, next);
  }
  return next;
}

// ─── hook ───────────────────────────────────────────────────────────────────

/**
 * Subscribe to the current license status. The first render returns
 * the cached status (demo until the first `refreshLicense` resolves);
 * a `useEffect` triggers the refresh on mount + on window focus.
 */
export function useLicense(): LicenseStatus {
  const status = useSyncExternalStore(subscribe, snapshot, () => DEMO_STATUS);

  useEffect(() => {
    void refreshLicense();
    const onFocus = () => void refreshLicense();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  return status;
}

/**
 * Imperative activation. Returns the resolved status; throws
 * `LicenseError` on a bad token (the modal surfaces the error code).
 */
export async function activateLicense(token: string): Promise<LicenseStatus> {
  const seq = nextSeq();
  const next = await kitActivate(token, statusOpts());
  commit(seq, next);
  return next;
}

/**
 * Imperative deactivation. Returns the demo status the rest of the
 * app should adopt immediately.
 */
export async function deactivateLicense(): Promise<LicenseStatus> {
  const seq = nextSeq();
  const next = await kitDeactivate({ storage: getLicenseStorage() });
  commit(seq, next);
  return next;
}

/**
 * Convenience for components that only need the action handlers
 * (e.g. the activation modal) without subscribing to status changes.
 */
export function useLicenseActions(): {
  activate: (token: string) => Promise<LicenseStatus>;
  deactivate: () => Promise<LicenseStatus>;
  refresh: () => Promise<LicenseStatus>;
} {
  return {
    activate: useCallback(activateLicense, []),
    deactivate: useCallback(deactivateLicense, []),
    refresh: useCallback(refreshLicense, []),
  };
}

/**
 * Test helper — clears the in-memory cache and subscriber set so tests
 * stay isolated. Production callers never need this.
 */
export function __resetLicenseCacheForTests(): void {
  cached = DEMO_STATUS;
  subscribers.clear();
  writeSeq = 0;
}

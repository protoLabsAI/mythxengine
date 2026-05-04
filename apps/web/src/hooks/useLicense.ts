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

// Monotonic counters — `issuedSeq` advances every time an operation
// claims a slot (before its async work starts); `committedSeq` only
// advances when an operation actually writes to the cache. The drop
// rule compares against `committedSeq`, NOT `issuedSeq`, so an
// operation that claimed a higher seq but then failed (e.g. an
// activate that throws on bad signature) doesn't invalidate an
// older in-flight refresh that's still legitimately current.
//
// Without this distinction: refresh starts (issued=1), activate
// starts (issued=2) and throws, refresh's commit(seq=1) gets dropped
// because 1 < 2 even though no newer state was ever committed. The
// user's valid stored license stays stuck at demo.
let issuedSeq = 0;
let committedSeq = 0;

function nextSeq(): number {
  issuedSeq += 1;
  return issuedSeq;
}

function commit(seq: number, next: LicenseStatus): boolean {
  if (seq < committedSeq) return false;
  committedSeq = seq;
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
 * Out-of-order safe via the issuedSeq/committedSeq guard in commit().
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

// ─── singleton init (refresh + focus listener) ──────────────────────────────
//
// The page-level effect that triggers initial refresh + wires the
// window focus listener runs ONCE per page, regardless of how many
// `useLicense()` consumers mount. Earlier shape (effect inside
// useLicense) added one listener per consumer and N initial-refresh
// calls — the cache deduplicated the work but every consumer paid
// the listener cost.
//
// Ref-counted so test environments can mount/unmount the singleton
// cleanly via __resetLicenseCacheForTests; in production the count
// only grows.

let initRefCount = 0;
let onFocus: (() => void) | null = null;

/**
 * Fire-and-forget refresh that swallows errors. The singleton init
 * fires this on mount and on every window focus — both are
 * background-update sites where an unhandled rejection (e.g. from a
 * malformed env var that throws synchronously inside statusOpts())
 * shouldn't crash the page or surface as an uncaught-promise error.
 *
 * The error path is logged so support can still see what happened
 * via devtools; the cache stays at whatever it was last (demo on
 * cold start, the previous value otherwise) which is the right
 * "fail-closed-but-keep-running" behavior for a gating layer.
 *
 * Imperative callers (`activateLicense`, the `useLicenseActions`
 * surfacing of `refreshLicense`) keep the original throwing version
 * so the modal can show the precise error.
 */
function safeBackgroundRefresh(): void {
  try {
    refreshLicense().catch((err) => {
      console.warn("[useLicense] background refresh failed:", err);
    });
  } catch (err) {
    // refreshLicense itself can throw synchronously if statusOpts()
    // (env-config getters) rejects malformed input before reaching
    // the awaitable body. Catch that path too so neither failure
    // mode lands as an unhandled rejection.
    console.warn("[useLicense] background refresh threw synchronously:", err);
  }
}

function initLicenseEffectsOnce(): () => void {
  initRefCount += 1;
  if (initRefCount === 1) {
    safeBackgroundRefresh();
    onFocus = () => safeBackgroundRefresh();
    if (typeof window !== "undefined") {
      window.addEventListener("focus", onFocus);
    }
  }
  return () => {
    initRefCount -= 1;
    if (initRefCount === 0 && onFocus) {
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", onFocus);
      }
      onFocus = null;
    }
  };
}

// ─── hook ───────────────────────────────────────────────────────────────────

/**
 * Subscribe to the current license status. The first render returns
 * the cached status (demo until the first `refreshLicense` resolves).
 * The page-level refresh + focus listener is wired exactly once via
 * a ref-counted singleton, so mounting many consumers doesn't
 * stack listeners.
 */
export function useLicense(): LicenseStatus {
  const status = useSyncExternalStore(subscribe, snapshot, () => DEMO_STATUS);

  useEffect(() => initLicenseEffectsOnce(), []);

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
  issuedSeq = 0;
  committedSeq = 0;
  // Best-effort cleanup of the singleton focus listener so a
  // subsequent test that mounts useLicense gets a fresh init.
  if (onFocus && typeof window !== "undefined") {
    window.removeEventListener("focus", onFocus);
  }
  onFocus = null;
  initRefCount = 0;
}

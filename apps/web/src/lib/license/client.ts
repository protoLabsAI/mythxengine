/**
 * Client-side license configuration for the web/Tauri runtime.
 *
 * Resolves:
 *   - The public key (build-time inlined via NEXT_PUBLIC_LICENSE_PUBLIC_KEY)
 *   - The storage adapter — picks at runtime:
 *       desktop (Tauri runtime detected) → OS keychain via Tauri commands
 *       web preview / SSR-time             → WebStorage (localStorage)
 *   - The build date (NEXT_PUBLIC_BUILD_DATE) for the expired-updates check
 *
 * Never imported from server-side code — keeps the browser-only
 * `localStorage` reference out of the SSR bundle.
 */

"use client";

import { z } from "zod";
import { WebStorageLicenseStorage, type LicenseStorage } from "@mythxengine/license-kit/storage";
import { tryCreateTauriKeychainStorage } from "./tauri-keychain";

// Schemas for the env-backed config. Validated lazily on first read
// (not at module load) so tests can override before validation fires
// and so a misconfigured-but-unread env doesn't crash module init.
//
// Public key: Ed25519 raw key, exactly 64 hex chars (32 bytes).
// Build date: ISO 8601 datetime string parseable by Date.
const PublicKeySchema = z
  .string()
  .regex(/^[0-9a-fA-F]{64}$/, "must be 64 hex characters (Ed25519 raw public key)");
const BuildDateSchema = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "must be an ISO 8601 datetime");

// Test overrides — null in production, set by __setPublicKeyForTests
// / __setBuildDateForTests so unit tests can swap values without
// re-importing the module (env reads at module load are too late).
let testPublicKeyOverride: string | null = null;
let testBuildDateOverride: string | null = null;

/**
 * Public key the license tokens were signed with. Inlined at build
 * time as a hex string via NEXT_PUBLIC_LICENSE_PUBLIC_KEY. When unset
 * (dev preview without a real key), falls back to a sentinel — the
 * kit's verify will reject any real-world token, which is the correct
 * demo behavior in that case.
 *
 * Resolved via getter (not a top-level const) so tests can swap the
 * value through `__setPublicKeyForTests` between cases.
 *
 * To wire for real:
 *   1. `generateKeypair()` from @mythxengine/license-kit/sign
 *   2. Set NEXT_PUBLIC_LICENSE_PUBLIC_KEY=<64-char hex pub> in env
 *   3. Set LICENSE_SIGNING_PRIVATE_KEY=<64-char hex priv> on the backend
 */
export function getLicensePublicKey(): string {
  if (testPublicKeyOverride !== null) return testPublicKeyOverride;
  const fromEnv = process.env.NEXT_PUBLIC_LICENSE_PUBLIC_KEY;
  // Unset → demo sentinel (kit's verify will reject any real token,
  // which is the correct demo behavior).
  if (!fromEnv) return "0".repeat(64);
  // Set but malformed (wrong length, non-hex) is a deploy bug, not a
  // demo state. Throw loudly here rather than silently propagate
  // garbage into the kit's verify path where it surfaces as a
  // confusing BAD_SIGNATURE for every legitimate token.
  const parsed = PublicKeySchema.safeParse(fromEnv);
  if (!parsed.success) {
    throw new Error(
      `NEXT_PUBLIC_LICENSE_PUBLIC_KEY is malformed: ${parsed.error.issues[0]?.message ?? "invalid"}`
    );
  }
  return parsed.data;
}

/**
 * Build date used for the expired-updates check. Inlined at build
 * time. When unset (dev), uses an unreachable past date so nothing
 * looks expired in development.
 */
export function getBuildDate(): string {
  if (testBuildDateOverride !== null) return testBuildDateOverride;
  const fromEnv = process.env.NEXT_PUBLIC_BUILD_DATE;
  if (!fromEnv) return "1970-01-01T00:00:00.000Z";
  const parsed = BuildDateSchema.safeParse(fromEnv);
  if (!parsed.success) {
    throw new Error(
      `NEXT_PUBLIC_BUILD_DATE is malformed: ${parsed.error.issues[0]?.message ?? "invalid"}`
    );
  }
  return parsed.data;
}

/**
 * Single shared storage instance for the page. Lazy because we can't
 * touch `localStorage` until after hydration in some setups (server
 * components import this transitively otherwise).
 *
 * Selection order:
 *   1. Tauri runtime detected → OS keychain (macOS Keychain / Linux
 *      Secret Service / Windows Credential Manager) via the Rust
 *      commands in apps/desktop/src-tauri/src/license_keychain.rs.
 *      This is the production path — tokens never touch the
 *      browser's localStorage on desktop.
 *   2. Otherwise → WebStorage. Used by the web preview build (no
 *      Tauri runtime) and dev. localStorage is NOT a substitute for
 *      keychain in production; the Tauri detection above ensures
 *      shipped desktop builds always pick keychain.
 */
let cachedStorage: LicenseStorage | null = null;

export function getLicenseStorage(): LicenseStorage {
  if (cachedStorage) return cachedStorage;
  if (typeof window === "undefined") {
    throw new Error(
      "getLicenseStorage() called outside the browser — call from client components only"
    );
  }
  // Try keychain first; falls back to WebStorage on the web side.
  const keychain = tryCreateTauriKeychainStorage();
  if (keychain) {
    cachedStorage = keychain;
    return cachedStorage;
  }
  if (typeof window.localStorage === "undefined") {
    throw new Error("getLicenseStorage() — neither Tauri keychain nor localStorage available");
  }
  cachedStorage = new WebStorageLicenseStorage(window.localStorage);
  return cachedStorage;
}

/**
 * Test helper — resets the cached storage so tests can swap in a
 * MemoryLicenseStorage between cases.
 */
export function __setLicenseStorageForTests(storage: LicenseStorage | null): void {
  cachedStorage = storage;
}

export function __setPublicKeyForTests(key: string | null): void {
  testPublicKeyOverride = key;
}

export function __setBuildDateForTests(date: string | null): void {
  testBuildDateOverride = date;
}

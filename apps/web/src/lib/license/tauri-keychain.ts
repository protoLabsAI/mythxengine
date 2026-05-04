/**
 * OS-keychain `LicenseStorage` adapter — invokes the Rust commands
 * exposed in `apps/desktop/src-tauri/src/license_keychain.rs`.
 *
 * Used in place of `WebStorageLicenseStorage` when running inside
 * the Tauri desktop shell, so the activated license token lives in
 * the platform credential store (macOS Keychain / Linux Secret
 * Service / Windows Credential Manager) rather than localStorage.
 *
 * Selection happens in `getLicenseStorage()` (./client.ts) —
 * detect-Tauri then pick this; otherwise fall back to WebStorage.
 *
 * Why duck-type the invoke instead of importing `@tauri-apps/api`:
 *   - The web preview / Cloudflare Pages build doesn't have the
 *     Tauri runtime; importing from `@tauri-apps/api` would either
 *     throw at module load or pull dead Tauri code into the SSR
 *     bundle. The IPC global (`__TAURI_INTERNALS__.invoke`) is set
 *     up by Tauri before any JS runs, so we read it lazily.
 *   - Keeps this module Storybook-renderable and unit-testable in
 *     plain jsdom without mocking the entire `@tauri-apps/api`
 *     package surface.
 */

import { z } from "zod";
import type { LicenseStorage } from "@mythxengine/license-kit/storage";

type TauriInvoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

const KeychainReadSchema = z.string().nullable();

/**
 * Returns the Tauri IPC `invoke` function if we're running inside
 * the desktop shell, null otherwise. Use to feature-detect at
 * runtime without static-importing any Tauri module.
 */
export function getTauriInvoke(): TauriInvoke | null {
  if (typeof window === "undefined") return null;
  const globals = (
    window as unknown as {
      __TAURI_INTERNALS__?: { invoke?: TauriInvoke };
    }
  ).__TAURI_INTERNALS__;
  return globals?.invoke ?? null;
}

/**
 * `LicenseStorage` backed by the OS keychain via Tauri commands.
 * Mirrors the kit's interface (read / write / clear) so it slots
 * into `getLicenseStatus` / `activateLicense` without changes.
 *
 * Errors propagate as `Error` instances with the keychain layer's
 * message attached. The kit's `getLicenseStatus` catches storage
 * read failures at the boundary and falls back to demo mode, so a
 * locked keychain doesn't crash the app — the user just lands in
 * demo and can re-activate after unlocking.
 */
export class TauriKeychainLicenseStorage implements LicenseStorage {
  constructor(private readonly invoke: TauriInvoke) {}

  async read(): Promise<string | null> {
    const raw = await this.invoke<unknown>("license_keychain_read");
    return KeychainReadSchema.parse(raw);
  }

  async write(token: string): Promise<void> {
    await this.invoke<void>("license_keychain_write", { token });
  }

  async clear(): Promise<void> {
    await this.invoke<void>("license_keychain_clear");
  }
}

/**
 * Convenience: returns a `TauriKeychainLicenseStorage` if the Tauri
 * runtime is present, null otherwise. The client wiring uses this
 * to pick keychain vs WebStorage at boot.
 */
export function tryCreateTauriKeychainStorage(): TauriKeychainLicenseStorage | null {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  return new TauriKeychainLicenseStorage(invoke);
}

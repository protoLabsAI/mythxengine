/**
 * Unit tests for the Tauri keychain LicenseStorage adapter.
 *
 * No actual Tauri runtime — we stub `window.__TAURI_INTERNALS__.invoke`
 * so the adapter can be exercised in plain jsdom. The Rust-side
 * commands themselves are integration territory and need a real
 * `tauri dev` to verify end-to-end.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  TauriKeychainLicenseStorage,
  getTauriInvoke,
  tryCreateTauriKeychainStorage,
} from "../tauri-keychain";

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

function installTauriInvoke(impl: Invoke): void {
  (window as unknown as { __TAURI_INTERNALS__?: { invoke: Invoke } }).__TAURI_INTERNALS__ = {
    invoke: impl,
  };
}

function clearTauriInvoke(): void {
  delete (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
}

beforeEach(() => {
  clearTauriInvoke();
});

afterEach(() => {
  clearTauriInvoke();
  vi.restoreAllMocks();
});

describe("getTauriInvoke", () => {
  it("returns null when the Tauri global isn't present", () => {
    expect(getTauriInvoke()).toBeNull();
  });

  it("returns the invoke function when the Tauri global is present", () => {
    const invoke = vi.fn();
    installTauriInvoke(invoke);
    expect(getTauriInvoke()).toBe(invoke);
  });

  it("returns null if the global exists but invoke is missing", () => {
    (window as unknown as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {};
    expect(getTauriInvoke()).toBeNull();
  });
});

describe("tryCreateTauriKeychainStorage", () => {
  it("returns null when Tauri isn't available (web preview / SSR)", () => {
    expect(tryCreateTauriKeychainStorage()).toBeNull();
  });

  it("returns a TauriKeychainLicenseStorage instance when Tauri is available", () => {
    installTauriInvoke(vi.fn());
    expect(tryCreateTauriKeychainStorage()).toBeInstanceOf(TauriKeychainLicenseStorage);
  });
});

describe("TauriKeychainLicenseStorage", () => {
  it("read invokes license_keychain_read and returns the token", async () => {
    const invoke = vi.fn().mockResolvedValue("v1.test-token");
    const storage = new TauriKeychainLicenseStorage(invoke);

    const result = await storage.read();

    expect(invoke).toHaveBeenCalledWith("license_keychain_read");
    expect(result).toBe("v1.test-token");
  });

  it("read returns null when nothing is stored (Rust returns Option::None)", async () => {
    const invoke = vi.fn().mockResolvedValue(null);
    const storage = new TauriKeychainLicenseStorage(invoke);

    expect(await storage.read()).toBeNull();
  });

  it("write invokes license_keychain_write with the token in args", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const storage = new TauriKeychainLicenseStorage(invoke);

    await storage.write("v1.fresh-token");

    expect(invoke).toHaveBeenCalledWith("license_keychain_write", {
      token: "v1.fresh-token",
    });
  });

  it("clear invokes license_keychain_clear", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const storage = new TauriKeychainLicenseStorage(invoke);

    await storage.clear();

    expect(invoke).toHaveBeenCalledWith("license_keychain_clear");
  });

  it("propagates errors from the keychain layer (locked, permission denied, etc.)", async () => {
    // The kit's getLicenseStatus catches storage.read() failures at the
    // boundary and falls back to demo, so a thrown error here is the
    // contract — adapter doesn't swallow.
    const invoke = vi.fn().mockRejectedValue(new Error("keyring read failed: locked"));
    const storage = new TauriKeychainLicenseStorage(invoke);

    await expect(storage.read()).rejects.toThrow("keyring read failed: locked");
  });
});

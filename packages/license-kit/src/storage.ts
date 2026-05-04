/**
 * Pluggable storage backend for the activated license token.
 *
 * The kit doesn't know (or care) WHERE the token lives — desktop apps
 * use the OS keychain, the dev preview uses localStorage, tests use
 * memory. Consumers pick a `LicenseStorage` implementation and pass it
 * to `getLicenseStatus` / `activateLicense`.
 *
 * Storage values are opaque strings (the wire-format license token).
 * Storage failures bubble whatever the underlying backend throws
 * (`QuotaExceededError`, `SecurityError`, native keychain errors).
 * `getLicenseStatus` catches these at the boundary and falls back to
 * demo mode so the app still boots; `activateLicense` lets them
 * propagate so the activation modal can surface the real reason
 * (e.g. "your keychain is locked").
 */

export interface LicenseStorage {
  /** Read the stored token, or null if nothing is stored. */
  read(): Promise<string | null>;
  /** Persist the token. Overwrites any prior value. */
  write(token: string): Promise<void>;
  /** Wipe the stored token. Idempotent — clearing nothing is fine. */
  clear(): Promise<void>;
}

/**
 * In-memory adapter — fine for tests + transient runtimes, hopeless
 * for anything that needs to survive a process restart.
 *
 * Construct fresh per scope (test, request) so values don't leak
 * between contexts.
 */
export class MemoryLicenseStorage implements LicenseStorage {
  private value: string | null = null;

  async read(): Promise<string | null> {
    return this.value;
  }

  async write(token: string): Promise<void> {
    this.value = token;
  }

  async clear(): Promise<void> {
    this.value = null;
  }
}

/**
 * `Storage`-API adapter (localStorage / sessionStorage) — works in any
 * browser-like runtime, including the Tauri webview when keychain
 * isn't wired yet.
 *
 * NOT a substitute for the OS keychain in production: localStorage is
 * readable by any script in the same origin, and isn't encrypted at
 * rest. Use it for dev / web-preview, swap for keychain on desktop.
 */
/**
 * Structural type for the subset of the `Storage` Web API we use.
 * Lets the kit avoid forcing consumers to add `"DOM"` to their
 * tsconfig `lib` array — the kit otherwise stays Node + browser
 * portable.
 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class WebStorageLicenseStorage implements LicenseStorage {
  constructor(
    private readonly storage: StorageLike,
    private readonly key: string = "studio.protolabs.mythx.license.v1"
  ) {}

  async read(): Promise<string | null> {
    return this.storage.getItem(this.key);
  }

  async write(token: string): Promise<void> {
    this.storage.setItem(this.key, token);
  }

  async clear(): Promise<void> {
    this.storage.removeItem(this.key);
  }
}

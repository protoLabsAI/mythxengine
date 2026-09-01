/**
 * Test environment repairs applied after Vitest installs the per-file
 * environment (jsdom or node).
 *
 * ## Web Storage
 *
 * On Node >= 22 the runtime exposes `localStorage` / `sessionStorage` as
 * globals, but leaves them `undefined` unless the process was started with
 * `--localstorage-file`. Vitest's jsdom environment copies the jsdom
 * window's keys onto the Node global with one rule (vitest 4.0.18,
 * `populateGlobal` → `getWindowKeys`):
 *
 *     if (k in global) return keysArray.includes(k)
 *
 * — a key that already exists on the Node global is only taken from the
 * jsdom window when it appears in Vitest's own allowlist. Neither storage
 * key is in that list, so Node's `undefined` shadows jsdom's perfectly
 * good implementation and every component using `useLocalStorage` throws
 * `Cannot read properties of undefined (reading 'getItem')` on mount.
 *
 * This is version-dependent in a way that hides itself: CI runs Node 22,
 * where the global is absent and jsdom's copy survives, so the suite is
 * green there while failing for anyone developing on a newer Node.
 *
 * The shim below is deliberately a real, spec-shaped in-memory `Storage`
 * rather than a partial stub, so tests exercise the same semantics the
 * browser gives them (string coercion, `null` for missing keys, `length`
 * and `key()` reflecting insertion order).
 *
 * **Remove this when** Vitest adds the storage keys to its window-key
 * allowlist, or stops deferring to pre-existing Node globals. Check with:
 * delete the file, run `pnpm --filter @mythxengine/web test` on Node >= 22.
 */

class MemoryStorage implements Storage {
  #entries = new Map<string, string>();

  get length(): number {
    return this.#entries.size;
  }

  key(index: number): string | null {
    return [...this.#entries.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.#entries.has(String(key)) ? (this.#entries.get(String(key)) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.#entries.set(String(key), String(value));
  }

  removeItem(key: string): void {
    this.#entries.delete(String(key));
  }

  clear(): void {
    this.#entries.clear();
  }
}

for (const name of ["localStorage", "sessionStorage"] as const) {
  if (globalThis[name]) continue;
  Object.defineProperty(globalThis, name, {
    value: new MemoryStorage(),
    configurable: true,
    writable: true,
  });
}

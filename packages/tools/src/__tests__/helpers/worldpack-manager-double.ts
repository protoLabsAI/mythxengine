/**
 * A map-backed IWorldPackManager for tool tests.
 *
 * Most tests used to hand-roll this object inline, once per file. That is
 * how adding `create` and `replaceIfUnchanged` to the interface (#794)
 * broke six test files at once, each of them green on its own branch and
 * red only when that branch met main (#839).
 *
 * Like `createSessionManagerDouble`, this enforces the contracts the real
 * managers implement rather than stubbing them: `create` never replaces an
 * existing pack (a taken id takes the next suffix), and
 * `replaceIfUnchanged` replaces only while the store still holds exactly
 * what the caller last saw. A pack that gets those wrong fails here rather
 * than in play. A pack's fingerprint is its JSON, as in the storage
 * contract tests.
 *
 * The backing map is the caller's, typed to whatever pack shape that test
 * reads back, so tests can seed and inspect it directly. Each method is a
 * `vi.fn()`, so call assertions still work.
 */

import { vi } from "vitest";
import type { IWorldPackManager } from "@mythxengine/types";

export function createWorldPackManagerDouble<TPack = unknown>(
  packs: Map<string, TPack> = new Map()
): IWorldPackManager {
  const fingerprint = (pack: unknown) => JSON.stringify(pack);

  return {
    get: vi.fn(async (id: string) => (packs.get(id) ?? null) as never),
    save: vi.fn(async (id: string, pack: unknown) => {
      packs.set(id, pack as TPack);
    }),
    create: vi.fn(async (baseId: string, build: (id: string) => unknown) => {
      // Never replace another world: a taken id takes the next suffix
      let packId = baseId;
      for (let n = 2; packs.has(packId); n++) packId = `${baseId}-${n}`;
      const pack = build(packId);
      packs.set(packId, pack as TPack);
      return { packId, fingerprint: fingerprint(pack) };
    }),
    replaceIfUnchanged: vi.fn(async (id: string, expected: string, pack: unknown) => {
      const stored = packs.get(id);
      if (stored === undefined) return { status: "missing" as const };
      if (fingerprint(stored) !== expected) return { status: "changed" as const };
      packs.set(id, pack as TPack);
      return { status: "replaced" as const, fingerprint: fingerprint(pack) };
    }),
    delete: vi.fn(async (id: string) => {
      packs.delete(id);
    }),
    list: vi.fn(async () => [...packs.keys()]),
  };
}

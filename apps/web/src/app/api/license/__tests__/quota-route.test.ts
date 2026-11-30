/**
 * GET /api/license/quota — the per-gate free-tier snapshot, against the
 * real handler and a per-test SQLite database.
 *
 *   - every ServerGateId is reported with { used, free, remaining }
 *   - `used` counts alive packs stamped with the gate id
 *   - used > free clamps `remaining` to 0 instead of going negative
 *
 * Same pattern as the world-pack route tests: stub the env the data paths
 * read at module init, reset modules, dynamic-import the handler.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;
let dbPath: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-quota-route-"));
  dbPath = join(tmpDir, "test.db");
  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

interface GateQuota {
  used: number;
  free: number;
  remaining: number;
}

/** Insert a pack row and stamp it as consumed against `gate`. */
async function seedQuotaPack(id: string, gate: string): Promise<void> {
  const { getDb } = await import("@mythxengine/storage");
  const { setPackQuotaGate } = await import("@mythxengine/license-store");
  const db = getDb(dbPath);
  db.prepare(
    `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, id, "", "medium", "published", "{}", "now", "now");
  setPackQuotaGate(db, id, gate);
}

async function getQuota(): Promise<{ status: number; body: Record<string, GateQuota> }> {
  const { GET } = await import("@/app/api/license/quota/route");
  const res = await GET();
  return { status: res.status, body: (await res.json()) as Record<string, GateQuota> };
}

describe("GET /api/license/quota", () => {
  it("reports every gate with its free allowance and nothing used on a fresh install", async () => {
    const { FREE_QUOTAS } = await import("@/lib/license/server");
    const { status, body } = await getQuota();

    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(Object.keys(FREE_QUOTAS).sort());
    for (const [gate, free] of Object.entries(FREE_QUOTAS)) {
      expect(body[gate]).toEqual({ used: 0, free, remaining: free });
    }
    expect(body.generate_new_world).toEqual({ used: 0, free: 1, remaining: 1 });
  });

  it("subtracts consumed slots from the free allowance", async () => {
    await seedQuotaPack("pack-a", "generate_new_world");
    const { body } = await getQuota();

    expect(body.generate_new_world).toEqual({ used: 1, free: 1, remaining: 0 });
    // Other gates are untouched by a stamp on generate_new_world.
    expect(body.image_generation).toEqual({ used: 0, free: 0, remaining: 0 });
  });

  it("clamps remaining to 0 when used exceeds free", async () => {
    await seedQuotaPack("pack-a", "generate_new_world");
    await seedQuotaPack("pack-b", "generate_new_world");
    await seedQuotaPack("pack-c", "generate_new_world");
    await seedQuotaPack("pack-d", "import_world_pack");
    const { status, body } = await getQuota();

    expect(status).toBe(200);
    expect(body.generate_new_world).toEqual({ used: 3, free: 1, remaining: 0 });
    expect(body.import_world_pack).toEqual({ used: 1, free: 0, remaining: 0 });
  });
});

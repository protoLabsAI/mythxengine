/**
 * Integration test for the world-manifest route.
 *
 * The manifest is the lightweight id index the world-browser fetches
 * once on world open to resolve cross-entity refs into clickable links.
 * Verifies:
 *   - 404 when the world doesn't exist
 *   - Returns a flat type→ids map covering all 10 entity types
 *   - Empty buckets show as `[]` (not omitted) so the UI doesn't have
 *     to defend against missing keys
 *   - Tolerates malformed buckets (treats non-object as empty)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Database } from "@mythxengine/storage";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;
let dbPath: string;
let db: Database;
const WORLD_ID = "manifest-test";

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-manifest-test-"));
  dbPath = join(tmpDir, "test.db");
  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.resetModules();

  const { getDb } = await import("@mythxengine/storage");
  db = getDb(dbPath);
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

function makeRequest(url: string): Request {
  return new Request(url);
}
function makeParams<T extends Record<string, string>>(values: T): { params: Promise<T> } {
  return { params: Promise.resolve(values) };
}

function seedWorld(compiled: Record<string, unknown>) {
  db.prepare(
    `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(WORLD_ID, "Manifest Test", "x", "medium", "draft", JSON.stringify(compiled), "now", "now");
}

describe("GET /api/worlds/[worldId]/manifest", () => {
  it("404 when the world does not exist", async () => {
    const { GET } = await import("../route");
    const res = await GET(
      makeRequest("http://t/api/worlds/nope/manifest"),
      makeParams({ worldId: "nope" })
    );
    expect(res.status).toBe(404);
  });

  it("returns a flat type→ids map for all 10 buckets", async () => {
    seedWorld({
      archetypes: { warrior: {}, mage: {} },
      locations: { harbor: {} },
      npcs: { ravens: {} },
      monsters: {},
      items: { sword: {}, shield: {} },
      encounters: {},
      conditions: {},
      factions: { "old-blood": {} },
      situations: { "harbor-fire": {} },
      arcs: {},
    });

    const { GET } = await import("../route");
    const res = await GET(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/manifest`),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.manifest.archetypes.sort()).toEqual(["mage", "warrior"]);
    expect(body.manifest.locations).toEqual(["harbor"]);
    expect(body.manifest.npcs).toEqual(["ravens"]);
    expect(body.manifest.factions).toEqual(["old-blood"]);
    expect(body.manifest.situations).toEqual(["harbor-fire"]);
    // Empty buckets show as `[]`, not undefined.
    expect(body.manifest.monsters).toEqual([]);
    expect(body.manifest.encounters).toEqual([]);
    expect(body.manifest.conditions).toEqual([]);
    expect(body.manifest.arcs).toEqual([]);
  });

  it("treats missing or malformed buckets as empty arrays", async () => {
    // Pack only seeds two buckets; the rest are missing entirely. The
    // route still returns an entry for every type so the client can
    // safely index into `manifest[type]` for any of the 10 types.
    seedWorld({
      archetypes: { warrior: {} },
      locations: "not an object", // malformed
    });

    const { GET } = await import("../route");
    const res = await GET(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/manifest`),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.manifest.archetypes).toEqual(["warrior"]);
    expect(body.manifest.locations).toEqual([]); // malformed → empty, no crash
    expect(body.manifest.npcs).toEqual([]); // missing → empty
  });
});

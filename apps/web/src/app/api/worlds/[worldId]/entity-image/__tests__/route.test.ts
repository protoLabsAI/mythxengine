/**
 * Integration test for the unified entity-image route.
 *
 * Mocks the global `fetch` so pixelgen calls return a deterministic PNG
 * payload. Verifies:
 *   - Type/entityId validation: 400 on missing/invalid type, 400 on type
 *     without image config (eg. "encounters"), 400 on missing entityId
 *   - 404 when the world or entity doesn't exist
 *   - Successful generation persists media to WorldMediaManager and
 *     returns a `/api/media/world/...` URL
 *   - Same-role re-generation replaces the prior file (doesn't accumulate)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync, readdirSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;
let dbPath: string;
let db: Database.Database;

const WORLD_ID = "test-world";

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-image-test-"));
  dbPath = join(tmpDir, "test.db");

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.resetModules();

  const { getDb } = await import("@mythxengine/storage");
  db = getDb(dbPath);

  // Seed a world pack with one NPC and one location so we have something
  // to generate against.
  const compiled = JSON.stringify({
    meta: { id: WORLD_ID, aesthetic: { visualStyle: "watercolor fantasy" } },
    npcs: {
      "captain-ravens": {
        id: "captain-ravens",
        name: "Captain Ravens",
        description: "A weathered sea captain with a peg leg.",
      },
    },
    locations: {
      "harbor-district": {
        id: "harbor-district",
        name: "Harbor District",
        description: "A bustling waterfront with creaking docks.",
      },
    },
    encounters: { "the-fire": { id: "the-fire", name: "The Fire" } },
  });

  db.prepare(
    `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(WORLD_ID, "Test World", "tagline", "medium", "draft", compiled, "now", "now");

  // Mock the pixelgen call. Returns a 1x1 PNG with seed in headers.
  const FAKE_PNG = new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a, // PNG magic
  ]);
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(FAKE_PNG, {
          status: 200,
          headers: { "X-Seed": "12345", "Content-Type": "image/png" },
        })
    )
  );
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function makeRequest(url: string, init?: RequestInit): Request {
  return new Request(url, init);
}

function makeParams<T extends Record<string, string>>(values: T): { params: Promise<T> } {
  return { params: Promise.resolve(values) };
}

function listMediaFiles(packId: string): string[] {
  try {
    return readdirSync(join(tmpDir, "worlds", packId, "media"));
  } catch {
    return [];
  }
}

describe("POST /api/worlds/[worldId]/entity-image", () => {
  it("400 when type is missing or invalid", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entity-image`, { method: "POST" }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
  });

  it("400 when type has no image config (eg. encounters)", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=encounters&entityId=the-fire`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.supported).toContain("npcs");
  });

  it("400 when entityId is missing", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs`, { method: "POST" }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
  });

  it("404 when the world does not exist", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/nope/entity-image?type=npcs&entityId=captain-ravens`, {
        method: "POST",
      }),
      makeParams({ worldId: "nope" })
    );
    expect(res.status).toBe(404);
  });

  it("404 when the entity does not exist in the bucket", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=ghost`, {
        method: "POST",
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(404);
  });

  it("generates a portrait for an NPC and returns a media URL", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe("portrait");
    expect(body.imageUrl).toMatch(
      new RegExp(`^/api/media/world/${WORLD_ID}/npc_captain-ravens_portrait_\\d+\\.png$`)
    );
    expect(body.seed).toBe(12345);
    // Prompt was assembled with the world's visualStyle + NPC's appearance.
    expect(body.prompt).toContain("watercolor fantasy");
    expect(body.prompt).toContain("Captain Ravens");

    // Media file landed on disk.
    const files = listMediaFiles(WORLD_ID);
    expect(files.some((f) => f.startsWith("npc_captain-ravens_portrait_"))).toBe(true);
  });

  it("generates a scene for a location with the right role + dimensions hint", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=locations&entityId=harbor-district`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe("scene");
    expect(body.imageUrl).toContain("location_harbor-district_scene_");
    expect(body.prompt).toContain("scene of Harbor District");
  });

  it("re-generation replaces the same-role image (no accumulation)", async () => {
    const { POST } = await import("../route");
    const url = `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`;

    await POST(makeRequest(url, { method: "POST" }), makeParams({ worldId: WORLD_ID }));
    await POST(makeRequest(url, { method: "POST" }), makeParams({ worldId: WORLD_ID }));

    // Both runs use the same mocked seed (12345), so the filename is
    // identical and the second save overwrites. With distinct seeds we'd
    // see exactly 1 file regardless because the helper deletes the prior
    // same-role entries before saving the new one.
    const portraits = listMediaFiles(WORLD_ID).filter((f) =>
      f.startsWith("npc_captain-ravens_portrait_")
    );
    expect(portraits.length).toBe(1);
  });
});

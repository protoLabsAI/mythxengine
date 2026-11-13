/**
 * Integration test for the entity-image pending promote/discard route.
 *
 * Seeds a canonical NPC portrait via the WorldMediaManager directly,
 * then stages a pending preview and exercises:
 *   - POST   → promotes pending into canonical, sweeps prior canonical
 *   - DELETE → discards pending, leaves canonical intact
 *   - 404 when no pending exists for the role tuple
 *   - 400 when type is missing/unsupported or entityId is missing
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Database } from "@mythxengine/storage";
import { mkdtempSync, rmSync, readdirSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { setupLicenseTestFixture } from "@/lib/license/test-helpers";

let tmpDir: string;
let dbPath: string;
let db: Database;

const WORLD_ID = "test-world";

const license = setupLicenseTestFixture();

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-pending-test-"));
  dbPath = join(tmpDir, "test.db");

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  await license.setup();
  vi.resetModules();

  const { getDb } = await import("@mythxengine/storage");
  db = getDb(dbPath);

  const compiled = JSON.stringify({
    meta: { id: WORLD_ID, aesthetic: { visualStyle: "watercolor fantasy" } },
    npcs: {
      "captain-ravens": {
        id: "captain-ravens",
        name: "Captain Ravens",
        description: "A weathered sea captain.",
      },
    },
    encounters: { "the-fire": { id: "the-fire", name: "The Fire" } },
  });

  db.prepare(
    `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(WORLD_ID, "Test World", "tagline", "medium", "draft", compiled, "now", "now");
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  await license.teardown();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function makeRequest(url: string, init?: RequestInit): Request {
  return license.makeRequest(url, init);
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

async function seedCanonicalAndPending(): Promise<{
  canonicalFilename: string;
  pendingFilename: string;
}> {
  const { getWorldMediaManager } = await import("@/lib/sqlite-tool-context");
  const wm = getWorldMediaManager();
  const canonicalFilename = "npc_captain-ravens_portrait_11111.png";
  const pendingFilename = "npc_captain-ravens_portrait_99999.png";
  await wm.replaceByRole(
    WORLD_ID,
    {
      id: "canonical-id",
      filename: canonicalFilename,
      mimeType: "image/png",
      entityType: "npc",
      entityId: "captain-ravens",
      role: "portrait",
      sizeBytes: 8,
      createdAt: new Date().toISOString(),
    },
    Buffer.from("canonical")
  );
  await wm.saveAsPending(
    WORLD_ID,
    {
      id: "pending-id",
      filename: pendingFilename,
      mimeType: "image/png",
      entityType: "npc",
      entityId: "captain-ravens",
      role: "portrait",
      sizeBytes: 8,
      createdAt: new Date().toISOString(),
    },
    Buffer.from("preview")
  );
  return { canonicalFilename, pendingFilename };
}

describe("POST /api/worlds/[worldId]/entity-image/pending", () => {
  it("400 with the required-param message when type is missing", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entity-image/pending?entityId=captain-ravens`, {
        method: "POST",
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("`type` query param is required");
  });

  it("400 when type has no image config", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/pending?type=encounters&entityId=the-fire`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.supported).toContain("npcs");
  });

  it("400 with the required-param message when entityId is missing", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entity-image/pending?type=npcs`, {
        method: "POST",
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("`entityId` query param is required");
  });

  it("404 when no pending exists for the tuple", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/pending?type=npcs&entityId=captain-ravens`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.promoted).toBe(false);
  });

  it("promotes pending into canonical and retains the prior canonical file", async () => {
    const seeded = await seedCanonicalAndPending();
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/pending?type=npcs&entityId=captain-ravens`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.promoted).toBe(true);
    expect(body.mediaId).toBe("pending-id");
    expect(body.imageUrl).toBe(`/api/media/world/${WORLD_ID}/${seeded.pendingFilename}`);
    expect(body.role).toBe("portrait");

    // Disk: both immutable URLs remain readable.
    const pngs = listMediaFiles(WORLD_ID).filter((f) => f.endsWith(".png"));
    expect(pngs.sort()).toEqual([seeded.canonicalFilename, seeded.pendingFilename].sort());

    // Manifest: default listing now shows the promoted entry as canonical
    // (no pending flag).
    const { getWorldMediaManager } = await import("@/lib/sqlite-tool-context");
    const visible = await getWorldMediaManager().listByEntity(WORLD_ID, "npc", "captain-ravens");
    expect(visible).toHaveLength(1);
    expect(visible[0].filename).toBe(seeded.pendingFilename);
    expect(visible[0].pending).toBeFalsy();
  });
});

describe("DELETE /api/worlds/[worldId]/entity-image/pending", () => {
  it("404 when no pending exists", async () => {
    const { DELETE } = await import("../route");
    const res = await DELETE(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/pending?type=npcs&entityId=captain-ravens`,
        { method: "DELETE" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.discarded).toBe(false);
  });

  it("discards pending and leaves canonical intact", async () => {
    const seeded = await seedCanonicalAndPending();
    const { DELETE } = await import("../route");
    const res = await DELETE(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/pending?type=npcs&entityId=captain-ravens`,
        { method: "DELETE" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.discarded).toBe(true);

    // Discard removes selection; immutable files remain retained.
    const pngs = listMediaFiles(WORLD_ID).filter((f) => f.endsWith(".png"));
    expect(pngs.sort()).toEqual([seeded.canonicalFilename, seeded.pendingFilename].sort());

    const { getWorldMediaManager } = await import("@/lib/sqlite-tool-context");
    const all = await getWorldMediaManager().listByEntity(WORLD_ID, "npc", "captain-ravens", {
      includePending: true,
    });
    expect(all).toHaveLength(1);
    expect(all[0].filename).toBe(seeded.canonicalFilename);
  });
});

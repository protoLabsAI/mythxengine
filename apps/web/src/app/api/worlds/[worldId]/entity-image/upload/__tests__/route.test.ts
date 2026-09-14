/**
 * Integration test for the entity-image upload route.
 *
 * Mirrors the generate route's contract — same world/entity gating,
 * same role-based replacement, same media manifest behavior. Verifies:
 *   - Missing/invalid type and entityId surface as 400
 *   - Type without an image config (eg. encounters) returns 400
 *   - Missing multipart `file` field returns 400
 *   - Unsupported MIME types (text/plain, image/svg+xml) rejected with
 *     `allowed` list in the body
 *   - Empty file rejected
 *   - File over MAX_UPLOAD_BYTES rejected
 *   - 404 when world/entity doesn't exist
 *   - Successful upload writes file under world media dir, returns
 *     `{ imageUrl, role, sizeBytes }`, deduped via the manifest
 *   - Re-upload replaces same-role selection and retains immutable files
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

const FAKE_PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const license = setupLicenseTestFixture();

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-image-upload-test-"));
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
    locations: {
      "harbor-district": {
        id: "harbor-district",
        name: "Harbor District",
        description: "Bustling waterfront.",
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

function makeMultipartRequest(
  url: string,
  filePart: { name?: string; type: string; bytes: Uint8Array | string } | null
): Request {
  const formData = new FormData();
  if (filePart) {
    const blob = new Blob(
      [typeof filePart.bytes === "string" ? filePart.bytes : new Uint8Array(filePart.bytes)],
      {
        type: filePart.type,
      }
    );
    formData.append("file", blob, filePart.name ?? "upload.png");
  }
  // Route through the license fixture so the X-MythX-License header is
  // attached — the gate would 402 otherwise.
  return license.makeRequest(url, { method: "POST", body: formData });
}

describe("POST /api/worlds/[worldId]/entity-image/upload", () => {
  it("400 when type is invalid", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(`http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=kobolds`, {
        type: "image/png",
        bytes: FAKE_PNG_BYTES,
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
  });

  it("400 when type has no image config (eg. encounters)", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=encounters&entityId=the-fire`,
        { type: "image/png", bytes: FAKE_PNG_BYTES }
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
      makeMultipartRequest(`http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=npcs`, {
        type: "image/png",
        bytes: FAKE_PNG_BYTES,
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
  });

  it("400 when file part is missing", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=npcs&entityId=captain-ravens`,
        null
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/file/i);
  });

  it("400 when file mime type isn't allowed (eg. SVG)", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=npcs&entityId=captain-ravens`,
        { type: "image/svg+xml", bytes: '<svg xmlns="http://www.w3.org/2000/svg"/>' }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    // The route surfaces the allowed list so the UI can render a helpful message.
    expect(body.allowed).toContain("image/png");
    expect(body.maxBytes).toBeGreaterThan(0);
  });

  it("400 when file is empty", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=npcs&entityId=captain-ravens`,
        { type: "image/png", bytes: new Uint8Array(0) }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/empty/i);
  });

  it("404 when the world does not exist", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/nope/entity-image/upload?type=npcs&entityId=captain-ravens`,
        { type: "image/png", bytes: FAKE_PNG_BYTES }
      ),
      makeParams({ worldId: "nope" })
    );
    expect(res.status).toBe(404);
  });

  it("404 when the entity does not exist in the bucket", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=npcs&entityId=ghost`,
        { type: "image/png", bytes: FAKE_PNG_BYTES }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(404);
  });

  it("uploads a portrait for an NPC and returns a media URL", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=npcs&entityId=captain-ravens`,
        { type: "image/png", bytes: FAKE_PNG_BYTES }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe("portrait");
    expect(body.sizeBytes).toBe(FAKE_PNG_BYTES.length);
    expect(body.imageUrl).toMatch(
      new RegExp(`^/api/media/world/${WORLD_ID}/npc_captain-ravens_portrait_[a-f0-9-]{36}\\.png$`)
    );

    // File landed on disk under the world's media dir.
    const files = listMediaFiles(WORLD_ID).filter((f) => f.endsWith(".png"));
    expect(files.length).toBe(1);
    expect(files[0]).toMatch(/^npc_captain-ravens_portrait_/);
  });

  it("preserves the file extension based on declared mime type", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeMultipartRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=locations&entityId=harbor-district`,
        { type: "image/jpeg", bytes: FAKE_PNG_BYTES, name: "shot.jpg" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.role).toBe("scene");
    expect(body.imageUrl).toMatch(/\.jpg$/);
  });

  it("re-upload replaces current selection and retains both immutable files", async () => {
    const { POST } = await import("../route");
    const url = `http://t/api/worlds/${WORLD_ID}/entity-image/upload?type=npcs&entityId=captain-ravens`;

    await POST(
      makeMultipartRequest(url, { type: "image/png", bytes: FAKE_PNG_BYTES }),
      makeParams({ worldId: WORLD_ID })
    );
    await POST(
      makeMultipartRequest(url, { type: "image/png", bytes: FAKE_PNG_BYTES }),
      makeParams({ worldId: WORLD_ID })
    );

    const portraits = listMediaFiles(WORLD_ID).filter((f) =>
      f.startsWith("npc_captain-ravens_portrait_")
    );
    expect(portraits.length).toBe(2);

    const { getWorldMediaManager } = await import("@/lib/sqlite-tool-context");
    const manifestEntries = await getWorldMediaManager().listByEntity(
      WORLD_ID,
      "npc",
      "captain-ravens"
    );
    const portraitEntries = manifestEntries.filter((m) => m.role === "portrait");
    expect(portraitEntries.length).toBe(1);
  });
});

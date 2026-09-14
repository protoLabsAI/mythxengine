/**
 * Integration test for the unified entity-image route.
 *
 * Mocks the global `fetch` so image-service calls return a deterministic
 * PNG payload. Verifies:
 *   - Type/entityId validation: 400 on missing/invalid type, 400 on type
 *     without image config (eg. "encounters"), 400 on missing entityId
 *   - 404 when the world or entity doesn't exist
 *   - Successful generation persists media to WorldMediaManager and
 *     returns a `/api/media/world/...` URL
 *   - Same-role generation replaces selection and retains historical asset bytes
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

function fakePng(width = 1, height = 1): Buffer {
  const data = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.write("IHDR", 12, "ascii");
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}

// License-header fixture — every gated request needs `X-MythX-License`
// or it 402s. The fixture's makeRequest auto-attaches the header.
const license = setupLicenseTestFixture();

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-image-test-"));
  dbPath = join(tmpDir, "test.db");

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  // An image service must be configured explicitly — there is no default
  // host any more (#735). This is the operator path; the Settings path is
  // covered in server/__tests__/imagegen-config.test.ts.
  vi.stubEnv("PIXELGEN_URL", "http://pixelgen.test");
  vi.stubEnv("IMAGE_API_URL", "");
  await license.setup();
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
  const FAKE_PNG = fakePng();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(new Uint8Array(FAKE_PNG), {
          status: 200,
          headers: { "X-Seed": "12345", "Content-Type": "image/png" },
        })
    )
  );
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

describe("POST /api/worlds/[worldId]/entity-image", () => {
  it("402 when no license header is present", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      new Request(`http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain`, {
        method: "POST",
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.error).toBe("payment_required");
    expect(body.reason).toBe("missing_license");
  });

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
      new RegExp(`^/api/media/world/${WORLD_ID}/npc_captain-ravens_portrait_[a-f0-9-]{36}\\.png$`)
    );
    expect(body.seed).toBe(12345);
    expect(body).toMatchObject({
      width: 1,
      height: 1,
      requestedSeed: null,
      generation: {
        provider: "pixelgen",
        requestedDimensions: { width: 768, height: 768 },
        outputDimensions: { width: 1, height: 1 },
      },
    });
    // Prompt was assembled with the world's visualStyle + NPC's appearance.
    expect(body.prompt).toContain("watercolor fantasy");
    expect(body.prompt).toContain("Captain Ravens");

    // Media file landed on disk.
    const files = listMediaFiles(WORLD_ID);
    expect(files.some((f) => f.startsWith("npc_captain-ravens_portrait_"))).toBe(true);
    const { getWorldMediaManager } = await import("@/lib/sqlite-tool-context");
    const [saved] = await getWorldMediaManager().listByEntity(WORLD_ID, "npc", "captain-ravens");
    expect(saved).toMatchObject({ width: 1, height: 1, generation: body.generation });
  });

  it("generates a scene for a location with the right role + dimensions hint", async () => {
    // Capture the outbound pixelgen call to assert the width/height
    // that get sent. Otherwise the test name promises "the right
    // dimensions" but only checks the returned role label, which
    // wouldn't catch a regression that swapped 1024x640 → 768x768.
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const FAKE_PNG = fakePng(1024, 640);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const u = typeof url === "string" ? url : url.toString();
        const body = init?.body ? JSON.parse(init.body as string) : {};
        calls.push({ url: u, body });
        return new Response(new Uint8Array(FAKE_PNG), {
          status: 200,
          headers: { "X-Seed": "12345", "Content-Type": "image/png" },
        });
      })
    );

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

    // Outbound dimensions match the location config, not the default
    // portrait shape. Catches dimension regressions that the role
    // label alone would miss.
    const pixelgenCall = calls.find((c) => c.url.includes("/generate"));
    expect(pixelgenCall).toBeDefined();
    expect(pixelgenCall?.body.width).toBe(1024);
    expect(pixelgenCall?.body.height).toBe(640);
  });

  it("re-generation replaces current selection and retains historical filenames", async () => {
    let callCount = 0;
    const FAKE_PNG = fakePng();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        callCount += 1;
        const seed = callCount === 1 ? "11111" : "22222";
        return new Response(new Uint8Array(FAKE_PNG), {
          status: 200,
          headers: { "X-Seed": seed, "Content-Type": "image/png" },
        });
      })
    );

    const { POST } = await import("../route");
    const url = `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`;

    await POST(makeRequest(url, { method: "POST" }), makeParams({ worldId: WORLD_ID }));
    await POST(makeRequest(url, { method: "POST" }), makeParams({ worldId: WORLD_ID }));

    const portraits = listMediaFiles(WORLD_ID).filter((f) =>
      f.startsWith("npc_captain-ravens_portrait_")
    );
    expect(portraits.length).toBe(2);

    // Also assert manifest dedupe — runtime code reads media via the
    // manifest, not the filesystem. A stale manifest entry pointing at
    // a deleted file would make the regen look successful here but
    // break image lookup in the consuming UI.
    const { getWorldMediaManager } = await import("@/lib/sqlite-tool-context");
    const manifestEntries = await getWorldMediaManager().listByEntity(
      WORLD_ID,
      "npc",
      "captain-ravens"
    );
    const portraitEntries = manifestEntries.filter((m) => m.role === "portrait");
    expect(portraitEntries.length).toBe(1);
  });

  it("returns 502 when pixelgen fetch rejects (network/abort)", async () => {
    // Override the global fetch mock to reject. Wrapped in EntityImageGenError
    // by the helper so the route can map directly to a 502.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNREFUSED");
      })
    );

    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(502);
    const body = await res.json();
    // Generic "image service unavailable" — raw upstream errors are
    // logged server-side but not surfaced to the client (info-leak
    // hardening from CodeRabbit review on PR #278).
    expect(body.error).toMatch(/image service.*unavailable/i);
    expect(body.error).not.toMatch(/ECONNREFUSED/);
  });

  it("returns 503 when no image service is configured, without guessing a host", async () => {
    // No Settings URL and no env: generation is off. This used to fall back
    // to a hardcoded host on one developer's network (#735).
    vi.stubEnv("PIXELGEN_URL", "");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );

    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/no image service is configured/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uses an Images API endpoint when that is the only provider configured", async () => {
    // The preferred operator path. Entity images once checked for a pixelgen
    // URL alone and called this setup "not configured".
    vi.stubEnv("PIXELGEN_URL", "");
    vi.stubEnv("IMAGE_API_URL", "http://images.test");
    const fetchSpy = vi.fn(async () =>
      Response.json({ data: [{ b64_json: fakePng().toString("base64") }] })
    );
    vi.stubGlobal("fetch", fetchSpy);

    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String((fetchSpy.mock.calls[0] as unknown[])[0])).toBe(
      "http://images.test/v1/images/generations"
    );
    expect(listMediaFiles(WORLD_ID).filter((f) => f.endsWith(".png"))).toHaveLength(1);
  });

  it("returns 502 with the upstream status when the image service answers non-OK", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Internal Server Error", { status: 500 }))
    );

    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );

    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error).toBe("Image service returned an error (HTTP 500)");
    expect(body.error).not.toMatch(/Internal Server Error/);
  });

  it("sanitizes path-traversal characters in entityId before writing the file", async () => {
    // entityId values come from URL path segments and could in theory
    // contain `..` or `/`. The helper sanitizes them before stitching
    // into the filename so WorldMediaManager.save can't write under an
    // unintended directory.
    //
    // Seed an entity with a hostile id, then assert the persisted file
    // sits under the world's own media dir with a sanitized name.
    db.prepare("UPDATE world_packs SET compiled = ? WHERE id = ?").run(
      JSON.stringify({
        meta: { id: WORLD_ID, aesthetic: { visualStyle: "fantasy" } },
        npcs: {
          "../../etc/passwd": {
            id: "../../etc/passwd",
            name: "Hostile",
            description: "A hostile id.",
          },
        },
      }),
      WORLD_ID
    );

    const { POST } = await import("../route");
    const res = await POST(
      makeRequest(
        `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=${encodeURIComponent("../../etc/passwd")}`,
        { method: "POST" }
      ),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(200);

    // No PNG file outside the world's media dir, and exactly one was
    // written. (`listMediaFiles` includes `manifest.json` alongside,
    // so filter to PNGs.)
    const pngs = listMediaFiles(WORLD_ID).filter((f) => f.endsWith(".png"));
    expect(pngs.length).toBe(1);
    // Filename has no slashes or dots from the original id.
    expect(pngs[0]).not.toMatch(/\/|\.\./);
    // Still tagged with the role + type prefix so downstream lookups work.
    expect(pngs[0]).toMatch(/^npc_.*_portrait_/);
  });

  it("?pending=true stages the new image without replacing the canonical", async () => {
    // First call: canonical generation (default path) lays down a portrait.
    const { POST } = await import("../route");
    const url = `http://t/api/worlds/${WORLD_ID}/entity-image?type=npcs&entityId=captain-ravens`;

    let callCount = 0;
    const FAKE_PNG = fakePng();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        callCount += 1;
        const seed = callCount === 1 ? "11111" : "99999";
        return new Response(new Uint8Array(FAKE_PNG), {
          status: 200,
          headers: { "X-Seed": seed, "Content-Type": "image/png" },
        });
      })
    );

    const canonicalRes = await POST(
      makeRequest(url, { method: "POST" }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(canonicalRes.status).toBe(200);
    const canonicalBody = await canonicalRes.json();
    expect(canonicalBody.pending).toBe(false);

    // Second call with ?pending=true must NOT replace the canonical.
    const pendingRes = await POST(
      makeRequest(`${url}&pending=true`, { method: "POST" }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(pendingRes.status).toBe(200);
    const pendingBody = await pendingRes.json();
    expect(pendingBody.pending).toBe(true);
    expect(pendingBody.mediaId).toBeTruthy();
    expect(pendingBody.imageUrl).not.toBe(canonicalBody.imageUrl);

    // Both files exist on disk: canonical (11111) + pending (99999).
    const pngs = listMediaFiles(WORLD_ID).filter((f) => f.endsWith(".png"));
    expect(pngs.sort()).toEqual(
      [canonicalBody.imageUrl.split("/").at(-1), pendingBody.imageUrl.split("/").at(-1)].sort()
    );

    // Default listByEntity (no includePending) only sees canonical.
    const { getWorldMediaManager } = await import("@/lib/sqlite-tool-context");
    const visible = await getWorldMediaManager().listByEntity(WORLD_ID, "npc", "captain-ravens");
    expect(visible).toHaveLength(1);
    expect(visible[0].filename).toBe(canonicalBody.imageUrl.split("/").at(-1));

    // includePending sees both.
    const all = await getWorldMediaManager().listByEntity(WORLD_ID, "npc", "captain-ravens", {
      includePending: true,
    });
    expect(all).toHaveLength(2);
  });
});

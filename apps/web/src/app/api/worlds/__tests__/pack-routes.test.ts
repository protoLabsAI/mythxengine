/**
 * Integration tests for the world-pack-level CRUD routes.
 *
 * Same pattern as the entity routes test: per-test in-memory SQLite,
 * dynamic-imports the route handlers after stubbing the env vars they
 * read at module-init.
 *
 * Coverage:
 *   - POST /api/worlds — create empty pack from a name; slug-id derived
 *     server-side; collision auto-suffix; rejects empty name; rejects
 *     unsluggable name; stores tier "custom" (and GET returns it);
 *     rejects a caller-supplied tier; caps name (80) / tagline (200)
 *   - DELETE /api/worlds/[worldId] — 404 when missing; 409 when sessions
 *     reference the pack; ?cascade=true deletes pack + sessions; deletes
 *     unreferenced packs cleanly
 *   - POST /api/worlds/[worldId]/duplicate — copies compiled JSON under
 *     a new id; rewrites meta.id/name/tagline; default name appends
 *     "(copy)"; collision auto-suffix; original untouched
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Database } from "@mythxengine/storage";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;
let dbPath: string;
let db: Database;
// License-header fixture — generated per-test, signed with a fresh
// keypair, stubbed via NEXT_PUBLIC_LICENSE_PUBLIC_KEY so requireLicense()
// verifies it. Routes wired with requireLicense (POST /api/worlds, the
// duplicate handler) need this header; pass through `makeRequest`.
let licenseHeader: string;

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-pack-route-test-"));
  dbPath = join(tmpDir, "test.db");

  // Generate a fresh keypair + valid license token for this test. The
  // public key gets stubbed into the env so the server-gate can verify
  // the token; the signed token is what we attach to test requests.
  const { generateKeypair, signLicense } = await import("@mythxengine/license-kit/sign");
  const kp = await generateKeypair();
  const token = await signLicense(
    {
      id: "01900000-0000-7000-8000-pack-route-tst",
      cust: "cus_pack_route_test",
      iat: new Date().toISOString(),
      tier: "lifetime",
      updates_until: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      ck: "cs_pack_route_test",
    },
    kp.privateKey
  );
  licenseHeader = token;

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.stubEnv("NEXT_PUBLIC_LICENSE_PUBLIC_KEY", kp.publicKey);
  vi.resetModules();

  // Reset the server-gate's cached public key so it picks up the
  // freshly-stubbed env var rather than a previous test's key.
  const { __resetServerGateCacheForTests } = await import("@/lib/license/server");
  __resetServerGateCacheForTests();

  const { getDb } = await import("@mythxengine/storage");
  db = getDb(dbPath);
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  const { __resetServerGateCacheForTests } = await import("@/lib/license/server");
  __resetServerGateCacheForTests();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

// ─── Helpers ───────────────────────────────────────────────────────────────

/**
 * Build a Request with the test-fixture license header attached.
 * Routes that wrap with requireLicense need this; the gate would 402
 * without a verifiable token.
 */
function makeRequest(url: string, init?: RequestInit): Request {
  const headers = new Headers(init?.headers);
  if (!headers.has("X-MythX-License")) {
    headers.set("X-MythX-License", licenseHeader);
  }
  return new Request(url, { ...init, headers });
}

function makeParams<T extends Record<string, string>>(values: T): { params: Promise<T> } {
  return { params: Promise.resolve(values) };
}

function seedWorld(id: string, name: string, compiled: Record<string, unknown> = {}) {
  const fullCompiled = {
    meta: { id, name, tagline: `${name} tagline`, version: "0.1.0" },
    archetypes: {},
    locations: {},
    npcs: {},
    monsters: {},
    items: {},
    encounters: {},
    conditions: {},
    factions: {},
    situations: {},
    arcs: {},
    ...compiled,
  };
  db.prepare(
    `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, name, `${name} tagline`, "medium", "draft", JSON.stringify(fullCompiled), "now", "now");
}

function seedSession(sessionId: string, worldPackId: string) {
  db.prepare(
    `INSERT INTO sessions (id, name, world_pack_id, state, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(sessionId, `Session ${sessionId}`, worldPackId, "{}", "now", "now");
}

function readPackRow(packId: string) {
  return db.prepare("SELECT * FROM world_packs WHERE id = ?").get(packId) as
    | { id: string; name: string; compiled: string; status: string }
    | undefined;
}

// ─── POST /api/worlds ──────────────────────────────────────────────────────

describe("POST /api/worlds (create empty pack)", () => {
  it("creates a pack with a server-derived slug id", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "Captain's Ledger" }),
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("captain-s-ledger");
    expect(body.name).toBe("Captain's Ledger");

    const row = readPackRow(body.id);
    expect(row).toBeDefined();
    expect(row?.status).toBe("draft");

    // Compiled JSON has empty entity buckets, ready for the world-browser.
    const compiled = JSON.parse(row!.compiled);
    expect(compiled.meta.id).toBe(body.id);
    expect(compiled.archetypes).toEqual({});
    expect(compiled.locations).toEqual({});
  });

  it("auto-suffixes when the slug collides", async () => {
    seedWorld("the-old-watch", "The Old Watch");
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "The Old Watch" }),
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("the-old-watch-2");
  });

  it("rejects an empty name", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "   " }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("rejects a name with no alphanumerics (un-sluggable)", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "★★★" }),
      })
    );
    expect(res.status).toBe(400);
    // Structured so the dialog can show it on the Name field (#1078).
    const body = (await res.json()) as { issues?: { path: string }[] };
    expect(body.issues?.map((i) => i.path)).toEqual(["name"]);
  });

  it('stores tier "custom" and GET /api/worlds returns it as custom (#1086)', async () => {
    const { POST, GET } = await import("../route");
    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "Salt Marsh", tagline: "Fog and reeds" }),
      })
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; tier: string };
    expect(body.tier).toBe("custom");

    const row = db.prepare("SELECT tier FROM world_packs WHERE id = ?").get(body.id) as
      | { tier: string }
      | undefined;
    expect(row?.tier).toBe("custom");

    const listRes = await GET();
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as { worlds: { id: string; tier?: string }[] };
    const created = list.worlds.find((w) => w.id === body.id);
    expect(created?.tier).toBe("custom");
  });

  it("rejects a caller-supplied tier (the server owns it)", async () => {
    const { POST } = await import("../route");
    for (const tier of ["huge", "small", "starter"]) {
      const res = await POST(
        makeRequest("http://t/api/worlds", {
          method: "POST",
          body: JSON.stringify({ name: "World", tier }),
        })
      );
      expect(res.status).toBe(400);
    }
  });

  it("accepts an 80-character name and rejects an 81-character one", async () => {
    const { POST } = await import("../route");
    const ok = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "a".repeat(80) }),
      })
    );
    expect(ok.status).toBe(201);

    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "b".repeat(81) }),
      })
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { issues?: { path: string }[] };
    expect(body.issues?.map((i) => i.path)).toEqual(["name"]);
  });

  it("accepts a 200-character tagline and rejects a 201-character one", async () => {
    const { POST } = await import("../route");
    const ok = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "Long Hook", tagline: "t".repeat(200) }),
      })
    );
    expect(ok.status).toBe(201);

    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "Longer Hook", tagline: "t".repeat(201) }),
      })
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { issues?: { path: string }[] };
    expect(body.issues?.map((i) => i.path)).toEqual(["tagline"]);
  });

  it("returns Zod-style field-level issues on validation failure", async () => {
    // The body is parsed via CreateWorldBodySchema; failures should
    // surface a structured `issues` array so clients can highlight the
    // offending field rather than guessing from a single error string.
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify({ name: "", tagline: "x".repeat(201) }),
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(Array.isArray(body.issues)).toBe(true);
    const paths = body.issues.map((i: { path: string }) => i.path);
    expect(paths).toContain("name");
  });

  it("rejects a non-object body", async () => {
    const { POST } = await import("../route");
    const res = await POST(
      makeRequest("http://t/api/worlds", {
        method: "POST",
        body: JSON.stringify(["not", "an", "object"]),
      })
    );
    expect(res.status).toBe(400);
  });
});

// ─── DELETE /api/worlds/[worldId] ──────────────────────────────────────────

describe("DELETE /api/worlds/[worldId]", () => {
  it("returns 404 when the world does not exist", async () => {
    const { DELETE } = await import("../[worldId]/route");
    const res = await DELETE(
      makeRequest("http://t/api/worlds/nope", { method: "DELETE" }),
      makeParams({ worldId: "nope" })
    );
    expect(res.status).toBe(404);
  });

  it("deletes an unreferenced pack", async () => {
    seedWorld("alpha", "Alpha");
    const { DELETE } = await import("../[worldId]/route");
    const res = await DELETE(
      makeRequest("http://t/api/worlds/alpha", { method: "DELETE" }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(200);
    expect(readPackRow("alpha")).toBeUndefined();
  });

  it("refuses (409) when sessions reference the pack", async () => {
    seedWorld("alpha", "Alpha");
    seedSession("sess-1", "alpha");
    seedSession("sess-2", "alpha");

    const { DELETE } = await import("../[worldId]/route");
    const res = await DELETE(
      makeRequest("http://t/api/worlds/alpha", { method: "DELETE" }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.sessions).toHaveLength(2);
    expect(body.sessions.map((s: { id: string }) => s.id).sort()).toEqual(["sess-1", "sess-2"]);

    // Pack still exists — refusal, not partial.
    expect(readPackRow("alpha")).toBeDefined();
  });

  it("?cascade=true deletes the pack and its sessions", async () => {
    seedWorld("alpha", "Alpha");
    seedSession("sess-1", "alpha");
    seedSession("sess-2", "alpha");

    const { DELETE } = await import("../[worldId]/route");
    const res = await DELETE(
      makeRequest("http://t/api/worlds/alpha?cascade=true", { method: "DELETE" }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.cascaded).toBe(true);
    expect(body.sessionsDeleted).toBe(2);

    expect(readPackRow("alpha")).toBeUndefined();
    const remainingSessions = db
      .prepare("SELECT id FROM sessions WHERE world_pack_id = ?")
      .all("alpha");
    expect(remainingSessions).toEqual([]);
  });

  it("stops the shared session manager serving a cascaded session (#707)", async () => {
    seedWorld("alpha", "Alpha");

    // Seeded through the manager so the state is a real session, then read
    // back so its cache is holding this game when the cascade removes the
    // row behind its back. Before revisions, that snapshot outlived the
    // delete and a later save recreated the game.
    const { getSessionManager } = await import("@/lib/sqlite-tool-context");
    const { createEmptySession } = await import("@mythxengine/types");
    const manager = getSessionManager();
    const seeded = createEmptySession("sess-cached", "Cached session");
    seeded.worldPackId = "alpha";
    await manager.create(seeded);

    const held = await manager.get("sess-cached");
    expect(held).not.toBeNull();

    const { DELETE } = await import("../[worldId]/route");
    const res = await DELETE(
      makeRequest("http://t/api/worlds/alpha?cascade=true", { method: "DELETE" }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(200);

    // The snapshot must stop being served...
    expect(await manager.get("sess-cached")).toBeNull();
    expect(await manager.list()).not.toContain("sess-cached");

    // ...and must not be writable back into existence. This is the half
    // that matters: a cascade that removes a game has to make it stay
    // removed, even for code still holding the session it read.
    await expect(manager.save(held!)).rejects.toMatchObject({ code: "SESSION_DELETED" });
    expect(db.prepare("SELECT id FROM sessions WHERE id = ?").get("sess-cached")).toBeUndefined();
  });

  it("reports an accurate sessionsDeleted count when >1000 sessions cascade", async () => {
    // The previous implementation pulled `listSessionsMeta(..., {limit: 1000})`
    // and reported `.length` — capped at 1000 even when there were more.
    // Switching to a count query + `result.changes` from the DELETE
    // statement made the count accurate. Lock that behavior here.
    seedWorld("alpha", "Alpha");
    const N = 1050;
    const insert = db.prepare(
      `INSERT INTO sessions (id, name, world_pack_id, state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    const seedMany = db.transaction((count: number) => {
      for (let i = 0; i < count; i++) {
        insert.run(`sess-${i}`, `Session ${i}`, "alpha", "{}", "now", "now");
      }
    });
    seedMany(N);

    const { DELETE } = await import("../[worldId]/route");
    const res = await DELETE(
      makeRequest("http://t/api/worlds/alpha?cascade=true", { method: "DELETE" }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.cascaded).toBe(true);
    expect(body.sessionsDeleted).toBe(N);
    expect(readPackRow("alpha")).toBeUndefined();
    const remaining = db
      .prepare("SELECT COUNT(*) as count FROM sessions WHERE world_pack_id = ?")
      .get("alpha") as { count: number };
    expect(remaining.count).toBe(0);
  });
});

// ─── POST /api/worlds/[worldId]/duplicate ──────────────────────────────────

describe("POST /api/worlds/[worldId]/duplicate", () => {
  it("returns 404 when the source world does not exist", async () => {
    const { POST } = await import("../[worldId]/duplicate/route");
    const res = await POST(
      makeRequest("http://t/api/worlds/nope/duplicate", { method: "POST" }),
      makeParams({ worldId: "nope" })
    );
    expect(res.status).toBe(404);
  });

  it("duplicates with a default name '<original> (copy)'", async () => {
    seedWorld("alpha", "Alpha", { archetypes: { warrior: { id: "warrior", name: "Warrior" } } });

    const { POST } = await import("../[worldId]/duplicate/route");
    const res = await POST(
      makeRequest("http://t/api/worlds/alpha/duplicate", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.name).toBe("Alpha (copy)");
    expect(body.id).toBe("alpha-copy");
    expect(body.sourceId).toBe("alpha");

    // Compiled JSON copied + meta rewritten to point at new pack.
    const newRow = readPackRow(body.id);
    const newCompiled = JSON.parse(newRow!.compiled);
    expect(newCompiled.meta.id).toBe("alpha-copy");
    expect(newCompiled.meta.name).toBe("Alpha (copy)");
    expect(newCompiled.archetypes.warrior.name).toBe("Warrior");

    // Original pack unchanged.
    const origCompiled = JSON.parse(readPackRow("alpha")!.compiled);
    expect(origCompiled.meta.id).toBe("alpha");
    expect(origCompiled.meta.name).toBe("Alpha");
  });

  it("uses caller-supplied name when provided", async () => {
    seedWorld("alpha", "Alpha");
    const { POST } = await import("../[worldId]/duplicate/route");
    const res = await POST(
      makeRequest("http://t/api/worlds/alpha/duplicate", {
        method: "POST",
        body: JSON.stringify({ name: "Alpha Prime" }),
      }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("alpha-prime");
    expect(body.name).toBe("Alpha Prime");
  });

  it("refuses (409) when the source pack has malformed meta", async () => {
    // sourceCompiled.meta must be a plain object — not a string, array,
    // or null — otherwise the meta-rewrite would corrupt the duplicate.
    // 409 (not 500) so the caller sees this as "source pack unfit to
    // fork", not a server bug.
    db.prepare(
      `INSERT INTO world_packs (id, name, tagline, tier, status, compiled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "broken",
      "Broken",
      "x",
      "medium",
      "draft",
      JSON.stringify({ meta: "not an object" }),
      "now",
      "now"
    );

    const { POST } = await import("../[worldId]/duplicate/route");
    const res = await POST(
      makeRequest("http://t/api/worlds/broken/duplicate", { method: "POST" }),
      makeParams({ worldId: "broken" })
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toMatch(/malformed meta/i);
  });

  it("auto-suffixes the new id on collision", async () => {
    seedWorld("alpha", "Alpha");
    seedWorld("alpha-copy", "Pre-existing");

    const { POST } = await import("../[worldId]/duplicate/route");
    const res = await POST(
      makeRequest("http://t/api/worlds/alpha/duplicate", { method: "POST" }),
      makeParams({ worldId: "alpha" })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("alpha-copy-2");
  });

  it("accepts an empty body (no JSON parsing needed)", async () => {
    seedWorld("alpha", "Alpha");
    const { POST } = await import("../[worldId]/duplicate/route");
    // Build a request with content-length: 0 — go through makeRequest
    // so the license header is attached (the gate would 402 otherwise).
    const req = makeRequest("http://t/api/worlds/alpha/duplicate", {
      method: "POST",
      headers: { "content-length": "0" },
    });
    const res = await POST(req, makeParams({ worldId: "alpha" }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.name).toBe("Alpha (copy)");
  });
});

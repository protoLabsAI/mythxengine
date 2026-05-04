/**
 * Integration tests for the entity CRUD routes.
 *
 * Drives the route handlers directly (no HTTP loop) against an isolated
 * SQLite database created per test. Each test seeds a fresh world pack,
 * calls the handler with a mock Request, and asserts on the JSON response
 * + the on-disk compiled blob.
 *
 * Coverage targets the regression-prone branches identified in the audit:
 *   - 400 on missing/invalid `type` query param
 *   - PATCH strips `body.id` so the storage key cannot drift
 *   - PATCH rejects merges that would produce an invalid entity
 *     (greenfield — no legacy tolerance; see CLAUDE.md)
 *   - POST id resolution: explicit > slug-from-name > UUID fallback
 *   - POST 409 on explicit id collision (no silent rename)
 *   - POST slug-collision auto-suffixes (`captain-ravens`, `captain-ravens-2`)
 *   - POST validates "complete-looking" bodies but accepts stub creates
 *   - POST id collision check uses own-property semantics (not `in`)
 *     so `body.id = "constructor"` is treated as a valid candidate id
 *   - DELETE removes the entity
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { setupLicenseTestFixture } from "@/lib/license/test-helpers";

// We must set MYTHX_DB_PATH BEFORE the route modules load (they read it at
// module-init via @/lib/data-paths). Each test uses its own tmp dir so the
// `getDb` connection cache (keyed by resolved path) doesn't bleed state.
let tmpDir: string;
let dbPath: string;
let db: Database.Database;

const WORLD_ID = "test-world";

const license = setupLicenseTestFixture();

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-route-test-"));
  dbPath = join(tmpDir, "test.db");

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  await license.setup();
  vi.resetModules();

  // Initialize schema by opening with the storage helpers (matches what
  // the routes do at first call).
  const { getDb } = await import("@mythxengine/storage");
  db = getDb(dbPath);

  // Seed a minimal world pack with a couple of entities so PATCH/DELETE
  // have something to operate on.
  const compiled = JSON.stringify({
    archetypes: {
      warrior: {
        id: "warrior",
        name: "Warrior",
        tagline: "A hardened fighter",
        description: "Strong and tough.",
        starting: {
          abilities: { STR: 2, AGI: 0, WIT: 0, CON: 1 },
          hp: 10,
          maxHp: 10,
        },
        startingItems: ["sword"],
        features: [{ id: "f1", name: "Cleave", description: "Hits adjacent foes." }],
        playstyle: "Frontline melee.",
        background: "Veteran of the wars.",
        flavor: "Battle-scarred.",
      },
    },
    npcs: {
      "captain-ravens": {
        id: "captain-ravens",
        name: "Captain Ravens",
        description: "The harbor captain.",
        personality: "Gruff but fair.",
        motivation: "Keep her crew safe.",
        attitude: "neutral",
        dialogueHints: [],
        narrativeRole: "ally",
      },
      "first-mate": {
        id: "first-mate",
        name: "First Mate",
        description: "The captain's first mate.",
        personality: "Steady.",
        motivation: "Loyalty.",
        attitude: "neutral",
        dialogueHints: [],
        narrativeRole: "ally",
      },
    },
    // Inbound references to captain-ravens — used by the
    // referential-integrity tests to assert DELETE returns 409.
    locations: {
      "harbor-district": {
        id: "harbor-district",
        name: "Harbor District",
        npcs: ["captain-ravens", "first-mate"],
      },
    },
    situations: {
      "harbor-fire": {
        id: "harbor-fire",
        name: "The Harbor Fire",
        actors: [{ entityId: "captain-ravens", agenda: "save the docks" }],
      },
    },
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
});

// ─── Helpers ───────────────────────────────────────────────────────────────

function makeRequest(url: string, init?: RequestInit): Request {
  return license.makeRequest(url, init);
}

function makeParams<T extends Record<string, string>>(values: T): { params: Promise<T> } {
  return { params: Promise.resolve(values) };
}

function readEntity<T = unknown>(type: string, id: string): T | undefined {
  const row = db.prepare("SELECT compiled FROM world_packs WHERE id = ?").get(WORLD_ID) as
    | { compiled: string }
    | undefined;
  if (!row) return undefined;
  const compiled = JSON.parse(row.compiled);
  return compiled[type]?.[id];
}

// ─── PATCH ─────────────────────────────────────────────────────────────────

describe("PATCH /api/worlds/[worldId]/entities/[entityId]", () => {
  it("returns 400 when type query param is missing", async () => {
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Updated" }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when type query param is unknown", async () => {
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=widgets`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Updated" }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.received).toBe("widgets");
  });

  it("returns 400 when body is not a JSON object", async () => {
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        body: JSON.stringify(["array", "not", "object"]),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(400);
  });

  it("strips body.id so the storage key cannot drift", async () => {
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        body: JSON.stringify({ id: "imposter", playstyle: "Tanky." }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe("warrior"); // storage key wins
    expect(body.playstyle).toBe("Tanky.");

    // And on disk
    const stored = readEntity<{ id: string; playstyle: string }>("archetypes", "warrior");
    expect(stored?.id).toBe("warrior");
    expect(stored?.playstyle).toBe("Tanky.");
    expect(readEntity("archetypes", "imposter")).toBeUndefined();
  });

  it("rejects a patch that would produce an invalid entity", async () => {
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        // hp must be a number — string would corrupt the entity.
        body: JSON.stringify({ starting: { hp: "lots" } }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/invalid/i);
    expect(Array.isArray(body.issues)).toBe(true);
    expect(body.issues.some((i: { path: string }) => i.path === "starting.hp")).toBe(true);

    // Stored entity unchanged.
    const stored = readEntity<{ starting: { hp: number } }>("archetypes", "warrior");
    expect(stored?.starting.hp).toBe(10);
  });

  it("returns 404 when the entity does not exist", async () => {
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/nope?type=archetypes`, {
        method: "PATCH",
        body: JSON.stringify({ name: "x" }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "nope" })
    );
    expect(res.status).toBe(404);
  });
});

// ─── DELETE ────────────────────────────────────────────────────────────────

describe("DELETE /api/worlds/[worldId]/entities/[entityId]", () => {
  it("removes the entity from the compiled blob", async () => {
    const { DELETE } = await import("../[entityId]/route");
    const res = await DELETE(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "DELETE",
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(readEntity("archetypes", "warrior")).toBeUndefined();
  });

  it("returns 404 when the entity does not exist", async () => {
    const { DELETE } = await import("../[entityId]/route");
    const res = await DELETE(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/nope?type=archetypes`, {
        method: "DELETE",
      }),
      makeParams({ worldId: WORLD_ID, entityId: "nope" })
    );
    expect(res.status).toBe(404);
  });

  it("refuses to delete an entity that other entities reference (409 + refs)", async () => {
    // captain-ravens is referenced by harbor-district.npcs[0] AND
    // harbor-fire.actors[0].entityId. Without force=true, DELETE must
    // 409 and surface the inbound refs so the caller knows what would
    // be orphaned.
    const { DELETE } = await import("../[entityId]/route");
    const res = await DELETE(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/captain-ravens?type=npcs`, {
        method: "DELETE",
      }),
      makeParams({ worldId: WORLD_ID, entityId: "captain-ravens" })
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.refs).toBeInstanceOf(Array);
    const refKeys = body.refs.map(
      (r: { refType: string; refId: string }) => `${r.refType}/${r.refId}`
    );
    expect(refKeys).toContain("locations/harbor-district");
    expect(refKeys).toContain("situations/harbor-fire");

    // Entity must still exist on disk — the 409 is a refusal, not a partial.
    expect(readEntity("npcs", "captain-ravens")).toBeDefined();
  });

  it("force=true deletes despite inbound references (leaves dangling refs)", async () => {
    const { DELETE } = await import("../[entityId]/route");
    const res = await DELETE(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/captain-ravens?type=npcs&force=true`, {
        method: "DELETE",
      }),
      makeParams({ worldId: WORLD_ID, entityId: "captain-ravens" })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.forced).toBe(true);
    expect(readEntity("npcs", "captain-ravens")).toBeUndefined();

    // Dangling refs are still in place — that's the contract of force.
    const harbor = readEntity<{ npcs: string[] }>("locations", "harbor-district");
    expect(harbor?.npcs).toContain("captain-ravens");
  });

  it("deletes an unreferenced entity without force (no 409)", async () => {
    // first-mate is referenced by harbor-district. warrior isn't referenced
    // anywhere — should delete cleanly.
    const { DELETE } = await import("../[entityId]/route");
    const res = await DELETE(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "DELETE",
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(200);
    expect(readEntity("archetypes", "warrior")).toBeUndefined();
  });
});

// ─── POST /create ──────────────────────────────────────────────────────────

describe("POST /api/worlds/[worldId]/entities/create", () => {
  it("returns 400 when body is not a JSON object", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=archetypes`, {
        method: "POST",
        body: "null",
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
  });

  it("uses an explicit body.id when provided", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=npcs`, {
        method: "POST",
        body: JSON.stringify({ id: "the-old-man", name: "" }),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("the-old-man");
    expect(readEntity("npcs", "the-old-man")).toBeDefined();
  });

  it("returns 409 when the explicit id already exists", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=npcs`, {
        method: "POST",
        body: JSON.stringify({ id: "captain-ravens", name: "Imposter" }),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(409);
  });

  it("slugifies body.name when no id is given", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=npcs`, {
        method: "POST",
        body: JSON.stringify({ name: "The Old Man" }),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("the-old-man");
  });

  it("auto-suffixes when a slug from name collides", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=npcs`, {
        method: "POST",
        body: JSON.stringify({ name: "Captain Ravens" }),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("captain-ravens-2");
  });

  it("falls back to a full UUID when no id and no name", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=npcs`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    // RFC 4122 UUID format: 8-4-4-4-12 hex chars
    expect(body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("validates a complete-looking body (rejects type errors)", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=archetypes`, {
        method: "POST",
        body: JSON.stringify({
          name: "Mage",
          tagline: "x",
          description: "x",
          starting: { abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 }, hp: "lots", maxHp: 10 },
          startingItems: [],
          features: [],
          playstyle: "x",
          background: "x",
          flavor: "x",
        }),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.issues.some((i: { path: string }) => i.path === "starting.hp")).toBe(true);
  });

  it("treats prototype-chain keys (`constructor`, `toString`) as valid ids", async () => {
    // `key in obj` matches inherited Object.prototype keys. The route
    // must use Object.prototype.hasOwnProperty.call() instead so a user
    // can name an entity "constructor" or "toString" without colliding.
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=npcs`, {
        method: "POST",
        body: JSON.stringify({ id: "constructor", name: "The Constructor" }),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.id).toBe("constructor");
  });

  it("accepts a stub create (id + empty name) without schema validation", async () => {
    const { POST } = await import("../create/route");
    const res = await POST(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/create?type=archetypes`, {
        method: "POST",
        body: JSON.stringify({ name: "" }),
      }),
      makeParams({ worldId: WORLD_ID })
    );
    expect(res.status).toBe(201);
  });
});

// ─── Optimistic concurrency (audit #19) ─────────────────────────────────────

describe("Optimistic concurrency on entity routes", () => {
  function getPackVersion(): number {
    const row = db
      .prepare("SELECT compiled_version FROM world_packs WHERE id = ?")
      .get(WORLD_ID) as { compiled_version: number };
    return row.compiled_version;
  }

  it("GET response carries the pack's compiled_version as an ETag header", async () => {
    const { GET } = await import("../[entityId]/route");
    const res = await GET(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("ETag")).toMatch(/^"\d+"$/);
  });

  it("PATCH increments compiled_version on success", async () => {
    const before = getPackVersion();
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        body: JSON.stringify({ playstyle: "Tanky." }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(200);
    expect(getPackVersion()).toBe(before + 1);
    expect(res.headers.get("ETag")).toBe(`"${before + 1}"`);
  });

  it("PATCH with matching If-Match succeeds", async () => {
    const version = getPackVersion();
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        headers: { "If-Match": `"${version}"` },
        body: JSON.stringify({ playstyle: "Cleave master." }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(200);
    expect(getPackVersion()).toBe(version + 1);
  });

  it("PATCH with stale If-Match returns 412 with current version + entity unchanged", async () => {
    // Simulate a concurrent write between the client's read and write:
    // client read at version 0, someone else patched to version 1, then
    // client tries to PATCH with If-Match: 0 → 412.
    const startVersion = getPackVersion();
    db.prepare("UPDATE world_packs SET compiled_version = compiled_version + 1 WHERE id = ?").run(
      WORLD_ID
    );

    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        headers: { "If-Match": `"${startVersion}"` },
        body: JSON.stringify({ playstyle: "Stale." }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(412);
    const body = await res.json();
    expect(body.expected).toBe(startVersion);
    expect(body.current).toBe(startVersion + 1);
    expect(res.headers.get("ETag")).toBe(`"${startVersion + 1}"`);

    // Stored entity unchanged.
    const stored = readEntity<{ playstyle: string }>("archetypes", "warrior");
    expect(stored?.playstyle).toBe("Frontline melee.");
  });

  it("PATCH refuses with 409 when world status is 'generating'", async () => {
    db.prepare("UPDATE world_packs SET status = 'generating' WHERE id = ?").run(WORLD_ID);
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        body: JSON.stringify({ playstyle: "x" }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.status).toBe("generating");
  });

  it("DELETE refuses with 409 when status is 'generating'", async () => {
    db.prepare("UPDATE world_packs SET status = 'generating' WHERE id = ?").run(WORLD_ID);
    const { DELETE } = await import("../[entityId]/route");
    const res = await DELETE(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "DELETE",
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(409);
  });

  it("DELETE with stale If-Match returns 412", async () => {
    const startVersion = getPackVersion();
    db.prepare("UPDATE world_packs SET compiled_version = compiled_version + 1 WHERE id = ?").run(
      WORLD_ID
    );

    const { DELETE } = await import("../[entityId]/route");
    const res = await DELETE(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "DELETE",
        headers: { "If-Match": `"${startVersion}"` },
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(412);

    // Entity still exists.
    expect(readEntity("archetypes", "warrior")).toBeDefined();
  });

  it("PATCH without If-Match still succeeds (backwards compatible)", async () => {
    // Clients that don't yet capture ETags should keep working — the
    // version still increments, but no precondition check fires.
    const before = getPackVersion();
    const { PATCH } = await import("../[entityId]/route");
    const res = await PATCH(
      makeRequest(`http://t/api/worlds/${WORLD_ID}/entities/warrior?type=archetypes`, {
        method: "PATCH",
        body: JSON.stringify({ playstyle: "Compatible." }),
      }),
      makeParams({ worldId: WORLD_ID, entityId: "warrior" })
    );
    expect(res.status).toBe(200);
    expect(getPackVersion()).toBe(before + 1);
  });
});

/**
 * POST /api/worlds/import — imports a world pack JSON into SQLite, against
 * the real handler and a per-test SQLite database.
 *
 *   - both accepted input formats (raw JSON body, multipart `file` field)
 *     create the pack
 *   - an existing pack is skipped without ?upsert=true and updated with it
 *   - ?packId= overrides the id, ?status= sets the stored status
 *   - invalid query params and invalid bodies are rejected with 400
 *   - the license gate refuses an unlicensed upload with 402
 *
 * Same pattern as the world-pack route tests: stub the env the data paths
 * and license gate read at module init, reset modules, dynamic-import the
 * handler.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Database } from "@mythxengine/storage";
import { NextRequest } from "next/server";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;
let dbPath: string;
let db: Database;
let licenseHeader: string;

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-import-route-"));
  dbPath = join(tmpDir, "test.db");

  const { generateKeypair, signLicense } = await import("@mythxengine/license-kit/sign");
  const kp = await generateKeypair();
  licenseHeader = await signLicense(
    {
      id: "01900000-0000-7000-8000-import-route-t",
      cust: "cus_import_route_test",
      iat: new Date().toISOString(),
      tier: "lifetime",
      updates_until: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
      ck: "cs_import_route_test",
    },
    kp.privateKey
  );

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.stubEnv("NEXT_PUBLIC_LICENSE_PUBLIC_KEY", kp.publicKey);
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});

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
  vi.restoreAllMocks();
});

// ─── Helpers ───────────────────────────────────────────────────────────────

interface ImportResponse {
  success?: boolean;
  packId?: string;
  action?: "created" | "updated" | "skipped";
  error?: string;
}

interface PackRow {
  id: string;
  name: string;
  tagline: string | null;
  tier: string;
  status: string;
  compiled: string | null;
}

function packJson(id: string, name: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ meta: { id, name, tagline: `${name} tagline` }, ...extra });
}

interface ImportRequestInit {
  headers?: HeadersInit;
  body?: BodyInit;
  licensed?: boolean;
}

function makeRequest(query: string, init: ImportRequestInit = {}): NextRequest {
  const { licensed = true, body } = init;
  const headers = new Headers(init.headers);
  if (licensed) headers.set("X-MythX-License", licenseHeader);
  return new NextRequest(`http://localhost/api/worlds/import${query}`, {
    method: "POST",
    headers,
    body,
  });
}

function jsonRequest(body: string, query = ""): NextRequest {
  return makeRequest(query, { headers: { "Content-Type": "application/json" }, body });
}

function fileRequest(file: File | string | null, query = ""): NextRequest {
  const form = new FormData();
  if (file !== null) form.set("file", file);
  return makeRequest(query, { body: form });
}

async function importPack(req: NextRequest): Promise<{ status: number; body: ImportResponse }> {
  const { POST } = await import("@/app/api/worlds/import/route");
  const res = await POST(req);
  return { status: res.status, body: (await res.json()) as ImportResponse };
}

function readPack(id: string): PackRow | undefined {
  return db.prepare("SELECT * FROM world_packs WHERE id = ?").get(id) as PackRow | undefined;
}

function packCount(): number {
  return (db.prepare("SELECT COUNT(*) AS c FROM world_packs").get() as { c: number }).c;
}

// ─── Accepted formats ──────────────────────────────────────────────────────

describe("POST /api/worlds/import — accepted formats", () => {
  it("imports a raw JSON body", async () => {
    const raw = packJson("ember-coast", "Ember Coast", { tier: "small" });
    const { status, body } = await importPack(jsonRequest(raw));

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, packId: "ember-coast", action: "created" });
    const row = readPack("ember-coast");
    expect(row).toMatchObject({
      name: "Ember Coast",
      tagline: "Ember Coast tagline",
      tier: "medium",
      status: "published",
    });
    expect(row?.compiled).toBe(raw);
  });

  it("uses meta.tier when present", async () => {
    const raw = JSON.stringify({ meta: { id: "tiny", name: "Tiny", tier: "small" } });
    await importPack(jsonRequest(raw));
    expect(readPack("tiny")?.tier).toBe("small");
  });

  it("imports a multipart upload in the `file` field", async () => {
    const raw = packJson("frost-hollow", "Frost Hollow");
    const file = new File([raw], "frost-hollow.json", { type: "application/json" });
    const { status, body } = await importPack(fileRequest(file));

    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, packId: "frost-hollow", action: "created" });
    expect(readPack("frost-hollow")?.compiled).toBe(raw);
  });

  it("overrides the pack id with ?packId= and sets ?status=", async () => {
    const raw = packJson("ember-coast", "Ember Coast");
    const { status, body } = await importPack(jsonRequest(raw, "?packId=ember-copy&status=draft"));

    expect(status).toBe(200);
    expect(body).toMatchObject({ packId: "ember-copy", action: "created" });
    expect(readPack("ember-copy")?.status).toBe("draft");
    expect(readPack("ember-coast")).toBeUndefined();
  });

  it("skips an existing pack without ?upsert=true and leaves it unchanged", async () => {
    const original = packJson("ember-coast", "Ember Coast");
    await importPack(jsonRequest(original));

    const { status, body } = await importPack(
      jsonRequest(packJson("ember-coast", "Ember Coast v2"))
    );
    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, packId: "ember-coast", action: "skipped" });
    expect(readPack("ember-coast")?.compiled).toBe(original);
  });

  it("updates an existing pack with ?upsert=true", async () => {
    await importPack(jsonRequest(packJson("ember-coast", "Ember Coast")));

    const next = packJson("ember-coast", "Ember Coast v2");
    const { status, body } = await importPack(jsonRequest(next, "?upsert=true&status=draft"));
    expect(status).toBe(200);
    expect(body).toMatchObject({ success: true, packId: "ember-coast", action: "updated" });
    const row = readPack("ember-coast");
    expect(row?.compiled).toBe(next);
    expect(row?.status).toBe("draft");
    expect(packCount()).toBe(1);
  });
});

// ─── Rejections ────────────────────────────────────────────────────────────

describe("POST /api/worlds/import — rejections", () => {
  it.each([
    ["upsert not true/false", "?upsert=yes"],
    ["empty packId", "?packId="],
    ["unknown status", "?status=archived"],
  ])("rejects invalid query params (%s) with 400", async (_label, query) => {
    const { status, body } = await importPack(
      jsonRequest(packJson("ember-coast", "Ember Coast"), query)
    );

    expect(status).toBe(400);
    expect(body.error).toBe("Invalid query parameters");
    expect(packCount()).toBe(0);
  });

  it.each([
    ["empty body", "   ", "Empty request body"],
    ["malformed JSON", "{not json", "Invalid JSON"],
    ["non-object JSON", "42", "Not an object"],
    ["missing meta", JSON.stringify({ archetypes: {} }), "Missing meta field"],
    ["missing meta.id", JSON.stringify({ meta: { name: "No Id" } }), "Missing meta.id"],
    ["missing meta.name", JSON.stringify({ meta: { id: "no-name" } }), "Missing meta.name"],
  ])("rejects an invalid JSON body (%s) with 400", async (_label, raw, error) => {
    const { status, body } = await importPack(jsonRequest(raw));

    expect(status).toBe(400);
    expect(body.error).toBe(error);
    expect(packCount()).toBe(0);
  });

  it("rejects a multipart upload with no `file` field with 400", async () => {
    const { status, body } = await importPack(fileRequest(null));
    expect(status).toBe(400);
    expect(body.error).toBe('No file provided. Use form field "file".');
  });

  it("rejects a multipart `file` field that is a plain string with 400", async () => {
    const { status, body } = await importPack(fileRequest(packJson("ember-coast", "Ember Coast")));
    expect(status).toBe(400);
    expect(body.error).toBe('No file provided. Use form field "file".');
    expect(packCount()).toBe(0);
  });

  it("rejects a multipart upload that is not a .json file with 400", async () => {
    const file = new File([packJson("ember-coast", "Ember Coast")], "ember.txt", {
      type: "text/plain",
    });
    const { status, body } = await importPack(fileRequest(file));
    expect(status).toBe(400);
    expect(body.error).toBe("File must be a .json file");
    expect(packCount()).toBe(0);
  });

  it("refuses an unlicensed upload with 402", async () => {
    const { POST } = await import("@/app/api/worlds/import/route");
    const res = await POST(
      makeRequest("", {
        licensed: false,
        headers: { "Content-Type": "application/json" },
        body: packJson("ember-coast", "Ember Coast"),
      })
    );
    expect(res.status).toBe(402);
    expect(packCount()).toBe(0);
  });
});

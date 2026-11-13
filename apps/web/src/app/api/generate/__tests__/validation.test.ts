/**
 * Request-body validation for the world-generation trigger routes.
 *
 * Both routes surface the first Zod issue's message as `{ error }` with
 * a 400 status. This locks that 400 shape in place through the zod-4
 * migration (#876 F6): the handlers read `result.error.issues`, which
 * exists on both zod 3.25 and zod 4 (zod 4 dropped the `.errors` alias).
 *
 * /run validates before touching the DB or the license gate — it only
 * needs ANTHROPIC_API_KEY present to reach the validator. /start runs
 * the license/quota gate first, so it uses the lifetime-license fixture
 * and a per-test SQLite database.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { setupLicenseTestFixture } from "@/lib/license/test-helpers";

let tmpDir: string;

const license = setupLicenseTestFixture();

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-generate-validation-"));
  vi.stubEnv("MYTHX_DB_PATH", join(tmpDir, "test.db"));
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-test-fixture");
  await license.setup();
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  await license.teardown();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/generate/run — body validation", () => {
  async function run(body: unknown): Promise<Response> {
    const { POST } = await import("../run/route");
    return POST(
      new Request("http://t/api/generate/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    );
  }

  it("400 with the first Zod issue message for an invalid body", async () => {
    const res = await run({ packId: "", campaignSeed: "a seed" });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("packId is required");
  });

  it("400 for a body missing the required fields entirely", async () => {
    const res = await run({});
    expect(res.status).toBe(400);
    const json = await res.json();
    // Whatever the first issue is, the response is a non-empty string error.
    expect(typeof json.error).toBe("string");
    expect(json.error.length).toBeGreaterThan(0);
  });
});

describe("POST /api/generate/start — body validation", () => {
  async function start(body: unknown): Promise<Response> {
    const { POST } = await import("../start/route");
    return POST(
      license.makeRequest("http://t/api/generate/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    );
  }

  it("400 with the first Zod issue message for an invalid body", async () => {
    const res = await start({ campaignSeed: "" });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("campaignSeed is required");
  });

  it("400 when the body is not an object", async () => {
    const res = await start("not-an-object");
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(typeof json.error).toBe("string");
    expect(json.error.length).toBeGreaterThan(0);
  });
});

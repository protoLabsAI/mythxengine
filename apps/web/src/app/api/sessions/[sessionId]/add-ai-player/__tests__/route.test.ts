/**
 * POST /api/sessions/:sessionId/add-ai-player builds the companion's
 * abilities from its world's rules (#1245): a cold-salvage Hauler keeps
 * STR/SPD/INT/CMB/SAN/FEAR/BODY instead of zeroed STR/AGI/WIT/CON.
 *
 * Real handlers, a real host cookie and a per-test SQLite database (same
 * pattern as delete-auth.test.ts). Only `getWorldCompiled` is stubbed, to
 * serve the real bundled cold-salvage pack.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join, resolve } from "path";

const SESSION_ID = "00000000-0000-4000-8000-0000000a1c0e";

const coldSalvage = readFileSync(
  resolve(process.cwd(), "../../packages/mcp-server/bundled-packs/packs/cold-salvage.world.json"),
  "utf8"
);

const compiledByWorld = new Map<string, string>();

vi.mock("@mythxengine/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@mythxengine/storage")>();
  return {
    ...actual,
    getWorldCompiled: (_db: unknown, worldId: string) => compiledByWorld.get(worldId) ?? null,
  };
});

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-add-ai-player-"));
  vi.stubEnv("MYTHX_DB_PATH", join(tmpDir, "test.db"));
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.resetModules();
  compiledByWorld.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function addCompanion(worldPackId: string, archetypeId: string) {
  const sessions = await import("@/app/api/sessions/route");
  const route = await import("../route");
  const tokens = await import("@/lib/session-token");
  const { getSessionManager } = await import("@/lib/sqlite-tool-context");

  const created = await sessions.POST(
    new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: SESSION_ID, name: "Salvage Run", worldPackId }),
    })
  );
  expect(created.status).toBeLessThan(300);

  const token = await tokens.issueSessionToken({
    sessionId: SESSION_ID,
    playerId: "host-player",
    isHost: true,
    role: "pc",
  });

  const res = await route.POST(
    new Request(`http://localhost/api/sessions/${SESSION_ID}/add-ai-player`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `${tokens.SESSION_COOKIE_NAME}=${token}`,
      },
      body: JSON.stringify({ archetypeId }),
    }),
    { params: Promise.resolve({ sessionId: SESSION_ID }) }
  );
  expect(res.status).toBe(200);
  const { characterId } = (await res.json()) as { characterId: string };

  const session = await getSessionManager().get(SESSION_ID);
  return session?.characters?.[characterId];
}

describe("POST /api/sessions/:sessionId/add-ai-player — world abilities", () => {
  it("stores a cold-salvage Hauler's own abilities on the companion", async () => {
    compiledByWorld.set("cold-salvage", coldSalvage);

    const character = await addCompanion("cold-salvage", "archetype:hauler");

    expect(character?.name).toBe("Hauler");
    expect(character?.abilities).toEqual({
      STR: 48,
      SPD: 32,
      INT: 25,
      CMB: 32,
      SAN: 25,
      FEAR: 32,
      BODY: 45,
    });
    expect(character?.abilities).not.toHaveProperty("AGI");
  });

  it("gives the default ability set in a world without ability rules", async () => {
    compiledByWorld.set(
      "plain",
      JSON.stringify({
        archetypes: { rogue: { name: "Rogue", starting: { abilities: { AGI: 2, WIT: 1 } } } },
      })
    );

    const character = await addCompanion("plain", "rogue");

    expect(character?.abilities).toEqual({ STR: 0, AGI: 2, WIT: 1, CON: 0 });
  });
});

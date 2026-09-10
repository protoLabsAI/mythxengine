/**
 * The route contracts new-game setup depends on, against the real
 * handlers and a per-test SQLite database:
 *
 *   - POST /api/sessions refuses a taken id (409)
 *   - POST /api/sessions/:id/characters takes a client-chosen id and
 *     refuses one that is taken (409), so a re-send can't duplicate
 *   - a whole `runSoloSetup` attempt lands through the real routes, and a
 *     retry after a lost response adopts what landed instead of adding a
 *     second character
 *
 * Same pattern as the world-pack route tests: stub the env the data paths
 * read at module init, reset modules, dynamic-import the handlers.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  discardSoloSetup,
  isSoloSetupComplete,
  planSoloSetup,
  runSoloSetup,
  SoloSetupError,
  startSoloSetupAttempt,
} from "@/components/solo-wizard/setup";

let tmpDir: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-setup-routes-"));
  vi.stubEnv("MYTHX_DB_PATH", join(tmpDir, "test.db"));
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  const { closeSqliteConnections } = await import("@mythxengine/storage");
  closeSqliteConnections();
  rmSync(tmpDir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function loadRoutes() {
  return {
    sessions: await import("@/app/api/sessions/route"),
    session: await import("@/app/api/sessions/[sessionId]/route"),
    characters: await import("@/app/api/sessions/[sessionId]/characters/route"),
    token: await import("@/app/api/sessions/[sessionId]/token/route"),
  };
}

type Routes = Awaited<ReturnType<typeof loadRoutes>>;

/** A `fetch` that hands setup's URLs straight to the route handlers. */
function routeFetch(routes: Routes): typeof fetch {
  return async (input, init = {}) => {
    const url = new URL(String(input), "http://localhost");
    const request = new Request(url, {
      method: init.method,
      headers: init.headers,
      body: init.body,
    });
    if (url.pathname === "/api/sessions" && request.method === "POST") {
      return routes.sessions.POST(request);
    }
    const match = url.pathname.match(/^\/api\/sessions\/([^/]+)(?:\/(characters|token))?$/);
    if (match) {
      const ctx = { params: Promise.resolve({ sessionId: match[1] }) };
      if (!match[2] && request.method === "DELETE") return routes.session.DELETE(request, ctx);
      if (match[2] === "characters" && request.method === "POST") {
        return routes.characters.POST(request, ctx);
      }
      if (match[2] === "token" && request.method === "POST") return routes.token.POST(request, ctx);
    }
    throw new TypeError(`No route for ${request.method} ${url.pathname}`);
  };
}

/** The stored characters, each with who controls it. */
async function listCharacters(sessionId: string) {
  const { getSessionManager } = await import("@/lib/sqlite-tool-context");
  const session = await getSessionManager().get(sessionId);
  return Object.values(session?.characters ?? {}).map((c) => ({
    characterId: c.id,
    name: c.name,
    controlType: session?.players?.[c.id]?.controlType,
  }));
}

function post(url: string, body: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const plan = planSoloSetup({
  worldPackId: "ashen-reach",
  playerName: "Aria",
  playerArchetypeId: "archetype:void-witch",
  party: {
    enabled: true,
    members: [{ archetypeId: "archetype:warden", archetypeName: "Warden", customName: "Brakka" }],
  },
});

describe("setup routes — exclusive creation", () => {
  it("refuses a second POST /api/sessions for the same id", async () => {
    const routes = await loadRoutes();
    const sessionId = crypto.randomUUID();
    const body = { sessionId, name: "Aria's Adventure", worldPackId: "ashen-reach" };

    expect((await routes.sessions.POST(post("/api/sessions", body))).status).toBe(200);
    const again = await routes.sessions.POST(post("/api/sessions", body));
    expect(again.status).toBe(409);
  });

  it("creates a character under the client's id and refuses that id a second time", async () => {
    const routes = await loadRoutes();
    const sessionId = crypto.randomUUID();
    await routes.sessions.POST(
      post("/api/sessions", { sessionId, name: "Game", worldPackId: "ashen-reach" })
    );
    const ctx = { params: Promise.resolve({ sessionId }) };
    const characterId = crypto.randomUUID();
    const body = { characterId, name: "Aria", archetypeId: "archetype:void-witch", isPlayer: true };

    const first = await routes.characters.POST(
      post(`/api/sessions/${sessionId}/characters`, body),
      ctx
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ characterId, sessionId });

    const again = await routes.characters.POST(
      post(`/api/sessions/${sessionId}/characters`, { ...body, name: "Aria Again" }),
      { params: Promise.resolve({ sessionId }) }
    );
    expect(again.status).toBe(409);
    expect(await listCharacters(sessionId)).toEqual([
      { characterId, name: "Aria", controlType: "human" },
    ]);
  });

  it("rejects a client character id that isn't a UUID", async () => {
    const routes = await loadRoutes();
    const sessionId = crypto.randomUUID();
    await routes.sessions.POST(
      post("/api/sessions", { sessionId, name: "Game", worldPackId: "ashen-reach" })
    );
    const res = await routes.characters.POST(
      post(`/api/sessions/${sessionId}/characters`, {
        characterId: "gm",
        name: "Aria",
        archetypeId: "archetype:void-witch",
      }),
      { params: Promise.resolve({ sessionId }) }
    );
    expect(res.status).toBe(400);
    expect(await listCharacters(sessionId)).toEqual([]);
  });

  it("still picks an id when the caller doesn't send one", async () => {
    const routes = await loadRoutes();
    const sessionId = crypto.randomUUID();
    await routes.sessions.POST(
      post("/api/sessions", { sessionId, name: "Game", worldPackId: "ashen-reach" })
    );
    const res = await routes.characters.POST(
      post(`/api/sessions/${sessionId}/characters`, {
        name: "Joiner",
        archetypeId: "archetype:warden",
        isPlayer: false,
      }),
      { params: Promise.resolve({ sessionId }) }
    );
    expect(res.status).toBe(200);
    const { characterId } = (await res.json()) as { characterId: string };
    expect(characterId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("setup routes — runSoloSetup through the real handlers", () => {
  it("lands a complete game: session, player, companion and host token", async () => {
    const routes = await loadRoutes();
    const attempt = startSoloSetupAttempt(plan);

    await runSoloSetup(attempt, { fetch: routeFetch(routes) });

    expect(isSoloSetupComplete(attempt)).toBe(true);
    expect(await listCharacters(attempt.sessionId)).toEqual([
      { characterId: attempt.characterId, name: "Aria", controlType: "human" },
      { characterId: attempt.companionIds[0], name: "Brakka", controlType: "ai" },
    ]);
  });

  it("adopts a character whose response was lost instead of creating a second one", async () => {
    const routes = await loadRoutes();
    const real = routeFetch(routes);
    let dropped = false;
    const lossy: typeof fetch = async (input, init) => {
      const response = await real(input, init);
      if (!dropped && String(input).endsWith("/characters")) {
        dropped = true;
        throw new TypeError("Failed to fetch"); // committed, answer lost
      }
      return response;
    };
    const attempt = startSoloSetupAttempt(plan);

    await expect(runSoloSetup(attempt, { fetch: lossy })).rejects.toBeInstanceOf(SoloSetupError);
    await runSoloSetup(attempt, { fetch: lossy });

    expect(isSoloSetupComplete(attempt)).toBe(true);
    expect(await listCharacters(attempt.sessionId)).toEqual([
      { characterId: attempt.characterId, name: "Aria", controlType: "human" },
      { characterId: attempt.companionIds[0], name: "Brakka", controlType: "ai" },
    ]);
  });

  it("discards an unfinished game, after which its steps report the session lost", async () => {
    const routes = await loadRoutes();
    const real = routeFetch(routes);
    const attempt = startSoloSetupAttempt(plan);
    const failCompanion: typeof fetch = async (input, init) =>
      String(init?.body).includes('"isPlayer":false')
        ? new Response(JSON.stringify({ error: "Injected" }), { status: 500 })
        : real(input, init);

    await expect(runSoloSetup(attempt, { fetch: failCompanion })).rejects.toBeInstanceOf(
      SoloSetupError
    );
    await discardSoloSetup(attempt, { fetch: real });

    const err = await runSoloSetup(attempt, { fetch: real }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SoloSetupError);
    expect((err as SoloSetupError).failure).toMatchObject({
      step: "companion",
      reason: "session-lost",
    });
  });
});

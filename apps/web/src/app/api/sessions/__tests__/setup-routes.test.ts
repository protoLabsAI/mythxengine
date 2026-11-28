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
    setup: await import("@/app/api/sessions/[sessionId]/setup/route"),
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
    const match = url.pathname.match(/^\/api\/sessions\/([^/]+)(?:\/(characters|token|setup))?$/);
    if (match) {
      const ctx = { params: Promise.resolve({ sessionId: match[1] }) };
      if (match[2] === "setup" && request.method === "DELETE")
        return routes.setup.DELETE(request, ctx);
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
      String(input).endsWith("/characters") && String(init?.body).includes('"isPlayer":false')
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

/** Capture exactly the initial plan the production runner submits. */
async function prepared() {
  const routes = await loadRoutes();
  const attempt = startSoloSetupAttempt(plan);
  const real = routeFetch(routes);
  const calls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
  const transport: typeof fetch = async (input, init) => {
    calls.push({ input, init });
    if (String(input).endsWith("/token")) return new Response("{}", { status: 503 });
    return real(input, init);
  };
  await expect(runSoloSetup(attempt, { fetch: transport })).rejects.toBeInstanceOf(SoloSetupError);
  return { routes, attempt, real, calls };
}

async function visible() {
  const { getSessionManager } = await import("@/lib/sqlite-tool-context");
  return getSessionManager().list();
}

describe("owned setup publication and cancellation", () => {
  it("keeps partial sessions out of Continue and publishes every planned character together", async () => {
    const { attempt, real } = await prepared();
    expect(await visible()).toEqual([]);
    await runSoloSetup(attempt, { fetch: real });
    expect(await visible()).toEqual([attempt.sessionId]);
    expect(await listCharacters(attempt.sessionId)).toHaveLength(2);
    await discardSoloSetup(attempt, { fetch: real });
    expect(await visible()).toEqual([attempt.sessionId]);
  });

  it("records cancellation before create and survives reopening the database", async () => {
    const { attempt, calls } = await prepared();
    const freshId = crypto.randomUUID();
    const create = JSON.parse(String(calls[0].init?.body));
    create.sessionId = freshId;
    const headers = calls[0].init?.headers;
    const routes = await loadRoutes();
    expect(
      (
        await routes.setup.DELETE(
          new Request(`http://localhost/api/sessions/${freshId}/setup`, {
            method: "DELETE",
            headers,
          }),
          { params: Promise.resolve({ sessionId: freshId }) }
        )
      ).status
    ).toBe(200);
    const { closeSqliteConnections } = await import("@mythxengine/storage");
    closeSqliteConnections();
    const response = await routes.sessions.POST(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers,
        body: JSON.stringify(create),
      })
    );
    expect(response.status).toBe(404);
    expect(await visible()).toEqual([]);
    expect(attempt.sessionId).not.toBe(freshId);
  });

  it("rejects a different owner for create, character, token and cancel", async () => {
    const { attempt, real, calls } = await prepared();
    for (const call of calls) {
      const headers = new Headers(call.init?.headers);
      headers.set("x-mythx-setup-owner", crypto.randomUUID());
      expect((await real(call.input, { ...call.init, headers })).status).toBe(409);
    }
    expect(
      (
        await real(`/api/sessions/${attempt.sessionId}/setup`, {
          method: "DELETE",
          headers: { "x-mythx-setup-owner": crypto.randomUUID() },
        })
      ).status
    ).toBe(409);
    await runSoloSetup(attempt, { fetch: real });
    expect(await visible()).toEqual([attempt.sessionId]);
  });

  it("rejects changed plan and character payloads even for the owner", async () => {
    const { calls, real } = await prepared();
    for (const call of calls.slice(0, -1)) {
      const body = { ...JSON.parse(String(call.init?.body)), name: "Changed" };
      expect((await real(call.input, { ...call.init, body: JSON.stringify(body) })).status).toBe(
        409
      );
    }
    expect(await visible()).toEqual([]);
  });

  it("never adopts or deletes an unrelated session after repeated first-step conflicts", async () => {
    const { routes, calls, attempt, real } = await prepared();
    // A normal API caller can independently use the same ID while a draft is pending.
    expect(
      (
        await routes.sessions.POST(
          post("/api/sessions", {
            sessionId: attempt.sessionId,
            name: "Foreign",
            worldPackId: "elsewhere",
          })
        )
      ).status
    ).toBe(200);
    await expect(runSoloSetup(attempt, { fetch: real })).rejects.toBeInstanceOf(SoloSetupError);
    await expect(runSoloSetup(attempt, { fetch: real })).rejects.toBeInstanceOf(SoloSetupError);
    await discardSoloSetup(attempt, { fetch: real });
    expect(await visible()).toEqual([attempt.sessionId]);
    expect(await listCharacters(attempt.sessionId)).toEqual([]);
    const foreignOwner = new Headers(calls[0].init?.headers);
    foreignOwner.set("x-mythx-setup-owner", crypto.randomUUID());
    expect((await real(calls[0].input, { ...calls[0].init, headers: foreignOwner })).status).toBe(
      409
    );
  });

  it("cancellation wins while token signing is pending and no cookie or session escapes", async () => {
    const { attempt, real } = await prepared();
    const tokens = await import("@/lib/session-token");
    let release!: (token: string) => void;
    const sign = vi.spyOn(tokens, "issueSessionToken").mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        })
    );
    const finish = runSoloSetup(attempt, { fetch: real });
    await vi.waitFor(() => expect(sign).toHaveBeenCalledTimes(1));
    await discardSoloSetup(attempt, { fetch: real });
    release("synthetic-token");
    await expect(finish).rejects.toBeInstanceOf(SoloSetupError);
    expect(await visible()).toEqual([]);
  });

  it("lost completion response retries without republishing or deleting the finished game", async () => {
    const { attempt, real } = await prepared();
    const lossy: typeof fetch = async (input, init) => {
      await real(input, init);
      throw new TypeError("Lost");
    };
    await expect(runSoloSetup(attempt, { fetch: lossy })).rejects.toBeInstanceOf(SoloSetupError);
    await discardSoloSetup(attempt, { fetch: real });
    await runSoloSetup(attempt, { fetch: real });
    expect(await visible()).toEqual([attempt.sessionId]);
    expect(await listCharacters(attempt.sessionId)).toHaveLength(2);
  });
});

it("does not replay completed authority into a deleted and recreated session ID", async () => {
  const { routes, attempt, real } = await prepared();
  await runSoloSetup(attempt, { fetch: real });
  const { issueSessionToken, SESSION_COOKIE_NAME } = await import("@/lib/session-token");
  const hostToken = await issueSessionToken({
    sessionId: attempt.sessionId,
    playerId: attempt.characterId,
    isHost: true,
    role: "pc",
  });
  const deleted = await routes.session.DELETE(
    new Request(`http://localhost/api/sessions/${attempt.sessionId}`, {
      method: "DELETE",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${hostToken}` },
    }),
    { params: Promise.resolve({ sessionId: attempt.sessionId }) }
  );
  expect(deleted.status).toBe(200);
  await routes.sessions.POST(
    post("/api/sessions", {
      sessionId: attempt.sessionId,
      name: "Replacement",
      worldPackId: "elsewhere",
    })
  );
  const replay = await real(`/api/sessions/${attempt.sessionId}/token`, {
    method: "POST",
    headers: { "x-mythx-setup-owner": attempt.ownerId },
    body: JSON.stringify({ playerId: attempt.characterId }),
  });
  expect(replay.status).toBe(404);
  expect(replay.headers.get("set-cookie")).toBeNull();
  await discardSoloSetup(attempt, { fetch: real });
  expect(await visible()).toEqual([attempt.sessionId]);
  expect(await listCharacters(attempt.sessionId)).toEqual([]);
});

it("refuses repeated initial collisions and scoped cleanup without touching a foreign game", async () => {
  const { routes, calls, real } = await prepared();
  const id = crypto.randomUUID();
  await routes.sessions.POST(
    post("/api/sessions", { sessionId: id, name: "Foreign", worldPackId: "elsewhere" })
  );
  const first = calls[0];
  const body = { ...JSON.parse(String(first.init?.body)), sessionId: id };
  for (let i = 0; i < 2; i++) {
    expect((await real(first.input, { ...first.init, body: JSON.stringify(body) })).status).toBe(
      409
    );
  }
  expect(
    (await real(`/api/sessions/${id}/setup`, { method: "DELETE", headers: first.init?.headers }))
      .status
  ).toBe(409);
  expect(await visible()).toEqual([id]);
  expect(await listCharacters(id)).toEqual([]);
});

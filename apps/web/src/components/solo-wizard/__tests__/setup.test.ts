/**
 * New-game setup: required operations, response validation, and
 * idempotent retry. Runs `runSoloSetup` against an in-memory fake of the
 * session routes and asserts on the request bodies actually sent and on
 * what the fake ended up storing — never on labels alone.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  SoloSetupError,
  canResumeSoloSetup,
  describeSoloSetupFailure,
  discardSoloSetup,
  isSoloSetupComplete,
  newSetupId,
  planSoloSetup,
  runSoloSetup,
  sameSoloSetupPlan,
  soloSetupFailureFrom,
  startSoloSetupAttempt,
  type SoloSetupAttempt,
  type SoloSetupFailure,
  type SoloSetupFailureReason,
  type SoloSetupPlan,
  type SoloSetupStep,
} from "../setup";
import { FakeSetupServer } from "./helpers/fake-setup-server";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function partyPlan(): SoloSetupPlan {
  return planSoloSetup({
    worldPackId: "ashen-reach",
    playerName: "Aria",
    playerArchetypeId: "archetype:void-witch",
    party: {
      enabled: true,
      members: [
        { archetypeId: "archetype:warden", archetypeName: "Warden", customName: "Brakka" },
        {
          archetypeId: "archetype:scout",
          archetypeName: "Scout",
          customName: "Lysa",
          playstyle: "cautious",
        },
      ],
    },
  });
}

async function expectFailure(promise: Promise<void>): Promise<SoloSetupFailure> {
  const err = await promise.then(
    () => null,
    (e: unknown) => e
  );
  expect(err).toBeInstanceOf(SoloSetupError);
  return (err as SoloSetupError).failure;
}

let server: FakeSetupServer;

beforeEach(() => {
  server = new FakeSetupServer();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("planSoloSetup", () => {
  it("names a companion by its class when its custom name is blank or whitespace", () => {
    const plan = planSoloSetup({
      worldPackId: "w",
      playerName: "Aria",
      playerArchetypeId: "a",
      party: {
        enabled: true,
        members: [
          { archetypeId: "b", archetypeName: "Warden", customName: "   " },
          { archetypeId: "c", archetypeName: "Scout" },
        ],
      },
    });
    expect(plan.companions.map((c) => c.name)).toEqual(["Warden", "Scout"]);
    expect(plan.companions.map((c) => c.playstyle)).toEqual(["tactical", "tactical"]);
    expect(plan.sessionName).toBe("Aria's Adventure");
  });

  it("plans no companions when the party is off", () => {
    const plan = planSoloSetup({
      worldPackId: "w",
      playerName: "Aria",
      playerArchetypeId: "a",
      party: { enabled: false, members: [{ archetypeId: "b", archetypeName: "Warden" }] },
    });
    expect(plan.companions).toEqual([]);
  });
});

describe("runSoloSetup — happy path", () => {
  it("sends every required operation in order with the attempt's ids", async () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    await runSoloSetup(attempt, { fetch: server.fetch });

    const sent = server
      .setupRequests()
      .map((r) => ({ method: r.method, path: r.path, body: r.body }));
    const base = `/api/sessions/${attempt.sessionId}`;
    expect(sent).toEqual([
      {
        method: "POST",
        path: "/api/sessions",
        body: {
          sessionId: attempt.sessionId,
          name: "Aria's Adventure",
          worldPackId: "ashen-reach",
          setupCharacters: expect.any(Array),
        },
      },
      {
        method: "POST",
        path: `${base}/characters`,
        body: {
          characterId: attempt.characterId,
          name: "Aria",
          archetypeId: "archetype:void-witch",
          isPlayer: true,
        },
      },
      {
        method: "POST",
        path: `${base}/characters`,
        body: {
          characterId: attempt.companionIds[0],
          name: "Brakka",
          archetypeId: "archetype:warden",
          isPlayer: false,
          playstyle: "tactical",
        },
      },
      {
        method: "POST",
        path: `${base}/characters`,
        body: {
          characterId: attempt.companionIds[1],
          name: "Lysa",
          archetypeId: "archetype:scout",
          isPlayer: false,
          playstyle: "cautious",
        },
      },
      { method: "POST", path: `${base}/token`, body: { playerId: attempt.characterId } },
    ]);
    expect(sent[0].body?.setupCharacters).toEqual(sent.slice(1, -1).map((call) => call.body));
    expect(isSoloSetupComplete(attempt)).toBe(true);
    expect(server.sessions.get(attempt.sessionId)?.characters.size).toBe(3);
  });

  it("picks distinct v4 ids for the session and every character", () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    const ids = [attempt.sessionId, attempt.characterId, ...attempt.companionIds];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(UUID_V4);
  });

  it("builds v4 ids from getRandomValues where randomUUID is unavailable", () => {
    // Plain http on a LAN address is not a secure context: no randomUUID.
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    try {
      const ids = Array.from({ length: 20 }, () => newSetupId());
      for (const id of ids) expect(id).toMatch(UUID_V4);
      expect(new Set(ids).size).toBe(ids.length);
    } finally {
      Reflect.deleteProperty(crypto, "randomUUID");
    }
    expect(typeof crypto.randomUUID).toBe("function");
  });
});

describe("runSoloSetup — required responses are validated", () => {
  it("stops at a token HTTP failure without treating setup as done", async () => {
    server.failNext("token", { kind: "status", status: 500 });
    const attempt = startSoloSetupAttempt(partyPlan());

    const failure = await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));

    expect(failure).toMatchObject({ step: "token", reason: "server", status: 500 });
    expect(failure.saved).toEqual({
      session: true,
      character: true,
      companions: 2,
      companionsPlanned: 2,
    });
    expect(isSoloSetupComplete(attempt)).toBe(false);
  });

  it.each([
    ["session", { sessionId: "someone-else", worldPackId: "ashen-reach" }],
    ["session", {}],
    ["character", { sessionId: "x" }],
    ["companion", { characterId: "not-the-one-we-sent" }],
    ["token", { ok: false }],
    ["token", { ok: true, playerId: "a-different-player" }],
  ] as const)("refuses a 2xx %s reply that doesn't confirm it: %j", async (op, body) => {
    server.failNext(op, { kind: "malformed", body });
    const attempt = startSoloSetupAttempt(partyPlan());

    const failure = await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));

    expect(failure).toMatchObject({ step: op, reason: "malformed", status: 200 });
    expect(isSoloSetupComplete(attempt)).toBe(false);
  });

  it("refuses a 2xx reply whose body isn't JSON", async () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    const fetchImpl: typeof fetch = async (input, init) =>
      String(input).endsWith("/characters") && JSON.parse(String(init?.body)).isPlayer
        ? new Response("<html>ok</html>", { status: 200 })
        : server.fetch(input, init);

    const failure = await expectFailure(runSoloSetup(attempt, { fetch: fetchImpl }));
    expect(failure).toMatchObject({ step: "character", reason: "malformed" });
  });

  it("stops at a failed companion and never asks for the token", async () => {
    server.failNext("companion", { kind: "status", status: 500 }, { name: "Lysa" });
    const attempt = startSoloSetupAttempt(partyPlan());

    const failure = await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));

    expect(failure).toMatchObject({ step: "companion", reason: "server", companionName: "Lysa" });
    expect(failure.saved.companions).toBe(1);
    expect(server.requestsFor("token")).toHaveLength(0);
  });

  it("classifies a 4xx as rejected and a thrown fetch as network", async () => {
    server.failNext("character", { kind: "status", status: 400 });
    const rejected = await expectFailure(
      runSoloSetup(startSoloSetupAttempt(partyPlan()), { fetch: server.fetch })
    );
    expect(rejected).toMatchObject({ step: "character", reason: "rejected", status: 400 });

    server.failNext("session", { kind: "network" });
    const network = await expectFailure(
      runSoloSetup(startSoloSetupAttempt(partyPlan()), { fetch: server.fetch })
    );
    expect(network).toMatchObject({ step: "session", reason: "network", status: null });
  });

  it("treats a first-send 409 as a conflict, not as its own earlier success", async () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    server.sessions.set(attempt.sessionId, {
      id: attempt.sessionId,
      name: "Somebody else's game",
      worldPackId: "elsewhere",
      characters: new Map(),
    });

    const failure = await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));

    expect(failure).toMatchObject({ step: "session", reason: "rejected", status: 409 });
    expect(server.requestsFor("character")).toHaveLength(0);
    await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));
    await discardSoloSetup(attempt, { fetch: server.fetch });
    expect(server.sessions.get(attempt.sessionId)?.name).toBe("Somebody else's game");
    expect(server.requestsFor("character")).toHaveLength(0);
  });
});

describe("runSoloSetup — retry after partial success", () => {
  it("resumes at the failed step, re-sending only what is missing with the same ids", async () => {
    server.failNext("companion", { kind: "status", status: 503 }, { name: "Lysa" });
    const attempt = startSoloSetupAttempt(partyPlan());
    await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));
    const before = server.setupRequests().length;

    await runSoloSetup(attempt, { fetch: server.fetch });

    const retried = server.setupRequests().slice(before);
    expect(
      retried.map((r) => [r.path.split("/").pop(), r.body?.characterId ?? r.body?.playerId])
    ).toEqual([
      ["characters", attempt.companionIds[1]],
      ["token", attempt.characterId],
    ]);
    expect(retried[0].body).toMatchObject({ name: "Lysa", isPlayer: false, playstyle: "cautious" });
    expect(server.sessions.size).toBe(1);
    expect(server.sessions.get(attempt.sessionId)?.characters.size).toBe(3);
  });

  it.each(["session", "character", "companion"] as const)(
    "adopts its own %s whose response was lost (409 on the re-send) instead of duplicating it",
    async (op) => {
      server.failNext(op, { kind: "lost-response" });
      const attempt = startSoloSetupAttempt(partyPlan());
      const failure = await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));
      expect(failure).toMatchObject({ step: op, reason: "network" });

      await runSoloSetup(attempt, { fetch: server.fetch });

      const sends = server.requestsFor(op);
      // Same body both times — the re-send is a replay, not a new create.
      expect(sends[0].body).toEqual(sends[1].body);
      expect(server.sessions.size).toBe(1);
      expect(server.sessions.get(attempt.sessionId)?.characters.size).toBe(3);
      expect(isSoloSetupComplete(attempt)).toBe(true);
    }
  );

  it("re-sends a malformed-but-stored step and adopts it", async () => {
    server.failNext("character", { kind: "malformed", body: {} });
    const attempt = startSoloSetupAttempt(partyPlan());
    await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));

    await runSoloSetup(attempt, { fetch: server.fetch });

    const players = [...(server.sessions.get(attempt.sessionId)?.characters.values() ?? [])].filter(
      (c) => c.isPlayer
    );
    expect(players).toHaveLength(1);
  });

  it("marks the attempt unresumable when a later step finds the session gone", async () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    const fetchImpl: typeof fetch = async (input, init) => {
      if (String(input).endsWith("/characters")) server.sessions.clear();
      return server.fetch(input, init);
    };

    const failure = await expectFailure(runSoloSetup(attempt, { fetch: fetchImpl }));

    expect(failure).toMatchObject({ step: "character", reason: "session-lost", status: 404 });
    expect(failure.saved.session).toBe(false);
    expect(canResumeSoloSetup(attempt, attempt.plan)).toBe(false);
  });
});

describe("runSoloSetup — cancellation", () => {
  it("rejects with the abort, not a setup failure, and sends nothing after it", async () => {
    server.failNext("character", { kind: "hang" });
    const attempt = startSoloSetupAttempt(partyPlan());
    const controller = new AbortController();

    const run = runSoloSetup(attempt, { fetch: server.fetch, signal: controller.signal });
    await vi.waitFor(() => expect(server.requestsFor("character")).toHaveLength(1));
    controller.abort();

    const err = await run.then(
      () => null,
      (e: unknown) => e
    );
    expect(err).not.toBeInstanceOf(SoloSetupError);
    expect((err as Error).name).toBe("AbortError");
    expect(server.requestsFor("companion")).toHaveLength(0);
    expect(server.requestsFor("token")).toHaveLength(0);
  });
});

describe("canResumeSoloSetup", () => {
  it("resumes only the same plan", () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    expect(canResumeSoloSetup(attempt, partyPlan())).toBe(true);

    const renamed = partyPlan();
    renamed.companions[1] = { ...renamed.companions[1], name: "Lysandra" };
    expect(sameSoloSetupPlan(attempt.plan, renamed)).toBe(false);
    expect(canResumeSoloSetup(attempt, renamed)).toBe(false);

    const smallerParty = partyPlan();
    smallerParty.companions.pop();
    expect(canResumeSoloSetup(attempt, smallerParty)).toBe(false);

    const otherWorld = { ...partyPlan(), worldPackId: "elsewhere" };
    expect(canResumeSoloSetup(attempt, otherWorld)).toBe(false);
  });
});

describe("discardSoloSetup", () => {
  it("deletes the session once one may exist", async () => {
    server.failNext("character", { kind: "status", status: 500 });
    const attempt = startSoloSetupAttempt(partyPlan());
    await expectFailure(runSoloSetup(attempt, { fetch: server.fetch }));

    await discardSoloSetup(attempt, { fetch: server.fetch });

    const del = server.requests.at(-1);
    expect(del).toMatchObject({
      method: "DELETE",
      path: `/api/sessions/${attempt.sessionId}/setup`,
      keepalive: true,
    });
    expect(server.sessions.size).toBe(0);
  });

  it("sends nothing when no session was ever requested", async () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    await discardSoloSetup(attempt, { fetch: server.fetch });
    expect(server.requests).toHaveLength(0);
  });

  it("never throws when the delete itself fails", async () => {
    const attempt: SoloSetupAttempt = startSoloSetupAttempt(partyPlan());
    attempt.sent.add("session");
    const failing: typeof fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    await expect(discardSoloSetup(attempt, { fetch: failing })).resolves.toBeUndefined();
  });
});

describe("soloSetupFailureFrom", () => {
  it("pins a non-setup error to the first outstanding operation", async () => {
    const attempt = startSoloSetupAttempt(partyPlan());
    attempt.confirmed.add("session");
    attempt.confirmed.add("character");

    expect(soloSetupFailureFrom(new Error("boom"), attempt)).toMatchObject({
      step: "companion",
      reason: "unexpected",
      companionName: "Brakka",
      saved: { session: true, character: true, companions: 0 },
    });
    expect(soloSetupFailureFrom("boom", null)).toMatchObject({
      step: "session",
      reason: "unexpected",
    });
  });
});

describe("describeSoloSetupFailure", () => {
  const steps: SoloSetupStep[] = ["session", "character", "companion", "token"];
  const reasons: SoloSetupFailureReason[] = [
    "network",
    "server",
    "rejected",
    "malformed",
    "session-lost",
    "unexpected",
  ];
  const savedStates = [
    { session: false, character: false, companions: 0, companionsPlanned: 2 },
    { session: true, character: true, companions: 1, companionsPlanned: 2 },
  ];

  it("never claims quota or promises that signing in again will fix it", () => {
    for (const step of steps) {
      for (const reason of reasons) {
        for (const saved of savedStates) {
          const copy = describeSoloSetupFailure({
            step,
            reason,
            status: reason === "network" ? null : 500,
            companionName: step === "companion" ? "Brakka" : null,
            saved,
          });
          const text = Object.values(copy).join(" ");
          expect(text).not.toMatch(/quota|rate.?limit|credit|log ?in|sign ?in|re-?auth|account/i);
        }
      }
    }
  });

  it("says what is kept and that a retry creates nothing twice", () => {
    const copy = describeSoloSetupFailure({
      step: "companion",
      reason: "server",
      status: 500,
      companionName: "Lysa",
      saved: { session: true, character: true, companions: 1, companionsPlanned: 2 },
    });
    expect(copy.title).toBe("Couldn't add Lysa to your party");
    expect(copy.detail).toContain("Or leave Lysa out of your party.");
    expect(copy.kept).toContain("the game session, your character, 1 of 2 companions");
    expect(copy.kept).toContain("without creating anything twice");
    expect(copy.kept).toContain("The game appears in Continue once setup finishes");
    expect(copy.diagnostic).toBe("companion · server · HTTP 500");
  });

  it("says nothing is saved when the session never was", () => {
    const copy = describeSoloSetupFailure({
      step: "session",
      reason: "network",
      status: null,
      companionName: null,
      saved: { session: false, character: false, companions: 0, companionsPlanned: 0 },
    });
    expect(copy.kept).toBe("Setup is not confirmed yet. Your choices are still here.");
    expect(copy.diagnostic).toBe("session · network · no answer");
  });
});

it("rejects cancellation during the final successful JSON continuation", async () => {
  const attempt = startSoloSetupAttempt(partyPlan());
  const controller = new AbortController();
  const transport: typeof fetch = async (input, init) => {
    const response = await server.fetch(input, init);
    if (String(input).endsWith("/token")) {
      const json = response.json.bind(response);
      response.json = async () => {
        const body = await json();
        controller.abort();
        return body;
      };
    }
    return response;
  };
  await expect(
    runSoloSetup(attempt, { fetch: transport, signal: controller.signal })
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(isSoloSetupComplete(attempt)).toBe(false);
});

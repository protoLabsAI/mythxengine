/**
 * Tests for the deterministic onSessionStart lifecycle hook.
 *
 * Coverage:
 *   - Idempotency: fast-path flag check + belt-and-suspenders state check
 *   - Strategy chain: explicit-meta → arc-hub → active-situation → first-location-id
 *   - Clock priming: only situations with status === "active" get clocks; skips active-no-clock
 *   - Negative paths: no PC, no world pack, no resolvable location
 *   - Event emission shapes (CLOCK_STARTED per clock + single FRAMING_CONTEXT_READY)
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  SessionState,
  Character,
  ActiveClock,
} from "@mythxengine/types";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { rebuildOpeningFraming, runOnSessionStart } from "../on-session-start";
import type { OnSessionStartRanResult } from "../on-session-start";

function pc(id: string): Character {
  return {
    id,
    name: `PC ${id}`,
    archetype: "fighter",
    level: 1,
    hp: { current: 10, max: 10, temp: 0 },
    stress: { current: 0, max: 9 },
    trauma: [],
    conditions: [],
    inventory: [],
    flags: {},
    notes: [],
  } as unknown as Character;
}

function createSession(id: string, overrides: Partial<SessionState> = {}): SessionState {
  return {
    metadata: {
      id,
      name: `Test ${id}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    rng: { seed: 1, cursor: 0 },
    seq: 0,
    characters: { "pc-1": pc("pc-1") },
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
    activeClocks: [],
    worldPackId: "pack-1",
    ...overrides,
  } as SessionState;
}

function createCtx(opts: { session?: SessionState | null; worldPack?: unknown | null }) {
  const sessions = new Map<string, SessionState>();
  if (opts.session) sessions.set(opts.session.metadata.id, opts.session);

  const sessionManager: ISessionManager = {
    get: vi.fn(async (id: string) => sessions.get(id) ?? null),
    getOrCreate: vi.fn(async (id: string) => {
      if (!sessions.has(id)) sessions.set(id, createSession(id));
      return sessions.get(id)!;
    }),
    create: vi.fn(async (s: SessionState) => {
      sessions.set(s.metadata.id, s);
    }),
    save: vi.fn(async (s: SessionState) => {
      sessions.set(s.metadata.id, s);
    }),
    // Compare-and-set, like the real managers: hand `change` a detached
    // draft and commit only if no other write landed meanwhile; retry
    // otherwise.
    mutate: vi.fn(async (id: string, change) => {
      for (;;) {
        const current = sessions.get(id) ?? null;
        if (!current) return null;
        const draft = structuredClone(current);
        const next = (await change(draft)) ?? draft;
        if (sessions.get(id) !== current) continue;
        sessions.set(id, next);
        return next;
      }
    }),
    delete: vi.fn(async (id: string) => {
      sessions.delete(id);
    }),
    list: vi.fn(async () => Array.from(sessions.keys())),
    invalidate: vi.fn(),
    discard: vi.fn(),
  };

  const worldPackManager: IWorldPackManager = {
    get: vi.fn(async () => opts.worldPack ?? null),
    save: vi.fn(),
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };

  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };

  const ctx: ToolContext = {
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
    sessionId: opts.session?.metadata.id,
  };

  return { ctx, sessions, eventBus };
}

function clockStub(id: string, name: string) {
  return {
    id,
    name,
    doom: `${name} fires`,
    stages: [
      {
        id: "s0",
        name: "stage 0",
        description: "",
        trigger: null,
        consequences: null,
        reversible: false,
      },
      {
        id: "s1",
        name: "stage 1",
        description: "",
        trigger: null,
        consequences: null,
        reversible: false,
      },
    ],
  };
}

describe("runOnSessionStart — idempotency", () => {
  it("fast-paths when the lifecycle flag is already set", async () => {
    const session = createSession("s1", {
      worldState: {
        lifecycle: {
          onSessionStart: {
            version: 1,
            completedAt: "2026-01-01T00:00:00.000Z",
            resolvedFrom: "arc-hub",
            locationId: "loc-a",
            clockIds: [],
          },
        },
      },
    });
    const { ctx, sessions } = createCtx({ session, worldPack: {} });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(false);
    if (!result.ran) expect(result.reason).toBe("already-completed");
    expect(ctx.sessions.save).not.toHaveBeenCalled();
    expect(sessions.get("s1")?.currentLocationId).toBeNull();
  });

  it("treats already-populated state without the flag as completed and stamps retroactively", async () => {
    const session = createSession("s1", {
      currentLocationId: "loc-a",
      activeClocks: [
        {
          clockId: "c1",
          situationId: "sit-1",
          name: "test clock",
          doom: "",
          currentStage: 0,
          startedAt: { day: 1, hour: 8, minute: 0 },
          paused: false,
          playerVisible: false,
          totalStages: 2,
          stages: [],
        } as ActiveClock,
      ],
    });
    const { ctx, sessions } = createCtx({ session, worldPack: {} });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(false);
    if (!result.ran) expect(result.reason).toBe("already-completed");
    expect(ctx.sessions.mutate).toHaveBeenCalledTimes(1);
    const flag = (
      sessions.get("s1")?.worldState as {
        lifecycle?: {
          onSessionStart?: { locationId?: string; resolvedFrom?: string; clockIds?: string[] };
        };
      }
    )?.lifecycle?.onSessionStart;
    expect(flag?.locationId).toBe("loc-a");
    expect(flag?.resolvedFrom).toBe("retroactive");
    expect(flag?.clockIds).toEqual(["c1"]);
  });
});

describe("runOnSessionStart — concurrency", () => {
  it("primes clocks and emits start events once when two calls race on one session", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { tavern: { name: "Tavern" } },
      situations: {
        "sit-a": {
          id: "sit-a",
          name: "A",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-a", "Clock A"),
        },
      },
    };
    const { ctx, sessions, eventBus } = createCtx({ session, worldPack: pack });

    const results = await Promise.all([
      runOnSessionStart(ctx, { worldPackId: "pack-1" }),
      runOnSessionStart(ctx, { worldPackId: "pack-1" }),
    ]);

    // Both calls passed the fast-path read before either wrote.
    expect(ctx.sessions.get).toHaveBeenCalledTimes(2);
    expect(results.filter((r) => r.ran)).toHaveLength(1);
    const loser = results.find((r) => !r.ran);
    expect(loser).toEqual({ ran: false, reason: "already-completed" });

    const stored = sessions.get("s1")!;
    expect(stored.activeClocks?.map((c) => c.clockId)).toEqual(["c-a"]);

    const eventTypes = (eventBus.publish as ReturnType<typeof vi.fn>).mock.calls.map(
      (call) => (call[1] as { type?: string } | undefined)?.type
    );
    expect(eventTypes.filter((t) => t === "CLOCK_STARTED")).toHaveLength(1);
    expect(eventTypes.filter((t) => t === "FRAMING_CONTEXT_READY")).toHaveLength(1);
  });
});

describe("rebuildOpeningFraming", () => {
  const pack = {
    locations: {
      tavern: {
        name: "Tavern",
        description: "A worn tavern",
        atmosphere: "smoky",
        features: ["hearth", "long bar"],
      },
    },
    narrativeGuidance: { openingScenes: ["Lanterns flicker."] },
  };
  const clock = {
    clockId: "c1",
    situationId: "sit-1",
    name: "Rising Tide",
    doom: "",
    currentStage: 0,
    startedAt: { day: 1, hour: 8, minute: 0 },
    paused: false,
    playerVisible: false,
    totalStages: 2,
    stages: [],
  } as ActiveClock;

  it("returns null when the session has no currentLocationId", async () => {
    const session = createSession("s1", { currentLocationId: null });
    const { ctx } = createCtx({ session, worldPack: pack });

    expect(await rebuildOpeningFraming(ctx, { worldPackId: "pack-1", session })).toBeNull();
    expect(ctx.worldPacks.get).not.toHaveBeenCalled();
  });

  it("returns null when the world pack is missing", async () => {
    const session = createSession("s1", { currentLocationId: "tavern" });
    const { ctx } = createCtx({ session, worldPack: null });

    expect(await rebuildOpeningFraming(ctx, { worldPackId: "pack-1", session })).toBeNull();
  });

  it("returns null when the pack has no entry for the current location", async () => {
    const session = createSession("s1", { currentLocationId: "crypt" });
    const { ctx } = createCtx({ session, worldPack: pack });

    expect(await rebuildOpeningFraming(ctx, { worldPackId: "pack-1", session })).toBeNull();
  });

  it("rebuilds the framing context and scene card from pack + session", async () => {
    const session = createSession("s1", { currentLocationId: "tavern", activeClocks: [clock] });
    const { ctx } = createCtx({ session, worldPack: pack });

    const result = await rebuildOpeningFraming(ctx, { worldPackId: "pack-1", session });

    expect(result).not.toBeNull();
    expect(result!.currentLocationId).toBe("tavern");
    expect(result!.framingContext).toEqual({
      locationId: "tavern",
      locationName: "Tavern",
      locationDescription: "A worn tavern",
      openingSceneHint: "Lanterns flicker.",
      activeClockNames: ["Rising Tide"],
    });
    expect(result!.sceneCard.framing.location).toBe("Tavern");
    expect(result!.sceneCard.framing.timeContext).toBe("Day 1, 8:00 AM - morning");
    expect(result!.sceneCard.layout).toBe("splash");
    expect(result!.sceneCard.description.details).toBe("hearth. long bar");
  });
});

describe("runOnSessionStart — strategy chain", () => {
  it("uses explicit meta.startingLocationId when set", async () => {
    const session = createSession("s1");
    const pack = {
      meta: { startingLocationId: "loc-explicit" },
      locations: { "loc-explicit": { name: "Explicit" }, "loc-other": { name: "Other" } },
    };
    const { ctx } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.resolvedFrom).toBe("explicit-meta");
    expect(r.currentLocationId).toBe("loc-explicit");
    expect(r.locationName).toBe("Explicit");
  });

  it("resolves via hub_spoke arc when no meta pointer", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { hub: { name: "Hub" }, spoke: { name: "Spoke" } },
      situations: {
        "sit-hub": {
          id: "sit-hub",
          name: "Hub Situation",
          status: "active" as const,
          locations: { primary: ["hub"] },
        },
      },
      arcs: {
        "arc-1": { structure: { type: "hub_spoke", hub: "sit-hub" } },
      },
    };
    const { ctx } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.resolvedFrom).toBe("arc-hub");
    expect(r.currentLocationId).toBe("hub");
  });

  it("falls back to first active situation when no hub_spoke arc", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { tavern: { name: "Tavern" } },
      situations: {
        "sit-a": {
          id: "sit-a",
          name: "A",
          status: "active" as const,
          locations: { primary: ["tavern"] },
        },
      },
    };
    const { ctx } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.resolvedFrom).toBe("active-situation");
    expect(r.currentLocationId).toBe("tavern");
  });

  it("falls back to lexicographically-first location id when no situations resolve", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { "loc-b": { name: "B" }, "loc-a": { name: "A" } },
    };
    const { ctx } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.resolvedFrom).toBe("first-location-id");
    expect(r.currentLocationId).toBe("loc-a");
  });

  it("skips arc-hub strategy when the hub points to a location not in the pack", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { tavern: { name: "Tavern" } },
      situations: {
        "sit-ghost": {
          id: "sit-ghost",
          name: "Ghost",
          status: "active" as const,
          // primary references an unknown location id — strategy should fall through
          locations: { primary: ["missing-location"] },
        },
        "sit-real": {
          id: "sit-real",
          name: "Real",
          status: "active" as const,
          locations: { primary: ["tavern"] },
        },
      },
      arcs: {
        "arc-1": { structure: { type: "hub_spoke", hub: "sit-ghost" } },
      },
    };
    const { ctx } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.resolvedFrom).toBe("active-situation");
    expect(r.currentLocationId).toBe("tavern");
  });
});

describe("runOnSessionStart — clock dedupe", () => {
  it("does not re-prime clocks that already exist on the session (half-populated retry)", async () => {
    // Half-populated session: activeClocks populated (e.g. from a
    // partial migration or manual edit), but currentLocationId is
    // still null — so the retroactive fast-path doesn't trigger
    // and the main flow runs. Without dedupe we'd append a second
    // copy of the same clock AND re-emit CLOCK_STARTED.
    const session = createSession("s1", {
      activeClocks: [
        {
          clockId: "c-a",
          situationId: "sit-a",
          name: "Clock A",
          doom: "",
          currentStage: 1,
          startedAt: { day: 1, hour: 8, minute: 0 },
          paused: false,
          playerVisible: false,
          totalStages: 2,
          stages: [],
        } as ActiveClock,
      ],
    });
    const pack = {
      locations: { tavern: { name: "Tavern" } },
      situations: {
        "sit-a": {
          id: "sit-a",
          name: "A",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-a", "Clock A"),
        },
      },
    };
    const { ctx, sessions, eventBus } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    // No new clocks should be primed because c-a was already present.
    expect(r.startedClocks).toHaveLength(0);
    const saved = sessions.get("s1")!;
    expect(saved.activeClocks).toHaveLength(1); // not doubled
    expect(saved.activeClocks?.[0].currentStage).toBe(1); // pre-existing state preserved
    // No CLOCK_STARTED emitted for already-existing clocks.
    const publishMock = eventBus.publish as ReturnType<typeof vi.fn>;
    const clockStartedCount = publishMock.mock.calls.filter((call) => {
      const payload = call[1] as { type?: string } | undefined;
      return payload?.type === "CLOCK_STARTED";
    }).length;
    expect(clockStartedCount).toBe(0);
  });

  it("primes new clocks even when other clocks already exist", async () => {
    // Mixed case: session has c-existing; pack defines c-existing AND c-new.
    // Hook should add only c-new and emit only one CLOCK_STARTED.
    const session = createSession("s1", {
      activeClocks: [
        {
          clockId: "c-existing",
          situationId: "sit-existing",
          name: "Existing",
          doom: "",
          currentStage: 0,
          startedAt: { day: 1, hour: 8, minute: 0 },
          paused: false,
          playerVisible: false,
          totalStages: 2,
          stages: [],
        } as ActiveClock,
      ],
    });
    const pack = {
      locations: { tavern: { name: "Tavern" } },
      situations: {
        "sit-existing": {
          id: "sit-existing",
          name: "Existing",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-existing", "Existing"),
        },
        "sit-new": {
          id: "sit-new",
          name: "New",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-new", "New Clock"),
        },
      },
    };
    const { ctx, sessions, eventBus } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.startedClocks).toHaveLength(1);
    expect(r.startedClocks[0].clockId).toBe("c-new");
    expect(sessions.get("s1")!.activeClocks).toHaveLength(2);
    const publishMock = eventBus.publish as ReturnType<typeof vi.fn>;
    const clockStartedCount = publishMock.mock.calls.filter((call) => {
      const payload = call[1] as { type?: string } | undefined;
      return payload?.type === "CLOCK_STARTED";
    }).length;
    expect(clockStartedCount).toBe(1);
  });
});

describe("runOnSessionStart — clock priming", () => {
  it("primes only clocks on situations with status === active, skips brewing/resolved", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { tavern: { name: "Tavern" } },
      situations: {
        "sit-brewing": {
          id: "sit-brewing",
          name: "Brewing",
          status: "brewing" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-brewing", "brewing clock"),
        },
        "sit-active-clock": {
          id: "sit-active-clock",
          name: "Active With Clock",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-active", "active clock"),
        },
        "sit-active-noclock": {
          id: "sit-active-noclock",
          name: "Active No Clock",
          status: "active" as const,
          locations: { primary: ["tavern"] },
        },
        "sit-resolved": {
          id: "sit-resolved",
          name: "Resolved",
          status: "resolved" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-resolved", "resolved clock"),
        },
      },
    };
    const { ctx, sessions } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.startedClocks).toHaveLength(1);
    expect(r.startedClocks[0]).toMatchObject({
      situationId: "sit-active-clock",
      clockId: "c-active",
      name: "active clock",
    });

    const saved = sessions.get("s1")!;
    expect(saved.activeClocks).toHaveLength(1);
    expect(saved.activeClocks?.[0].clockId).toBe("c-active");
    expect(saved.activeClocks?.[0].currentStage).toBe(0);
    expect(saved.activeClocks?.[0].startedAt).toEqual(session.gameTime);
    // Primed clocks are GM-state: hidden from players until reveal_clock.
    expect(saved.activeClocks?.[0].playerVisible).toBe(false);
  });
});

describe("runOnSessionStart — stageless clocks (#1221)", () => {
  it("does not prime a clock with no stages", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { tavern: { name: "Tavern" } },
      situations: {
        "sit-empty": {
          id: "sit-empty",
          name: "Empty Clock",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: { ...clockStub("c-empty", "empty clock"), stages: [] },
        },
        "sit-real": {
          id: "sit-real",
          name: "Real Clock",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-real", "real clock"),
        },
      },
    };
    const { ctx, sessions } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(true);
    const r = result as OnSessionStartRanResult;
    expect(r.startedClocks.map((c) => c.clockId)).toEqual(["c-real"]);
    const saved = sessions.get("s1")!;
    expect(saved.activeClocks?.map((c) => c.clockId)).toEqual(["c-real"]);
    expect(saved.activeClocks?.every((c) => c.totalStages >= 1)).toBe(true);
  });
});

describe("runOnSessionStart — negative paths", () => {
  it("returns no-pc when the session has no characters", async () => {
    const session = createSession("s1", { characters: {} });
    const { ctx } = createCtx({ session, worldPack: { locations: { a: {} } } });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(false);
    if (!result.ran) expect(result.reason).toBe("no-pc");
  });

  it("returns no-world-pack when worldPackId is empty", async () => {
    const session = createSession("s1");
    const { ctx } = createCtx({ session, worldPack: null });

    const result = await runOnSessionStart(ctx, { worldPackId: "" });

    expect(result.ran).toBe(false);
    if (!result.ran) expect(result.reason).toBe("no-world-pack");
  });

  it("returns no-world-pack when the pack is missing", async () => {
    const session = createSession("s1");
    const { ctx } = createCtx({ session, worldPack: null });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(false);
    if (!result.ran) expect(result.reason).toBe("no-world-pack");
  });

  it("returns no-location-found when the pack has no locations at all", async () => {
    const session = createSession("s1");
    const { ctx, sessions } = createCtx({ session, worldPack: { locations: {} } });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1" });

    expect(result.ran).toBe(false);
    if (!result.ran) expect(result.reason).toBe("no-location-found");
    // No write should have happened.
    expect(sessions.get("s1")?.currentLocationId).toBeNull();
    expect(ctx.sessions.save).not.toHaveBeenCalled();
  });
});

describe("runOnSessionStart — events", () => {
  it("emits one CLOCK_STARTED per primed clock and one FRAMING_CONTEXT_READY", async () => {
    const session = createSession("s1");
    const pack = {
      locations: { tavern: { name: "Tavern", description: "A worn tavern" } },
      situations: {
        "sit-a": {
          id: "sit-a",
          name: "A",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-a", "Clock A"),
        },
        "sit-b": {
          id: "sit-b",
          name: "B",
          status: "active" as const,
          locations: { primary: ["tavern"] },
          clock: clockStub("c-b", "Clock B"),
        },
      },
      narrativeGuidance: { openingScenes: ["Lanterns flicker.", "Rain on the roof."] },
    };
    const { ctx, eventBus } = createCtx({ session, worldPack: pack });

    const result = await runOnSessionStart(ctx, { worldPackId: "pack-1", turnId: "turn-xyz" });

    expect(result.ran).toBe(true);

    const publishMock = eventBus.publish as ReturnType<typeof vi.fn>;
    const eventTypes = publishMock.mock.calls.map((call) => {
      const payload = call[1] as { type?: string } | undefined;
      return payload?.type;
    });
    expect(eventTypes.filter((t) => t === "CLOCK_STARTED")).toHaveLength(2);
    expect(eventTypes.filter((t) => t === "FRAMING_CONTEXT_READY")).toHaveLength(1);

    const framingCall = publishMock.mock.calls.find((call) => {
      const payload = call[1] as { type?: string } | undefined;
      return payload?.type === "FRAMING_CONTEXT_READY";
    });
    expect(framingCall).toBeDefined();
    const framingPayload = framingCall![1] as {
      payload: { locationId: string; locationName: string; openingSceneHint: string };
    };
    expect(framingPayload.payload.locationId).toBe("tavern");
    expect(framingPayload.payload.locationName).toBe("Tavern");
    expect(framingPayload.payload.openingSceneHint).toBe("Lanterns flicker.");
  });
});

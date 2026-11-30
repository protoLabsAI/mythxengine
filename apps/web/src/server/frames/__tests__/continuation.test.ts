/**
 * STAKES continuation (#577 S4, C5): after the player presses Roll on a
 * stakes pause and the held roll runs, continuePendingTurn runs one more
 * RESOLVE that applies the roll's consequences, then NARRATE, BOOKKEEP and
 * the commit — or a fresh DECIDE pause when the roll offers a push.
 *
 * Real SQLite, real shared tools and frame projection; the turn port is a
 * fake that plays the GM's side of each run.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  PendingTurnSchema,
  type GameFrame,
  type PendingTurnToolResult,
  type SessionState,
} from "@mythxengine/types";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";
import type {
  HostGMTurnPort,
  HostGMTurnRequest,
  HostGMTurnResult,
  HostGMTurnStep,
} from "../../gm-turn/host-turn";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-continuation-"));
  return { directory, dbPath: join(directory, "fixture.db"), publish: vi.fn() };
});

vi.mock("../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
vi.mock("@mythxengine/agents/system-prompt", () => ({
  buildSystemPromptParts: async () => ({ staticPart: "Fixture GM", dynamicPart: "" }),
}));
vi.mock("@mythxengine/agents", () => ({
  startChatTurnSpan: () => ({
    span: { setAttributes: vi.fn() },
    runInContext: <T>(fn: () => T): T => fn(),
  }),
  endChatTurnSpan: vi.fn(),
  startChildSpan: () => ({ setAttribute: vi.fn() }),
  endChildSpan: vi.fn(),
  setActiveSpanAttributes: vi.fn(),
  setSpanIO: vi.fn(),
  setTraceIO: vi.fn(),
}));
vi.mock("../../gm-turn/prompt-inputs", () => ({
  buildGMTurnPromptInputs: async () => ({}),
  formatTurnFacts: () => "",
}));
vi.mock("../scene-art", () => ({ requestSceneArt: vi.fn(), prefetchSceneArt: vi.fn() }));
vi.mock("../../eventBus", async (original) => ({
  ...(await original<typeof import("../../eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { getSessionManager, createSqliteToolContext } =
  await import("../../../lib/sqlite-tool-context");
const { runFrameTurn, continuePendingTurn, resumePendingTurn, CONTINUATION_PROMPT } =
  await import("../executor");
const { rollTestTool, damageCharacterTool } = await import("@mythxengine/tools");

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  sessionId = `continuation-${++counter}`;
  const session = createEmptySession(sessionId, "Continuation fixture");
  // Fixed seed so the extreme roll fails the same way every run (#999).
  session.rng = { seed: 1, cursor: 0 };
  session.characters.hero = {
    id: "hero",
    name: "Marlowe",
    archetypeId: "scout",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 7, max: 7 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    inventory: CharacterInventorySchema.parse({ mode: "itemized", gold: 10 }),
    conditions: [],
    flags: [],
    personality: [],
    background: "Fixture scout",
    psychology: createEmptyPsychology(),
  };
  await getSessionManager().create(session);
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function stored(): SessionState {
  return JSON.parse(getSessionState(getDb(fixture.dbPath), sessionId)!) as SessionState;
}

/** An AI ally listed first, then the human player who plays `hero`. */
async function seedPlayers(): Promise<void> {
  const at = new Date(0).toISOString();
  await createSqliteToolContext().sessions.mutate(sessionId, (current) => {
    current.players = {
      "ai-1": {
        id: "ai-1",
        name: "Ally",
        role: "pc",
        controlType: "ai",
        characterId: "ally",
        status: "active",
        joinedAt: at,
        lastActiveAt: at,
      },
      "player-1": {
        id: "player-1",
        name: "Player",
        role: "pc",
        controlType: "human",
        characterId: "hero",
        status: "active",
        joinedAt: at,
        lastActiveAt: at,
      },
    };
  });
}

function events(type: string) {
  return fixture.publish.mock.calls.map(([, event]) => event).filter((e) => e.type === type);
}

const desperateRoll = () => ({
  sessionId,
  characterId: "hero",
  ability: "WIT",
  difficulty: "extreme",
  position: "desperate",
});

/** RESOLVE holds the turn's first roll — a desperate one — and stops. */
const holdingPort: HostGMTurnPort = {
  transport: "native",
  async run(request) {
    const input = desperateRoll();
    expect(request.holdToolCall?.({ toolName: "roll_test", input, priorToolNames: [] })).toBe(true);
    return {
      steps: [
        {
          text: "",
          toolCalls: [{ toolCallId: "roll-1", toolName: "roll_test", input }],
          toolResults: [{ toolCallId: "roll-1", toolName: "roll_test", output: { held: true } }],
        },
      ],
      narration: "",
      finishReason: "tool-calls",
      outcome: "ok",
      toolsUsed: ["roll_test"],
      paused: true,
      held: { toolCallId: "roll-1", toolName: "roll_test", input },
    };
  },
};

/** Pause at STAKES, then press Roll: the held call runs, for real. */
async function pauseAndRoll() {
  const paused = await runFrameTurn(
    sessionId,
    { text: "Leap the chasm" },
    { turnPort: holdingPort, stakesConfirm: "desperate", staked: false, pauseForDecisions: true }
  );
  const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
  if (pending.phase !== "stakes") throw new Error("expected a STAKES pause");
  const ctx = { ...createSqliteToolContext(), sessionId };
  const output = await rollTestTool.handler(
    rollTestTool.inputSchema.parse(pending.held.input),
    ctx
  );
  const rollResult: PendingTurnToolResult = {
    toolCallId: pending.held.toolCallId,
    toolName: "roll_test",
    output,
  };
  return { paused, pending, rollResult };
}

/**
 * The continued RESOLVE: optionally harm the actor through the host's tool
 * executor, then ask DECIDE; narrate unless it pauses.
 */
function continuingPort(opts: { harm: boolean; narration: string }) {
  const seen: { request?: HostGMTurnRequest } = {};
  const port: HostGMTurnPort = {
    transport: "native",
    async run(request): Promise<HostGMTurnResult> {
      seen.request = request;
      const steps: HostGMTurnStep[] = [];
      if (opts.harm) {
        const input = { sessionId, characterId: "hero", amount: 2 };
        const tool = request.tools.find((t) => t.name === "damage_character");
        if (!tool) throw new Error("damage_character is not registered");
        const execute = () =>
          damageCharacterTool.handler(
            damageCharacterTool.inputSchema.parse(input),
            request.toolContext
          );
        const output = request.executeTool
          ? await request.executeTool({ toolCallId: "harm-1", tool, input, execute })
          : await execute();
        steps.push({
          text: "",
          toolCalls: [{ toolCallId: "harm-1", toolName: "damage_character", input }],
          toolResults: [{ toolCallId: "harm-1", toolName: "damage_character", output }],
        });
      }
      steps.push({ text: "", toolCalls: [], toolResults: [] });
      if (request.pauseAfterResolve?.(steps)) {
        return {
          steps,
          narration: "",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: opts.harm ? ["damage_character"] : [],
          paused: true,
        };
      }
      request.stream.delta(opts.narration);
      request.stream.flush();
      return {
        steps,
        narration: opts.narration,
        finishReason: "stop",
        outcome: "ok",
        toolsUsed: opts.harm ? ["damage_character"] : [],
        bookkeeping: [],
      };
    },
  };
  return { port, seen };
}

describe("continuePendingTurn", () => {
  it("applies the failed roll's harm in the continued RESOLVE and commits stakes, outcome, narration", async () => {
    const { paused, pending, rollResult } = await pauseAndRoll();
    expect(paused.beats.map((b) => b.beatKind)).toEqual(["stakes"]);
    expect(stored().worldState.frameTurn).toBeUndefined();
    fixture.publish.mockClear();

    const { port, seen } = continuingPort({ harm: true, narration: "You fall short; rock bites." });
    const { frame, beats } = await continuePendingTurn(stored(), pending, rollResult, {
      turnPort: port,
      pauseForDecisions: false,
    });

    // The continued RESOLVE: nothing held, the roll restated, the instruction last.
    const request = seen.request!;
    expect(request.holdToolCall).toBeUndefined();
    expect(request.pauseAfterResolve).toBeUndefined();
    const record = request.messages.at(-2)!;
    expect(record.role).toBe("assistant");
    expect(record.content).toContain("roll_test");
    expect(request.messages.at(-1)).toEqual({ role: "user", content: CONTINUATION_PROMPT });
    expect(request.messages.at(-3)).toEqual({ role: "user", content: "Leap the chasm" });

    // The harm landed.
    expect(stored().characters.hero.hp.current).toBe(5);

    expect(beats.map((b) => b.beatKind)).toEqual(["stakes", "outcome", "narration"]);
    expect(beats[0].id).toBe(pending.beats[0].id);
    expect(beats[0].awaiting).toBeUndefined();
    expect(beats[1].id).toBe(`${frame.id}-b0`);
    expect(beats[0].id).toBe(`${frame.id}-stakes`);
    expect(["failure", "partial"]).toContain(beats[1].resolution?.tier);
    expect(beats[1].resolution?.resistable).toEqual({ severity: "2 harm", damage: 2 });
    expect(frame).toEqual(beats[2]);
    expect(frame).toMatchObject({
      turn: pending.turn,
      narration: "You fall short; rock bites.",
      playerInput: "Leap the chasm",
    });
    expect(beats.every((b) => b.awaiting === undefined)).toBe(true);

    // The roll's outcome beat went out live, before the prose.
    const committed = events("FRAME_BEAT_COMMITTED");
    expect(committed).toHaveLength(1);
    expect(committed[0].payload.resolution).toEqual(beats[1].resolution);

    const world = stored().worldState;
    expect(world).not.toHaveProperty("pendingTurn");
    expect(world).toMatchObject({
      frameTurn: 1,
      lastFrame: frame,
      frameHistory: [frame],
      turnBeats: { 1: beats },
    });
  });

  it("credits every beat of a Roll continuation to the human player's character", async () => {
    await seedPlayers();
    const { paused, pending, rollResult } = await pauseAndRoll();
    expect(paused.frame.playerCharacterId).toBe("hero");

    const { port } = continuingPort({ harm: true, narration: "You fall short; rock bites." });
    const { frame, beats } = await continuePendingTurn(stored(), pending, rollResult, {
      turnPort: port,
      pauseForDecisions: false,
    });

    expect(frame).toMatchObject({ playerInput: "Leap the chasm", playerCharacterId: "hero" });
    expect(beats.map((b) => b.playerCharacterId)).toEqual(["hero", "hero", "hero"]);
    expect((stored().worldState.frameHistory as GameFrame[]).at(-1)?.playerCharacterId).toBe(
      "hero"
    );
  });

  it("a DECIDE pause resumed after a Roll keeps the player's character on the frame", async () => {
    await seedPlayers();
    const { pending, rollResult } = await pauseAndRoll();
    const { port } = continuingPort({ harm: false, narration: "unused" });
    await continuePendingTurn(stored(), pending, rollResult, { turnPort: port });
    const decide = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    expect(decide.beats.map((b) => b.playerCharacterId)).toEqual(["hero", "hero"]);

    const narratePort: HostGMTurnPort = {
      transport: "native",
      run: async () => {
        throw new Error("resume must not run RESOLVE");
      },
      narrate: async () => ({ narration: "You let it ride.", finishReason: "stop" }),
    };
    const { frame } = await resumePendingTurn(stored(), decide, [], { turnPort: narratePort });

    expect(frame).toMatchObject({ playerInput: "Leap the chasm", playerCharacterId: "hero" });
  });

  it("a roll that offers a push pauses again at DECIDE, under the decision's request", async () => {
    const { pending, rollResult } = await pauseAndRoll();
    const { port, seen } = continuingPort({ harm: false, narration: "Should not narrate." });
    const requestId = randomUUID();
    const { frame, beats } = await continuePendingTurn(stored(), pending, rollResult, {
      turnPort: port,
      requestId,
    });

    expect(seen.request?.pauseAfterResolve).toBeDefined();
    expect(beats.map((b) => b.beatKind)).toEqual(["stakes", "outcome"]);
    expect(beats[0].awaiting).toBeUndefined();
    expect(frame).toEqual(beats[1]);
    expect(frame.awaiting).toMatchObject({ kind: "push", actorId: "hero" });

    const world = stored().worldState;
    const decide = PendingTurnSchema.parse(world.pendingTurn);
    expect(decide).toMatchObject({ turn: pending.turn, phase: "decide", requestId });
    expect(decide.awaiting).toEqual(frame.awaiting);
    expect(decide.beats).toEqual(beats);
    expect(decide.toolResults.map((r) => r.toolName)).toEqual(["roll_test"]);
    expect(world).not.toHaveProperty("frameTurn");
    expect(world).not.toHaveProperty("frameHistory");
  });

  it("frameTurn advances by exactly one across STAKES pause, continuation, DECIDE pause and resume", async () => {
    const { pending, rollResult } = await pauseAndRoll();
    expect(stored().worldState.frameTurn).toBeUndefined();

    const { port } = continuingPort({ harm: false, narration: "unused" });
    await continuePendingTurn(stored(), pending, rollResult, { turnPort: port });
    expect(stored().worldState.frameTurn).toBeUndefined();

    const decide = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    const narratePort: HostGMTurnPort = {
      transport: "native",
      run: async () => {
        throw new Error("resume must not run RESOLVE");
      },
      narrate: async () => ({ narration: "You let it ride.", finishReason: "stop" }),
    };
    const { frame, beats } = await resumePendingTurn(stored(), decide, [], {
      turnPort: narratePort,
    });

    expect(beats.map((b) => b.beatKind)).toEqual(["stakes", "outcome", "narration"]);
    expect(beats[0].id).toBe(`${frame.id}-stakes`);
    expect(beats[1].id).toBe(`${frame.id}-b0`);
    const world = stored().worldState;
    expect(world.frameTurn).toBe(1);
    expect(world).not.toHaveProperty("pendingTurn");
    expect((world.frameHistory as GameFrame[]).map((f) => f.turn)).toEqual([1]);
  });

  it("commits a plain continuation as turn 1 too", async () => {
    const { pending, rollResult } = await pauseAndRoll();
    const { port } = continuingPort({ harm: false, narration: "You land badly." });
    await continuePendingTurn(stored(), pending, rollResult, {
      turnPort: port,
      pauseForDecisions: false,
    });
    expect(stored().worldState.frameTurn).toBe(1);
    expect(stored().worldState.frameHistory as GameFrame[]).toHaveLength(1);
  });

  it("refuses a pause that is no longer the stored one, and commits nothing", async () => {
    const { pending, rollResult } = await pauseAndRoll();
    const { port } = continuingPort({ harm: false, narration: "Too late." });
    await expect(
      continuePendingTurn(stored(), { ...pending, requestId: randomUUID() }, rollResult, {
        turnPort: port,
        pauseForDecisions: false,
      })
    ).rejects.toThrow(/no longer paused/);
    expect(PendingTurnSchema.parse(stored().worldState.pendingTurn)).toEqual(pending);
    expect(stored().worldState).not.toHaveProperty("frameHistory");
  });

  it("refuses a DECIDE pause and a roll result for a different tool", async () => {
    const { pending, rollResult } = await pauseAndRoll();
    const { port } = continuingPort({ harm: false, narration: "x" });
    await expect(
      continuePendingTurn(
        stored(),
        pending,
        { ...rollResult, toolName: "attack" },
        {
          turnPort: port,
        }
      )
    ).rejects.toThrow(/held roll_test/);

    await continuePendingTurn(stored(), pending, rollResult, { turnPort: port });
    const decide = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    await expect(
      continuePendingTurn(stored(), decide, rollResult, { turnPort: port })
    ).rejects.toThrow(/only a STAKES pause continues/);
  });
});

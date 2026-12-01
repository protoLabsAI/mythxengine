/**
 * DECIDE pause (#863 Phase 1, S3a): a turn whose last roll offers a push or
 * resist stops before NARRATE, saves worldState.pendingTurn, and settles its
 * request; resumePendingTurn narrates it and commits it as one turn.
 *
 * Real SQLite, real shared tools, real SDK dispatch, real request ledger and
 * frame projection — only the model is scripted.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  PendingTurnSchema,
  type GameFrame,
  type SessionState,
} from "@mythxengine/types";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-pending-turn-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    model: undefined as unknown,
    publish: vi.fn(),
  };
});

vi.mock("../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
vi.mock("../../../lib/ai-provider", async () => {
  // BOOKKEEP (after NARRATE) goes to a silent model, off the scripted one.
  const { withBookkeepModel } = await import("./helpers/bookkeep-model");
  return { getModel: () => withBookkeepModel(fixture.model as MockLanguageModelV3) };
});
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
vi.mock("../scene-art", () => ({ pictureArtAvailable: vi.fn(), requestPicture: vi.fn() }));
vi.mock("../../eventBus", async (original) => ({
  ...(await original<typeof import("../../eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { getSessionManager, getFrameTurnRequestManager } =
  await import("../../../lib/sqlite-tool-context");
const { runFrameTurn, resumePendingTurn } = await import("../executor");
const { createLedgerToolExecutor } = await import("../request-ledger");
const { assertFrameTurn, FrameRequestError } = await import("../admission");
const { NARRATE_PROMPT } = await import("../../gm-turn/api-sdk-turn");

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;
type ScriptStep = { text?: string; call?: { name: string; input: Record<string, unknown> } };

function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  let step = 0;
  const model = new MockLanguageModelV3({
    doStream: async () => {
      const next = script[step++];
      if (!next) throw new Error("Unexpected extra model step");
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (next.text) {
        parts.push(
          { type: "text-start", id: "text" },
          { type: "text-delta", id: "text", delta: next.text },
          { type: "text-end", id: "text" }
        );
      }
      if (next.call) {
        parts.push({
          type: "tool-call",
          toolCallId: `tool-${step}`,
          toolName: next.call.name,
          input: JSON.stringify(next.call.input),
        });
      }
      parts.push({
        type: "finish",
        finishReason: {
          unified: next.call ? "tool-calls" : "stop",
          raw: next.call ? "tool_calls" : "stop",
        },
        usage: {
          inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        },
      });
      return {
        stream: new ReadableStream<StreamPart>({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  });
  fixture.model = model;
  return model;
}

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  sessionId = `pending-${++counter}`;
  const session = createEmptySession(sessionId, "Pending fixture");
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

const roll = (difficulty: "easy" | "extreme"): ScriptStep => ({
  call: {
    name: "roll_test",
    input: { sessionId, characterId: "hero", ability: "WIT", difficulty },
  },
});
const loadCombat: ScriptStep = {
  call: { name: "load_skill", input: { name: "combat-runner" } },
};
const harm = (): ScriptStep => ({
  call: { name: "damage_character", input: { sessionId, characterId: "hero", amount: 2 } },
});

/**
 * Play one turn the way POST /frame/turn does: register and claim the
 * request, run it under the ledger's tool executor and write fence, then
 * complete the request with the result — here with the DECIDE pause on.
 */
async function playTurn(text: string) {
  const ledger = getFrameTurnRequestManager();
  const requestId = randomUUID();
  const ownerToken = randomUUID();
  await ledger.register({ requestId, sessionId, inputHash: "hash", expectedTurn: 0, ownerToken });
  const claim = await ledger.tryClaim(requestId, ownerToken);
  expect(claim.kind).toBe("acquired");
  const result = await runFrameTurn(
    sessionId,
    { text },
    {
      requestId,
      pauseForDecisions: true,
      executeTool: createLedgerToolExecutor(ledger, requestId, ownerToken),
      writeFence: { sessionId, operationId: requestId, ownerToken },
    }
  );
  await ledger.complete(requestId, ownerToken, result);
  return { ...result, requestId, ledger };
}

/** The session lock is free: another frame operation can take it. */
async function lockIsFree(): Promise<boolean> {
  const ledger = getFrameTurnRequestManager();
  const operationId = randomUUID();
  const ownerToken = randomUUID();
  const acquired = await ledger.tryAcquireSessionLock({ sessionId, operationId, ownerToken });
  if (acquired) await ledger.releaseSessionLock(operationId, ownerToken);
  return acquired;
}

function narrationDeltas(): string {
  return fixture.publish.mock.calls
    .map(([, event]) => event)
    .filter((event) => event.type === "FRAME_NARRATION_DELTA")
    .map((event) => (event.payload as { delta: string }).delta)
    .join("");
}

describe("a turn that ends RESOLVE on a decision pauses at DECIDE", () => {
  it("pauses on a failed roll's push offer: pendingTurn saved, no narration, request completed, lock released", async () => {
    // Only RESOLVE is scripted: a NARRATE call would hit "Unexpected extra model step".
    const model = scriptedModel([roll("extreme"), {}]);
    const { frame, beats, requestId, ledger } = await playTurn("Pick the lock");

    expect(model.doStreamCalls).toHaveLength(2);
    expect(beats.map((b) => b.beatKind)).toEqual(["outcome"]);
    expect(beats.some((b) => b.beatKind === "narration")).toBe(false);
    const last = beats.at(-1)!;
    expect(frame).toEqual(last);
    expect(["failure", "partial"]).toContain(last.resolution?.tier);
    expect(last.resolution?.pushAvailable).toBe(true);
    expect(last.awaiting).toMatchObject({
      kind: "push",
      actorId: "hero",
      stressCost: 2,
      bonusDice: 1,
      traumaCertain: false,
    });
    expect(last.awaiting?.decisionId).toEqual(expect.any(String));
    expect(narrationDeltas()).toBe("");

    const world = stored().worldState;
    const pending = PendingTurnSchema.parse(world.pendingTurn);
    expect(pending).toMatchObject({ turn: 1, phase: "decide", requestId });
    expect(pending.awaiting).toEqual(last.awaiting);
    expect(pending.beats).toEqual(beats);
    expect(pending.toolResults.map((r) => r.toolName)).toEqual(["roll_test"]);
    // The turn is not committed: history and the counter wait for resume.
    expect(world).not.toHaveProperty("frameHistory");
    expect(world).not.toHaveProperty("lastFrame");
    expect(world).not.toHaveProperty("frameTurn");

    const request = await ledger.get(requestId);
    expect(request?.status).toBe("completed");
    expect(request?.frame).toEqual(JSON.parse(JSON.stringify({ frame, beats })));
    expect(await lockIsFree()).toBe(true);

    const finished = fixture.publish.mock.calls
      .map(([, event]) => event)
      .filter((event) => event.type === "FRAME_TURN_FINISHED");
    expect(finished.map((event) => event.payload.status)).toEqual(["ok"]);
  });

  it("pauses on a failed roll's resist offer the same way", async () => {
    scriptedModel([loadCombat, roll("extreme"), harm(), {}]);
    const { frame, beats, requestId, ledger } = await playTurn("Pick the lock");

    expect(beats.map((b) => b.beatKind)).toEqual(["outcome"]);
    expect(frame.resolution?.resistable).toEqual({ severity: "2 harm", damage: 2 });
    expect(frame.awaiting).toMatchObject({
      kind: "resist",
      actorId: "hero",
      severity: "2 harm",
      traumaCertain: false,
    });
    expect(frame.awaiting?.decisionId).toEqual(expect.any(String));

    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    expect(pending.awaiting.kind).toBe("resist");
    expect(pending.toolResults.map((r) => r.toolName)).toEqual([
      "load_skill",
      "roll_test",
      "damage_character",
    ]);
    expect((await ledger.get(requestId))?.status).toBe("completed");
    expect(await lockIsFree()).toBe(true);
  });

  it("pauses on an enemy attack that hits a party member: a resist for the defender (#1026)", async () => {
    // Shape 2: the attack result names attacker/defender, no characterId —
    // the RESIST still belongs to the defender's roster id.
    scriptedModel([
      loadCombat,
      {
        call: {
          name: "start_combat",
          input: {
            sessionId,
            characterIds: ["hero"],
            enemies: [{ id: "bandit", name: "Bandit", attacks: ["Hook (1d6)"] }],
          },
        },
      },
      { call: { name: "roll_initiative", input: { sessionId } } },
      { call: { name: "attack", input: { sessionId, attackerId: "bandit", defenderId: "hero" } } },
      {},
    ]);
    const { frame, beats, requestId, ledger } = await playTurn("Hold the line");

    expect(beats.map((b) => b.beatKind)).toEqual(["outcome"]);
    expect(frame.resolution?.resistable?.severity).toMatch(/harm — Bandit$/);
    expect(frame.resolution?.actorId).toBe("hero");
    expect(frame.awaiting).toMatchObject({ kind: "resist", actorId: "hero" });

    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    expect(pending.awaiting).toMatchObject({ kind: "resist", actorId: "hero" });
    expect(pending.toolResults.map((r) => r.toolName)).toEqual([
      "load_skill",
      "start_combat",
      "roll_initiative",
      "attack",
    ]);
    expect((await ledger.get(requestId))?.status).toBe("completed");
    expect(await lockIsFree()).toBe(true);
  });

  it("narrates as usual when the last roll offers nothing", async () => {
    scriptedModel([roll("easy"), {}, { text: "The lock gives." }]);
    const { frame, beats } = await playTurn("Pick the lock");

    expect(frame.narration).toBe("The lock gives.");
    expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
    expect(beats.every((b) => b.awaiting === undefined)).toBe(true);
    expect(stored().worldState).not.toHaveProperty("pendingTurn");
    expect(stored().worldState).toMatchObject({ frameTurn: 1, frameHistory: [frame] });
  });

  it("does not pause without the option, even on a push offer", async () => {
    scriptedModel([roll("extreme"), {}, { text: "The pick slips." }]);
    const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });
    expect(frame.narration).toBe("The pick slips.");
    expect(beats.at(-1)?.beatKind).toBe("narration");
    expect(stored().worldState).not.toHaveProperty("pendingTurn");
  });

  it("refuses a new turn while one is paused", async () => {
    scriptedModel([roll("extreme"), {}]);
    await playTurn("Pick the lock");
    let refused: unknown;
    try {
      assertFrameTurn(stored(), 0);
    } catch (err) {
      refused = err;
    }
    expect(refused).toBeInstanceOf(FrameRequestError);
    expect(refused).toMatchObject({ status: 409, code: "FRAME_DECISION_PENDING" });
  });
});

describe("resumePendingTurn", () => {
  it("narrates over the paused results, commits one turn with all beats, and clears pendingTurn", async () => {
    scriptedModel([roll("extreme"), {}]);
    const paused = await playTurn("Pick the lock");
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    fixture.publish.mockClear();

    const model = scriptedModel([{ text: "The pick slips, and the tumblers reset." }]);
    const extra = [{ toolName: "push_roll", output: { declined: true } }];
    const { frame, beats } = await resumePendingTurn(stored(), pending, extra);

    // One NARRATE call, tools off, over the turn's results and the decision's.
    expect(model.doStreamCalls).toHaveLength(1);
    expect(model.doStreamCalls[0].tools ?? []).toEqual([]);
    const prompt = JSON.stringify(model.doStreamCalls[0].prompt);
    expect(prompt).toContain("Pick the lock");
    expect(prompt).toContain("roll_test");
    expect(prompt).toContain("push_roll");
    expect(prompt).toContain(JSON.stringify(NARRATE_PROMPT).slice(1, -1));
    expect(narrationDeltas()).toBe("The pick slips, and the tumblers reset.");

    expect(frame).toMatchObject({
      turn: pending.turn,
      beatKind: "narration",
      narration: "The pick slips, and the tumblers reset.",
      playerInput: "Pick the lock",
      resolution: pending.beats.at(-1)!.resolution,
    });
    expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
    expect(beats.map((b) => b.id)).toEqual([paused.beats[0].id, frame.id]);
    expect(beats[0].id).toBe(`${frame.id}-b0`);
    expect(beats.every((b) => b.awaiting === undefined)).toBe(true);
    expect(beats.at(-1)).toEqual(frame);

    const world = stored().worldState;
    expect(world).not.toHaveProperty("pendingTurn");
    expect(world).toMatchObject({
      frameTurn: pending.turn,
      lastFrame: frame,
      frameHistory: [frame],
      turnBeats: { [pending.turn]: beats },
    });
    expect((world.frameHistory as GameFrame[]).filter((f) => f.turn === pending.turn)).toHaveLength(
      1
    );
  });

  it("commits nothing and keeps the turn paused when NARRATE fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    scriptedModel([roll("extreme"), {}]);
    await playTurn("Pick the lock");
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    scriptedModel([]);
    await expect(resumePendingTurn(stored(), pending)).rejects.toThrow();
    expect(PendingTurnSchema.parse(stored().worldState.pendingTurn)).toEqual(pending);
    expect(stored().worldState).not.toHaveProperty("frameHistory");
    vi.mocked(console.warn).mockRestore();
  });

  it("refuses to resume a turn that is no longer the paused one", async () => {
    scriptedModel([roll("extreme"), {}]);
    await playTurn("Pick the lock");
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    scriptedModel([{ text: "Too late." }]);
    await expect(
      resumePendingTurn(stored(), { ...pending, requestId: randomUUID() })
    ).rejects.toThrow(/no longer paused/);
    expect(stored().worldState).not.toHaveProperty("frameHistory");
  });

  it("refuses to narrate a STAKES pause, whose roll has not run", async () => {
    scriptedModel([roll("extreme"), {}]);
    await playTurn("Pick the lock");
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    const stakesConfirm = {
      kind: "stakes_confirm" as const,
      decisionId: "d-stakes",
      actorId: pending.awaiting.actorId,
      attempt: "Pick the lock",
      stakes: { position: "desperate" as const },
      traumaCertain: false,
    };
    const stakesPause = PendingTurnSchema.parse({
      turn: pending.turn,
      phase: "stakes",
      requestId: pending.requestId,
      awaiting: stakesConfirm,
      beats: [{ ...pending.beats[0], beatKind: "stakes", awaiting: stakesConfirm }],
      toolResults: [],
      held: { toolCallId: "call-held", toolName: "roll_test", input: {} },
    });

    scriptedModel([{ text: "Should not narrate." }]);
    await expect(resumePendingTurn(stored(), stakesPause)).rejects.toThrow(/paused at stakes/);
    expect(stored().worldState).not.toHaveProperty("frameHistory");
  });
});

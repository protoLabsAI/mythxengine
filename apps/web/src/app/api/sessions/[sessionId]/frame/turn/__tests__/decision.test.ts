/**
 * POST /frame/turn/decision (#863 Phase 1, S3b): a turn paused at DECIDE is
 * answered with push, resist or accept, then narrated and committed as one
 * turn. A stale or mismatched decision is a 409 that changes nothing; a
 * malformed body is a 400.
 *
 * Real SQLite, real shared tools, real request ledger, real frame projection
 * and history route — only the model is scripted.
 */
import { afterAll, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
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
import {
  attackTool,
  pushRollTool,
  resistConsequenceTool,
  rollInitiativeTool,
  rollTestTool,
  startCombatTool,
} from "@mythxengine/tools";
import { issueSessionToken, SESSION_COOKIE_NAME } from "@/lib/session-token";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-decision-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    model: undefined as unknown,
    publish: vi.fn(),
  };
});

vi.mock("@/lib/data-paths", () => ({ DATA_DIR: fixture.directory, DB_PATH: fixture.dbPath }));
vi.mock("@/lib/ai-provider", async () => {
  // BOOKKEEP (after NARRATE) goes to a silent model, off the scripted one.
  const { withBookkeepModel } = await import("@/server/frames/__tests__/helpers/bookkeep-model");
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
vi.mock("@/server/gm-turn/prompt-inputs", () => ({
  buildGMTurnPromptInputs: async () => ({}),
  formatTurnFacts: () => "",
}));
vi.mock("@/server/frames/scene-art", () => ({
  pictureArtAvailable: vi.fn(),
  requestPicture: vi.fn(),
}));
vi.mock("@/server/frames/schedule-memory", () => ({ scheduleFrameMemory: vi.fn() }));
vi.mock("@/server/eventBus", async (original) => ({
  ...(await original<typeof import("@/server/eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { createSqliteToolContext, getSessionManager, getFrameTurnRequestManager } =
  await import("@/lib/sqlite-tool-context");
const { dispatchSharedTool } = await import("@/lib/guarded-tool-dispatch");
const { runFrameTurn } = await import("@/server/frames/executor");
const { createLedgerToolExecutor } = await import("@/server/frames/request-ledger");
const { POST } = await import("../decision/route");
const { POST: postTurn } = await import("../route");
const { GET: getHistory } = await import("@/app/api/sessions/[sessionId]/frame/history/route");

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
  sessionId = `decision-${++counter}`;
  const session = createEmptySession(sessionId, "Decision fixture");
  // Fixed seed so the extreme roll fails the same way every run.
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

const roll = (): ScriptStep => ({
  call: {
    name: "roll_test",
    input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
  },
});
const loadCombat: ScriptStep = { call: { name: "load_skill", input: { name: "combat-runner" } } };
const harm = (): ScriptStep => ({
  call: { name: "damage_character", input: { sessionId, characterId: "hero", amount: 2 } },
});

/** Play one turn as POST /frame/turn does, with the DECIDE pause on. */
async function pauseTurn(script: ScriptStep[]) {
  scriptedModel(script);
  const ledger = getFrameTurnRequestManager();
  const requestId = randomUUID();
  const ownerToken = randomUUID();
  await ledger.register({ requestId, sessionId, inputHash: "hash", expectedTurn: 0, ownerToken });
  expect((await ledger.tryClaim(requestId, ownerToken)).kind).toBe("acquired");
  const result = await runFrameTurn(
    sessionId,
    { text: "Pick the lock" },
    {
      requestId,
      pauseForDecisions: true,
      executeTool: createLedgerToolExecutor(ledger, requestId, ownerToken),
      writeFence: { sessionId, operationId: requestId, ownerToken },
    }
  );
  await ledger.complete(requestId, ownerToken, result);
  return PendingTurnSchema.parse(stored().worldState.pendingTurn);
}

/** A desperate roll the player typed with no stakes: the STAKES gate holds it. */
const desperateRoll = (difficulty = "easy"): ScriptStep => ({
  call: {
    name: "roll_test",
    input: { sessionId, characterId: "hero", ability: "WIT", difficulty, position: "desperate" },
  },
});

/** Play one unstaked turn as POST /frame/turn does, pausing at STAKES. */
async function pauseAtStakes(script: ScriptStep[]) {
  scriptedModel(script);
  const ledger = getFrameTurnRequestManager();
  const requestId = randomUUID();
  const ownerToken = randomUUID();
  await ledger.register({ requestId, sessionId, inputHash: "hash", expectedTurn: 0, ownerToken });
  expect((await ledger.tryClaim(requestId, ownerToken)).kind).toBe("acquired");
  const result = await runFrameTurn(
    sessionId,
    { text: "Leap the chasm" },
    {
      requestId,
      pauseForDecisions: true,
      stakesConfirm: "desperate",
      staked: false,
      executeTool: createLedgerToolExecutor(ledger, requestId, ownerToken),
      writeFence: { sessionId, operationId: requestId, ownerToken },
    }
  );
  await ledger.complete(requestId, ownerToken, result);
  const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
  if (pending.phase !== "stakes") throw new Error("expected a STAKES pause");
  return pending;
}

/** This session's identity cookie — the turn routes refuse a request without it. */
async function sessionCookie(id: string): Promise<string> {
  const token = await issueSessionToken({
    sessionId: id,
    playerId: "player-1",
    isHost: true,
    role: "pc",
  });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

async function decide(body: unknown): Promise<Response> {
  return POST(
    new Request(`http://localhost/api/sessions/${sessionId}/frame/turn/decision`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: await sessionCookie(sessionId) },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ sessionId }) }
  );
}

async function history(): Promise<{ frames: GameFrame[]; beats: Record<string, GameFrame[]> }> {
  const response = await getHistory(
    new Request(`http://localhost/api/sessions/${sessionId}/frame/history`, {
      headers: { cookie: await sessionCookie(sessionId) },
    }),
    { params: Promise.resolve({ sessionId }) }
  );
  expect(response.status).toBe(200);
  return response.json();
}

function narratePrompt(model: MockLanguageModelV3): string {
  expect(model.doStreamCalls).toHaveLength(1);
  return JSON.stringify(model.doStreamCalls[0].prompt);
}

describe("POST /frame/turn/decision", () => {
  it("push: runs push_roll, commits the upgraded outcome beat and a narration beat, clears pendingTurn", async () => {
    const pending = await pauseTurn([roll(), {}]);
    expect(pending.awaiting.kind).toBe("push");
    const original = pending.beats.at(-1)!.resolution!;

    const model = scriptedModel([{ text: "Marlowe leans on the pick." }]);
    const response = await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "push",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const { frame, beats } = (await response.json()) as { frame: GameFrame; beats: GameFrame[] };
    expect(narratePrompt(model)).toContain("push_roll");

    expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
    const pushed = beats[0].resolution!;
    expect(pushed.pushed).toMatchObject({ stressCost: 2 });
    expect(pushed.pushAvailable).toBe(false);
    expect(pushed.roll.total).toBe(original.roll.total + pushed.pushed!.bonus);
    expect(pushed.roll.margin).toBe(original.roll.margin! + pushed.pushed!.bonus);
    expect(beats.every((b) => b.awaiting === undefined)).toBe(true);
    expect(frame).toMatchObject({ narration: "Marlowe leans on the pick.", turn: pending.turn });
    expect(frame.resolution).toEqual(pushed);

    const session = stored();
    expect(session.worldState).not.toHaveProperty("pendingTurn");
    expect(session.worldState.frameTurn).toBe(pending.turn);
    expect(session.characters.hero.stress?.current).toBe(2);
    expect(beats[0].party.find((m) => m.id === "hero")?.stress?.current).toBe(2);

    const { frames, beats: turnBeats } = await history();
    expect(frames).toHaveLength(1);
    expect(turnBeats[String(pending.turn)].map((b) => b.beatKind)).toEqual([
      "outcome",
      "narration",
    ]);
    expect(turnBeats[String(pending.turn)][0].resolution?.pushed).toEqual(pushed.pushed);
  });

  it("resist: runs resist_consequence on a resist offer and narrates", async () => {
    const pending = await pauseTurn([loadCombat, roll(), harm(), {}]);
    expect(pending.awaiting.kind).toBe("resist");

    const model = scriptedModel([{ text: "Marlowe rolls with the blow." }]);
    const response = await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "resist",
    });
    expect(response.status).toBe(200);
    const { frame, beats } = (await response.json()) as { frame: GameFrame; beats: GameFrame[] };
    expect(narratePrompt(model)).toContain("resist_consequence");
    expect(frame.narration).toBe("Marlowe rolls with the blow.");
    expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
    expect(beats[0].resolution?.resistable).toBeUndefined();

    const session = stored();
    expect(session.worldState).not.toHaveProperty("pendingTurn");
    expect(session.characters.hero.stress?.current).toBeGreaterThan(0);
  });

  it("push: the committed outcome beat lists the actor's current session conditions", async () => {
    const pending = await pauseTurn([roll(), {}]);
    const paused = pending.beats.at(-1)!.party.find((m) => m.id === "hero")!;
    expect(paused.conditions).toEqual([]);
    await getSessionManager().mutate(sessionId, (state) => {
      state.characters.hero.conditions = [
        {
          id: "winded",
          name: "Winded",
          description: "Short of breath",
          duration: "until_rest",
          effects: [],
          stackable: false,
        },
      ];
    });

    scriptedModel([{ text: "Marlowe gasps and leans on the pick." }]);
    const response = await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "push",
    });
    expect(response.status).toBe(200);
    const { beats } = (await response.json()) as { beats: GameFrame[] };
    expect(beats[0].party.find((m) => m.id === "hero")?.conditions).toEqual(["Winded"]);

    const { beats: turnBeats } = await history();
    expect(
      turnBeats[String(pending.turn)][0].party.find((m) => m.id === "hero")?.conditions
    ).toEqual(["Winded"]);
  });

  it("accept: narrates with no tool call and spends nothing", async () => {
    const pending = await pauseTurn([roll(), {}]);
    const { characters, rng } = stored();
    const before = characters.hero;

    const model = scriptedModel([{ text: "The pick snaps." }]);
    const response = await decide({
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "accept",
    });
    expect(response.status).toBe(200);
    const { beats } = (await response.json()) as { beats: GameFrame[] };
    const prompt = narratePrompt(model);
    expect(prompt).not.toContain("push_roll");
    expect(prompt).not.toContain("resist_consequence");
    expect(beats[0].resolution).toMatchObject({
      tier: pending.beats[0].resolution!.tier,
      pushAvailable: false,
    });
    expect(beats[0].resolution?.pushed).toBeUndefined();

    const session = stored();
    expect(session.worldState).not.toHaveProperty("pendingTurn");
    expect(session.characters.hero.stress).toEqual(before.stress);
    expect(session.rng).toEqual(rng);
  });

  it("replays a completed request instead of answering twice", async () => {
    const pending = await pauseTurn([roll(), {}]);
    scriptedModel([{ text: "Once." }]);
    const body = {
      requestId: randomUUID(),
      decisionId: pending.awaiting.decisionId,
      choice: "push",
    };
    const first = await decide(body);
    expect(first.status).toBe(200);
    const after = stored();

    const again = await decide(body);
    expect(again.status).toBe(200);
    expect(again.headers.get("x-frame-request-replayed")).toBe("true");
    expect(again.headers.get("Cache-Control")).toContain("no-store");
    expect(stored()).toEqual(after);
  });

  it("a reused requestId with a different body is a no-store 409 ledger error (#1365)", async () => {
    const pending = await pauseTurn([roll(), {}]);
    scriptedModel([{ text: "Once." }]);
    const requestId = randomUUID();
    const first = await decide({
      requestId,
      decisionId: pending.awaiting.decisionId,
      choice: "push",
    });
    expect(first.status).toBe(200);
    const after = stored();

    const conflict = await decide({
      requestId,
      decisionId: pending.awaiting.decisionId,
      choice: "accept",
    });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: "REQUEST_ID_CONFLICT" });
    expect(conflict.headers.get("Cache-Control")).toContain("no-store");
    expect(stored()).toEqual(after);
  });

  describe("a NARRATE failure after the decision's tool ran (#1040)", () => {
    /** Push, with NARRATE failing; then clear the recovery hold as a reviewer would. */
    async function pushWithFailedNarrate() {
      const pending = await pauseTurn([roll(), {}]);
      const push = vi.spyOn(pushRollTool, "handler");
      onTestFinished(() => push.mockRestore());
      const failedRequestId = randomUUID();
      // No scripted step: the model throws on the narration call.
      scriptedModel([]);
      const failed = await decide({
        requestId: failedRequestId,
        decisionId: pending.awaiting.decisionId,
        choice: "push",
      });
      expect(failed.status).toBe(500);
      expect(await failed.json()).toMatchObject({ code: "FRAME_RECOVERY_REQUIRED" });
      expect(push).toHaveBeenCalledTimes(1);

      const afterFailure = stored();
      const answered = PendingTurnSchema.parse(afterFailure.worldState.pendingTurn);
      expect(answered.answer).toMatchObject({
        choice: "push",
        toolResult: { toolName: "push_roll" },
      });
      expect(answered.beats.at(-1)!.resolution!.pushed).toMatchObject({ stressCost: 2 });
      expect(afterFailure.characters.hero.stress?.current).toBe(2);

      const { revision } = getDb(fixture.dbPath)
        .prepare("SELECT revision FROM sessions WHERE id = ?")
        .get(sessionId) as { revision: number };
      expect(
        await getFrameTurnRequestManager().resolveSessionRecovery({
          sessionId,
          recoveryId: failedRequestId,
          reviewToken: `session-revision:${revision}`,
          frameId: "",
          turn: 0,
        })
      ).toBe("resolved");
      push.mockClear();
      return { pending, push };
    }

    it("a new request for the same decision narrates over the stored push, spending nothing", async () => {
      const { pending, push } = await pushWithFailedNarrate();

      const model = scriptedModel([{ text: "Marlowe leans on the pick, at last." }]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "push",
      });
      expect(response.status).toBe(200);
      const { frame, beats } = (await response.json()) as { frame: GameFrame; beats: GameFrame[] };
      expect(push).not.toHaveBeenCalled();
      expect(narratePrompt(model)).toContain("push_roll");
      expect(frame.narration).toBe("Marlowe leans on the pick, at last.");
      expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
      expect(beats[0].resolution?.pushed).toMatchObject({ stressCost: 2 });

      const session = stored();
      expect(session.worldState).not.toHaveProperty("pendingTurn");
      expect(session.worldState.frameTurn).toBe(pending.turn);
      expect(session.characters.hero.stress?.current).toBe(2);
    });

    it("resist after the failed push is still a 409 that changes nothing", async () => {
      const { pending, push } = await pushWithFailedNarrate();
      const before = stored();

      const model = scriptedModel([]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "resist",
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_MISMATCH" });
      expect(push).not.toHaveBeenCalled();
      expect(model.doStreamCalls).toHaveLength(0);
      expect(stored()).toEqual(before);
    });

    it("a different choice for the answered decision is a 409 that changes nothing", async () => {
      const { pending, push } = await pushWithFailedNarrate();
      const before = stored();

      const model = scriptedModel([]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "accept",
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_MISMATCH" });
      expect(push).not.toHaveBeenCalled();
      expect(model.doStreamCalls).toHaveLength(0);
      expect(stored()).toEqual(before);
    });
  });

  describe("a NARRATE failure after an accept (#1053)", () => {
    /** Accept, with NARRATE failing; then clear the recovery hold as a reviewer would. */
    async function acceptWithFailedNarrate(script: ScriptStep[]) {
      const pending = await pauseTurn(script);
      const failedRequestId = randomUUID();
      // No scripted step: the model throws on the narration call.
      scriptedModel([]);
      const failed = await decide({
        requestId: failedRequestId,
        decisionId: pending.awaiting.decisionId,
        choice: "accept",
      });
      expect(failed.status).toBe(500);
      expect(await failed.json()).toMatchObject({ code: "FRAME_RECOVERY_REQUIRED" });

      const afterFailure = stored();
      const answered = PendingTurnSchema.parse(afterFailure.worldState.pendingTurn);
      expect(answered.answer).toEqual({ choice: "accept" });
      // Accept ran no tool: the paused beats keep their offer.
      expect(answered.beats).toEqual(pending.beats);

      const { revision } = getDb(fixture.dbPath)
        .prepare("SELECT revision FROM sessions WHERE id = ?")
        .get(sessionId) as { revision: number };
      expect(
        await getFrameTurnRequestManager().resolveSessionRecovery({
          sessionId,
          recoveryId: failedRequestId,
          reviewToken: `session-revision:${revision}`,
          frameId: "",
          turn: 0,
        })
      ).toBe("resolved");
      return { pending, before: afterFailure };
    }

    it("a new accept request resumes and commits, spending nothing", async () => {
      const { pending, before } = await acceptWithFailedNarrate([roll(), {}]);
      const push = vi.spyOn(pushRollTool, "handler");
      onTestFinished(() => push.mockRestore());

      const model = scriptedModel([{ text: "The pick snaps, at last." }]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "accept",
      });
      expect(response.status).toBe(200);
      const { frame, beats } = (await response.json()) as { frame: GameFrame; beats: GameFrame[] };
      expect(push).not.toHaveBeenCalled();
      expect(narratePrompt(model)).not.toContain("push_roll");
      expect(frame.narration).toBe("The pick snaps, at last.");
      expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
      expect(beats[0].resolution).toMatchObject({
        tier: pending.beats[0].resolution!.tier,
        pushAvailable: false,
      });
      expect(beats[0].resolution?.pushed).toBeUndefined();

      const session = stored();
      expect(session.worldState).not.toHaveProperty("pendingTurn");
      expect(session.worldState.frameTurn).toBe(pending.turn);
      expect(session.characters.hero.stress).toEqual(before.characters.hero.stress);
      expect(session.rng).toEqual(before.rng);
    });

    it("a push with a new request replaces the accept and runs push_roll", async () => {
      const { pending } = await acceptWithFailedNarrate([roll(), {}]);
      expect(pending.awaiting.kind).toBe("push");
      const original = pending.beats.at(-1)!.resolution!;
      const push = vi.spyOn(pushRollTool, "handler");
      onTestFinished(() => push.mockRestore());

      const model = scriptedModel([{ text: "Marlowe thinks better of it and leans in." }]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "push",
      });
      expect(response.status).toBe(200);
      const { frame, beats } = (await response.json()) as { frame: GameFrame; beats: GameFrame[] };
      expect(push).toHaveBeenCalledTimes(1);
      expect(narratePrompt(model)).toContain("push_roll");
      expect(frame.narration).toBe("Marlowe thinks better of it and leans in.");
      const pushed = beats[0].resolution!;
      expect(pushed.pushed).toMatchObject({ stressCost: 2 });
      expect(pushed.roll.total).toBe(original.roll.total + pushed.pushed!.bonus);

      const session = stored();
      expect(session.worldState).not.toHaveProperty("pendingTurn");
      expect(session.worldState.frameTurn).toBe(pending.turn);
      expect(session.characters.hero.stress?.current).toBe(2);
    });

    it("a resist with a new request replaces the accept and runs resist_consequence", async () => {
      const { pending, before } = await acceptWithFailedNarrate([loadCombat, roll(), harm(), {}]);
      expect(pending.awaiting.kind).toBe("resist");
      const damage = pending.beats.at(-1)!.resolution!.resistable?.damage;
      expect(damage).toBeGreaterThanOrEqual(1);
      const resist = vi.spyOn(resistConsequenceTool, "handler");
      onTestFinished(() => resist.mockRestore());

      const model = scriptedModel([{ text: "Marlowe rolls with the blow after all." }]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "resist",
      });
      expect(response.status).toBe(200);
      const { beats } = (await response.json()) as { beats: GameFrame[] };
      expect(narratePrompt(model)).toContain("resist_consequence");
      expect(beats[0].resolution?.resistable).toBeUndefined();

      const session = stored();
      expect(session.worldState).not.toHaveProperty("pendingTurn");
      expect(session.characters.hero.stress?.current).toBeGreaterThan(
        before.characters.hero.stress?.current ?? 0
      );
      // The stored accept kept the offer intact, so the resist still pays for
      // the harm RESOLVE already applied.
      expect(resist).toHaveBeenCalledTimes(1);
      expect(resist.mock.calls[0][0]).toMatchObject({
        damage: { amount: Math.round(damage!), alreadyApplied: true },
      });
    });
  });

  describe("roll on a STAKES pause (#577 S4)", () => {
    it("runs the held roll once, continues RESOLVE and commits stakes, outcome, narration", async () => {
      const pending = await pauseAtStakes([desperateRoll()]);
      expect(pending.awaiting.kind).toBe("stakes_confirm");
      expect(stored().worldState).not.toHaveProperty("frameTurn");
      const rolled = vi.spyOn(rollTestTool, "handler");
      onTestFinished(() => rolled.mockRestore());

      // The continued RESOLVE ends without a tool call; then NARRATE.
      const model = scriptedModel([{}, { text: "Marlowe clears the gap." }]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "roll",
      });
      expect(response.status).toBe(200);
      const { frame, beats } = (await response.json()) as { frame: GameFrame; beats: GameFrame[] };
      expect(rolled).toHaveBeenCalledTimes(1);
      // The continued RESOLVE reads the roll's record instead of rolling.
      expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain("roll_test");

      expect(beats.map((b) => b.beatKind)).toEqual(["stakes", "outcome", "narration"]);
      expect(beats.every((b) => b.awaiting === undefined)).toBe(true);
      expect(beats[1].resolution?.tier).toBeDefined();
      expect(frame).toMatchObject({ narration: "Marlowe clears the gap.", turn: pending.turn });

      const session = stored();
      expect(session.worldState).not.toHaveProperty("pendingTurn");
      expect(session.worldState.frameTurn).toBe(pending.turn);
      const { beats: turnBeats } = await history();
      expect(turnBeats[String(pending.turn)].map((b) => b.beatKind)).toEqual([
        "stakes",
        "outcome",
        "narration",
      ]);
    });

    it("rolls a held attack: Roll admits the combat-runner skill the turn loaded", async () => {
      // Combat is already running, so the turn's only tools before the
      // attack are read-only and the desperate attack is held.
      const setup = { ...createSqliteToolContext(), sessionId };
      await setup.sessions.mutate(sessionId, (session) => {
        session.characters.hero.equipment.weapons = ["Sword (1d6)"];
      });
      await dispatchSharedTool(
        startCombatTool,
        {
          sessionId,
          characterIds: ["hero"],
          enemies: [{ id: "bandit", name: "Bandit", attacks: ["Hook (1d6)"] }],
        },
        setup
      );
      await dispatchSharedTool(rollInitiativeTool, { sessionId }, setup);
      const pending = await pauseAtStakes([
        loadCombat,
        {
          call: {
            name: "attack",
            input: { sessionId, attackerId: "hero", defenderId: "bandit", position: "desperate" },
          },
        },
      ]);
      expect(pending.held.toolName).toBe("attack");
      const attacked = vi.spyOn(attackTool, "handler");
      onTestFinished(() => attacked.mockRestore());

      scriptedModel([{}, { text: "Marlowe swings." }]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "roll",
      });
      expect(response.status).toBe(200);
      const { beats } = (await response.json()) as { beats: GameFrame[] };
      expect(attacked).toHaveBeenCalledTimes(1);
      expect(beats.map((b) => b.beatKind)).toEqual(["stakes", "outcome", "narration"]);
      expect(stored().worldState).not.toHaveProperty("pendingTurn");
    });

    it("a retry after a failed continuation reuses the recorded roll and never rolls again", async () => {
      const pending = await pauseAtStakes([desperateRoll()]);
      const rolled = vi.spyOn(rollTestTool, "handler");
      onTestFinished(() => rolled.mockRestore());

      const failedRequestId = randomUUID();
      // No scripted step: the continued RESOLVE's model call throws.
      scriptedModel([]);
      const failed = await decide({
        requestId: failedRequestId,
        decisionId: pending.awaiting.decisionId,
        choice: "roll",
      });
      expect(failed.status).toBe(500);
      expect(await failed.json()).toMatchObject({ code: "FRAME_RECOVERY_REQUIRED" });
      expect(rolled).toHaveBeenCalledTimes(1);

      const afterFailure = stored();
      const answered = PendingTurnSchema.parse(afterFailure.worldState.pendingTurn);
      expect(answered.phase).toBe("stakes");
      expect(answered.answer).toMatchObject({
        choice: "roll",
        toolResult: {
          toolCallId: `stakes-${pending.awaiting.decisionId}`,
          toolName: "roll_test",
        },
      });
      expect(afterFailure.worldState).not.toHaveProperty("frameTurn");

      const { revision } = getDb(fixture.dbPath)
        .prepare("SELECT revision FROM sessions WHERE id = ?")
        .get(sessionId) as { revision: number };
      expect(
        await getFrameTurnRequestManager().resolveSessionRecovery({
          sessionId,
          recoveryId: failedRequestId,
          reviewToken: `session-revision:${revision}`,
          frameId: "",
          turn: 0,
        })
      ).toBe("resolved");
      rolled.mockClear();

      scriptedModel([{}, { text: "Marlowe clears the gap, at last." }]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "roll",
      });
      expect(response.status).toBe(200);
      const { frame, beats } = (await response.json()) as { frame: GameFrame; beats: GameFrame[] };
      expect(rolled).not.toHaveBeenCalled();
      expect(frame.narration).toBe("Marlowe clears the gap, at last.");
      expect(beats.map((b) => b.beatKind)).toEqual(["stakes", "outcome", "narration"]);
      // The outcome beat is the recorded roll's, not a fresh one.
      const recorded = answered.answer!.toolResult!.output as {
        result: { roll: { total: number } };
      };
      expect(beats[1].resolution?.roll.total).toBe(recorded.result.roll.total);
      // The RNG did not move again for the retry's roll.
      expect(stored().rng).toEqual(afterFailure.rng);

      const session = stored();
      expect(session.worldState).not.toHaveProperty("pendingTurn");
      expect(session.worldState.frameTurn).toBe(pending.turn);
    });

    it.each(["push", "resist", "accept"] as const)(
      "%s on a stakes pause is a 409 that changes nothing",
      async (choice) => {
        const pending = await pauseAtStakes([desperateRoll()]);
        const before = stored();
        const model = scriptedModel([]);
        const response = await decide({
          requestId: randomUUID(),
          decisionId: pending.awaiting.decisionId,
          choice,
        });
        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_MISMATCH" });
        expect(model.doStreamCalls).toHaveLength(0);
        expect(stored()).toEqual(before);
      }
    );

    it("roll on a push decision is a 409 FRAME_DECISION_MISMATCH that changes nothing", async () => {
      const pending = await pauseTurn([roll(), {}]);
      expect(pending.awaiting.kind).toBe("push");
      const before = stored();
      const rolled = vi.spyOn(rollTestTool, "handler");
      onTestFinished(() => rolled.mockRestore());
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "roll",
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_MISMATCH" });
      expect(rolled).not.toHaveBeenCalled();
      expect(stored()).toEqual(before);
    });
  });

  describe("409 leaves the session unchanged", () => {
    it("an unknown decisionId", async () => {
      await pauseTurn([roll(), {}]);
      const before = stored();
      const model = scriptedModel([]);
      const response = await decide({
        requestId: randomUUID(),
        decisionId: "not-the-decision",
        choice: "push",
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_STALE" });
      expect(model.doStreamCalls).toHaveLength(0);
      expect(stored()).toEqual(before);
    });

    it("an already-used decisionId", async () => {
      const pending = await pauseTurn([roll(), {}]);
      scriptedModel([{ text: "Done." }]);
      const first = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "accept",
      });
      expect(first.status).toBe(200);
      const before = stored();

      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "push",
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_STALE" });
      expect(stored()).toEqual(before);
    });

    it("a choice that does not match the offer (resist on a push offer)", async () => {
      const pending = await pauseTurn([roll(), {}]);
      expect(pending.awaiting.kind).toBe("push");
      const before = stored();
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "resist",
      });
      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "FRAME_DECISION_MISMATCH" });
      expect(stored()).toEqual(before);
    });

    it("push on a resist offer", async () => {
      const pending = await pauseTurn([loadCombat, roll(), harm(), {}]);
      expect(pending.awaiting.kind).toBe("resist");
      const before = stored();
      const response = await decide({
        requestId: randomUUID(),
        decisionId: pending.awaiting.decisionId,
        choice: "push",
      });
      expect(response.status).toBe(409);
      expect(stored()).toEqual(before);
    });

    it("no paused turn at all", async () => {
      const before = stored();
      const response = await decide({
        requestId: randomUUID(),
        decisionId: randomUUID(),
        choice: "accept",
      });
      expect(response.status).toBe(409);
      expect(stored()).toEqual(before);
    });
  });

  describe("400 on a malformed body", () => {
    it.each([
      ["missing choice", { requestId: randomUUID(), decisionId: "d" }],
      ["unknown choice", { requestId: randomUUID(), decisionId: "d", choice: "bargain" }],
      ["non-uuid requestId", { requestId: "r1", decisionId: "d", choice: "push" }],
      ["empty decisionId", { requestId: randomUUID(), decisionId: "", choice: "push" }],
      ["extra field", { requestId: randomUUID(), decisionId: "d", choice: "push", extra: 1 }],
    ])("%s", async (_label, body) => {
      await pauseTurn([roll(), {}]);
      const before = stored();
      const response = await decide(body);
      expect(response.status).toBe(400);
      expect(stored()).toEqual(before);
    });
  });

  it("404 for an unknown session", async () => {
    const response = await POST(
      new Request("http://localhost/api/sessions/nope/frame/turn/decision", {
        method: "POST",
        headers: { cookie: await sessionCookie("nope") },
        body: JSON.stringify({ requestId: randomUUID(), decisionId: "d", choice: "accept" }),
      }),
      { params: Promise.resolve({ sessionId: "nope" }) }
    );
    expect(response.status).toBe(404);
  });
});

describe("early 400/404 responses are never cached (#1300)", () => {
  const routes = [
    {
      name: "POST /frame/turn",
      post: postTurn,
      path: "frame/turn",
      validBody: () => ({ requestId: randomUUID(), text: "look around", expectedTurn: 0 }),
    },
    {
      name: "POST /frame/turn/decision",
      post: POST,
      path: "frame/turn/decision",
      validBody: () => ({ requestId: randomUUID(), decisionId: "d", choice: "accept" }),
    },
  ];

  async function send(
    post: (typeof routes)[number]["post"],
    path: string,
    id: string,
    body: unknown
  ): Promise<Response> {
    return post(
      new Request(`http://localhost/api/sessions/${id}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: await sessionCookie(id) },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ sessionId: id }) }
    );
  }

  it.each(routes)("$name: an invalid body is a no-store 400", async ({ post, path }) => {
    const response = await send(post, path, sessionId, { requestId: "not-a-uuid" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "Invalid request body" });
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it.each(routes)(
    "$name: a missing session is a no-store 404",
    async ({ post, path, validBody }) => {
      const response = await send(post, path, "nope", validBody());
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ error: "Session not found" });
      expect(response.headers.get("Cache-Control")).toContain("no-store");
    }
  );
});

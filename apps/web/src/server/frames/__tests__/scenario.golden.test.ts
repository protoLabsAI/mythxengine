/**
 * Frame-path scenario goldens (#708).
 *
 * The chat harness evaluates `/api/chat`. Normal play does not go
 * through `/api/chat` — it goes through `POST /api/sessions/:id/frame/turn`,
 * which calls `runFrameTurn`. #706 gave that path real executor fixtures
 * for single turns; this is the multi-turn seam, and it records what the
 * production loop actually produces rather than asserting a handful of
 * fields and calling the rest verified.
 *
 * Everything below the model is real: the SQLite database (a temp
 * directory this test owns and deletes), the shared tool registry, the
 * skill gates, SDK tool dispatch, frame projection, and persistence. Only
 * the model is synthetic, and the RNG seed is pinned, so the transcript
 * is deterministic. No credentials, no provider calls, no user data.
 *
 * A golden diff is not automatically a failure — it is the loop telling
 * you what your change did to a played turn. Read it, then update it
 * deliberately with `vitest -u` if the new behaviour is what you meant.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  type SessionState,
} from "@mythxengine/types";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";
import { rmSync } from "node:fs";
import {
  normalizeEvents,
  normalizeFrame,
  normalizeState,
  summarizeHistory,
  type TurnTranscript,
} from "./helpers/scenario.js";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-scenario-"));
  return {
    directory,
    dbPath: join(directory, "scenario.db"),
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

const { getSessionManager } = await import("../../../lib/sqlite-tool-context");
const { runFrameTurn } = await import("../executor");

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

/**
 * One model call: prose, a tool call, or both. Each beat's RESOLVE ends on
 * an empty step; the last step is the tool-free NARRATE call.
 */
interface Step {
  text?: string;
  call?: { name: string; input: Record<string, unknown> };
}

/** One player intent and the model steps it provokes. */
interface Beat {
  intent: string;
  steps: Step[];
}

const SESSION_ID = "frame-scenario";
/** Pinned so dice, and therefore the transcript, are reproducible. */
const RNG_SEED = 20260909;

/**
 * A scripted scenario, played end to end. The exploration beat is prose
 * only. The combat beat has to load a skill before the engine will let it
 * damage anyone, and retries after the refusal. The reward beat loads its
 * own skill and moves gold. The last beat assumes the previous beat's
 * skill is still loaded, and is refused. Between them they cover the
 * gate, a rejected-then-retried mutation, two kinds of persisted state
 * change, a mutation that correctly does nothing, and four frames of
 * history.
 */
const SCENARIO: Beat[] = [
  {
    intent: "Look around the ruined chapel",
    steps: [{}, { text: "Rain finds the holes in the roof. Something moves behind the altar." }],
  },
  {
    intent: "Attack the thing behind the altar",
    steps: [
      // Refused: the gate wants the skill first. The retry is the model
      // doing what the refusal told it to, which is the behaviour worth
      // pinning — not just the final gold value.
      { call: { name: "damage_character", input: { characterId: "hero", amount: 2 } } },
      { call: { name: "load_skill", input: { name: "combat-runner" } } },
      { call: { name: "damage_character", input: { characterId: "hero", amount: 2 } } },
      {},
      { text: "It catches you across the ribs before you drive it back." },
    ],
  },
  {
    intent: "Search the altar",
    steps: [
      { call: { name: "load_skill", input: { name: "engine-flows" } } },
      { call: { name: "modify_gold", input: { characterId: "hero", amount: 5 } } },
      {},
      { text: "Five coins, tarnished, beneath the altar stone." },
    ],
  },
  {
    // Skills do not survive the turn that loaded them: frame memory
    // replays prose, not skill bodies (#706). A model that assumes
    // otherwise gets refused, and the golden records the refusal rather
    // than letting a silent no-op look like a successful turn.
    intent: "Pocket another handful",
    steps: [
      { call: { name: "modify_gold", input: { characterId: "hero", amount: 5 } } },
      {},
      { text: "Your fingers find only grit. The altar has given what it will." },
    ],
  },
];

function scriptedModel(steps: Step[]): MockLanguageModelV3 {
  let index = 0;
  const model = new MockLanguageModelV3({
    doStream: async () => {
      const next = steps[index++];
      if (!next) throw new Error("Scenario asked the model for more steps than it scripted");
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
          toolCallId: `tool-${index}`,
          toolName: next.call.name,
          input: JSON.stringify({ sessionId: SESSION_ID, ...next.call.input }),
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

function stored(): SessionState {
  return JSON.parse(getSessionState(getDb(fixture.dbPath), SESSION_ID)!) as SessionState;
}

let transcript: TurnTranscript[];

beforeAll(async () => {
  const manager = getSessionManager();
  const seeded = createEmptySession(SESSION_ID, "Scenario fixture");
  // getOrCreate first so the manager owns the row, then save the seeded
  // character onto the state it handed back.
  await manager.getOrCreate(SESSION_ID, "Scenario fixture");
  const session = (await manager.get(SESSION_ID))!;
  session.rng = { seed: RNG_SEED, cursor: 0 };
  session.metadata.createdAt = seeded.metadata.createdAt;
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
  await manager.save(session);

  scriptedModel(SCENARIO.flatMap((beat) => beat.steps));

  transcript = [];
  for (const [index, beat] of SCENARIO.entries()) {
    fixture.publish.mockClear();
    const { frame } = await runFrameTurn(SESSION_ID, { text: beat.intent });
    const state = stored();
    transcript.push({
      turn: index + 1,
      intent: beat.intent,
      frame: normalizeFrame(frame, SESSION_ID),
      state: normalizeState(state, SESSION_ID),
      history: summarizeHistory(state),
      events: normalizeEvents(
        fixture.publish.mock.calls as Array<[string, { type: string; payload?: unknown }]>,
        SESSION_ID
      ),
    });
  }
});

afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

describe("frame-path scenario, played through the production executor", () => {
  it("matches the recorded transcript", async () => {
    await expect(JSON.stringify(transcript, null, 2)).toMatchFileSnapshot(
      "./__goldens__/ruined-chapel.json"
    );
  });

  // A few load-bearing facts asserted directly, so a careless `vitest -u`
  // cannot quietly bless a broken loop.
  it("persisted every tool mutation the scenario made", () => {
    const hero = stored().characters.hero;
    expect(hero.hp.current).toBe(5);
    // 10 + 5 from the beat that loaded its skill, and nothing from the
    // beat that did not.
    expect(hero.inventory?.gold).toBe(15);
  });

  it("refused the mutation whose turn had not loaded its skill", () => {
    const refused = transcript[3].events as Array<{ type: string }>;
    expect(refused.map((event) => event.type)).not.toContain("CHARACTER_UPDATED");
  });

  it("kept one history entry per played beat, in order", () => {
    expect(summarizeHistory(stored()).map((line) => line.slice(0, 1))).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
  });

  it("advanced the frame counter once per turn", () => {
    expect((stored().worldState as { frameTurn?: number }).frameTurn).toBe(SCENARIO.length);
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  PendingTurnSchema,
  type GameFrame,
  type SessionState,
} from "@mythxengine/types";
import { seedPlayers } from "./helpers/players";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";
import { rmSync } from "node:fs";
import type { HostGMTurnPort, HostGMTurnRequest, HostGMTurnStep } from "../../gm-turn/host-turn";
import { BOOKKEEPING_TOOLS } from "../../gm-turn/bookkeep";
import type { RevealLeadOutput } from "@mythxengine/tools";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-executor-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    model: undefined as unknown,
    // NARRATE's model when a test gives it its own; otherwise every role
    // shares `model`.
    narrateModel: undefined as unknown,
    // BOOKKEEP's model when a test scripts it; otherwise BOOKKEEP gets a
    // silent model and never touches the scripted ones.
    bookkeepModel: undefined as unknown,
    modelRoles: [] as Array<string | undefined>,
    // What getModel throws when set: a missing model credential.
    modelError: undefined as Error | undefined,
    publish: vi.fn(),
    endSpan: vi.fn(),
    attributes: vi.fn(),
    onSessionStart: vi.fn(),
  };
});

// Every storage entry point, including projection, uses this owned fixture DB.
// Keep real SQLite, shared tools, gates, SDK dispatch, and frame projection.
vi.mock("../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
vi.mock("../../../lib/ai-provider", async () => {
  const { withBookkeepModel } = await import("./helpers/bookkeep-model");
  return {
    getModel: (_id: string | undefined, role?: string) => {
      fixture.modelRoles.push(role);
      if (fixture.modelError) throw fixture.modelError;
      const model = (
        role === "gm-narrator" && fixture.narrateModel ? fixture.narrateModel : fixture.model
      ) as MockLanguageModelV3;
      return withBookkeepModel(model, fixture.bookkeepModel as MockLanguageModelV3 | undefined);
    },
  };
});
vi.mock("@mythxengine/agents/system-prompt", () => ({
  // The turn-1 framing context renders into the dynamic half, so a test can
  // read it off the provider prompt; every other turn gets the empty one.
  buildSystemPromptParts: async ({ framingContext }: { framingContext?: unknown }) => ({
    staticPart: "Fixture GM",
    dynamicPart: framingContext ? `Opening framing: ${JSON.stringify(framingContext)}` : "",
  }),
}));
// Real everywhere else; a test that sets a worldPackId scripts the hook.
vi.mock("../../../lib/lifecycle/on-session-start", async (original) => ({
  ...(await original<typeof import("../../../lib/lifecycle/on-session-start")>()),
  runOnSessionStart: fixture.onSessionStart,
}));
vi.mock("@mythxengine/agents", () => ({
  startChatTurnSpan: () => ({
    span: { setAttributes: fixture.attributes },
    runInContext: <T>(fn: () => T): T => fn(),
  }),
  endChatTurnSpan: fixture.endSpan,
  startChildSpan: () => ({ setAttribute: vi.fn() }),
  endChildSpan: vi.fn(),
  setActiveSpanAttributes: vi.fn(),
  setSpanIO: vi.fn(),
  setTraceIO: vi.fn(),
}));
vi.mock("../../gm-turn/prompt-inputs", () => ({
  buildGMTurnPromptInputs: async () => ({}),
  // A sentinel so the test can see which system half the facts ride in.
  formatTurnFacts: () => "## CURRENT TURN FACTS (fixture)",
}));
vi.mock("../scene-art", () => ({ requestSceneArt: vi.fn(), prefetchSceneArt: vi.fn() }));
vi.mock("../../eventBus", async (original) => ({
  ...(await original<typeof import("../../eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { getSessionManager, getWorldPackManager, createSqliteToolContext } =
  await import("../../../lib/sqlite-tool-context");
const { runFrameTurn, resumePendingTurn } = await import("../executor");
const { requestSceneArt, prefetchSceneArt } = await import("../scene-art");
const { projectGameFrame } = await import("../project");
const { endCombatTool, startSituationClockTool, revealClockTool, generateSceneImageTool } =
  await import("@mythxengine/tools");
const { isFrameBeatCommittedPayload, isFrameStakesBeatPayload } = await import("../stream-events");
const { silentModel } = await import("./helpers/bookkeep-model");

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;
type ScriptStep = {
  text?: string;
  call?: { name: string; input: Record<string, unknown> };
  error?: Error;
  finishReason?: "stop" | "length";
};

/** A model that plays `script`, one entry per provider call; touches no fixture slot. */
function buildScriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  let step = 0;
  return new MockLanguageModelV3({
    doStream: async () => {
      const next = script[step++];
      if (!next) throw new Error("Unexpected extra model step");
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      // Text streams before an error, so a step can fail mid-prose.
      if (next.text) {
        parts.push(
          { type: "text-start", id: "text" },
          { type: "text-delta", id: "text", delta: next.text },
          { type: "text-end", id: "text" }
        );
      }
      if (next.error) {
        parts.push({ type: "error", error: next.error });
      } else {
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
            unified: next.call ? "tool-calls" : (next.finishReason ?? "stop"),
            raw: next.call ? "tool_calls" : (next.finishReason ?? "stop"),
          },
          usage: {
            inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 5, text: 5, reasoning: 0 },
          },
        });
      }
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
}

/** The scripted GM model every role shares unless a test splits one off. */
function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  const model = buildScriptedModel(script);
  fixture.model = model;
  return model;
}

/** A scripted model for NARRATE alone, served for the gm-narrator role. */
function scriptedNarrateModel(script: ScriptStep[]): MockLanguageModelV3 {
  const narrate = buildScriptedModel(script);
  fixture.narrateModel = narrate;
  return narrate;
}

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  fixture.narrateModel = undefined;
  fixture.modelError = undefined;
  fixture.bookkeepModel = undefined;
  fixture.modelRoles = [];
  sessionId = `executor-${++counter}`;
  const session = createEmptySession(sessionId, "Executor fixture");
  // Fixed seed: createEmptySession seeds from Date.now(), which made the
  // "failed extreme roll" tests flake on a natural 20 (#999).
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

function finished() {
  return fixture.publish.mock.calls
    .map(([, event]) => event)
    .filter((event) => event.type === "CHAT_TURN_FINISHED");
}

function frameTemplate(turn: number) {
  return {
    id: `frame-${turn}-fixture`,
    sessionId,
    turn,
    sceneType: "exploration" as const,
    location: null,
    image: { url: null, status: "none" as const },
    narration: `Beat ${turn}.`,
    playerInput: `Intent ${turn}`,
    party: [],
    clocks: [],
    actions: [],
    allowFreeText: true,
    hints: [],
  };
}

function providerToolNames(model: MockLanguageModelV3, step: number): string[] {
  return model.doStreamCalls[step]?.tools?.map((tool) => tool.name) ?? [];
}

describe("runFrameTurn in a world without the FitD layer (#815)", () => {
  // The gated stress-spend tools, all offered in exploration by default
  // (flashback backs the frame's flashback chip, #893).
  const STRESS_SPEND = ["push_roll", "resist_consequence", "flashback"];

  it("offers the stress-spend tools by default", async () => {
    const model = scriptedModel([{}, { text: "Nothing stirs." }]);
    await runFrameTurn(sessionId, { text: "Wait" });
    expect(providerToolNames(model, 0)).toEqual(expect.arrayContaining(STRESS_SPEND));
  });

  it("registers none of them, and asks for test-only stakes", async () => {
    // The world's own rules block, reached through the session's pack:
    // what the web resolves now that #779 is closed, rather than a
    // stand-in for a getRules the context no longer takes
    const session = (await getSessionManager().get(sessionId))!;
    session.worldPackId = `no-fitd-${sessionId}`;
    await getWorldPackManager().save(session.worldPackId, {
      meta: { name: "No FitD" },
      rules: { mechanics: { fitd: { positionEffect: false, stressSpends: false } } },
    });
    await getSessionManager().save(session);
    const model = scriptedModel([{}, { text: "Nothing stirs." }]);
    const bookkeep = silentModel();
    fixture.bookkeepModel = bookkeep;
    await runFrameTurn(sessionId, { text: "Wait" });

    const names = providerToolNames(model, 0);
    expect(names).toContain("roll_test");
    for (const tool of STRESS_SPEND) expect(names).not.toContain(tool);
    // The stakes guidance rides with suggest_actions, in BOOKKEEP's prompt.
    const prompt = JSON.stringify(bookkeep.doStreamCalls[0]?.prompt);
    expect(prompt).toContain("This world has no position or effect");
    expect(prompt).not.toContain("Attach `stakes` (position + effect)");
  });
});

describe("runFrameTurn with the real SDK, tools, and persisted projection", () => {
  function loadFlows(): ScriptStep {
    return { call: { name: "load_skill", input: { name: "engine-flows" } } };
  }

  function loadCombat(): ScriptStep {
    return { call: { name: "load_skill", input: { name: "combat-runner" } } };
  }

  function startCombat(): ScriptStep {
    return {
      call: {
        name: "start_combat",
        input: { sessionId, characterIds: ["hero"], enemies: [{ id: "bandit", name: "Bandit" }] },
      },
    };
  }

  function sceneCall(scene: string): ScriptStep {
    if (scene === "dialogue") {
      return {
        call: {
          name: "start_dialogue",
          input: { sessionId, npcId: "merchant", greeting: "Hello", responses: ["Trade"] },
        },
      };
    }
    if (scene === "shop") {
      return {
        call: {
          name: "browse_shop",
          input: { sessionId, characterId: "hero", shopName: "Supplies" },
        },
      };
    }
    return { call: { name: "take_rest", input: { sessionId, restType: "short" } } };
  }

  it("preserves a real shop item's identity through a purchase and SQLite inventory", async () => {
    const session = (await getSessionManager().get(sessionId))!;
    session.worldPackId = `shop-${sessionId}`;
    await getWorldPackManager().save(session.worldPackId, {
      meta: { name: "Supplies" },
      npcs: { merchant: { id: "merchant", name: "Trader" } },
      items: { rope: { id: "hemp-rope", name: "Rope", value: 5, kind: "misc" } },
    });
    await getSessionManager().save(session);
    scriptedModel([
      loadFlows(),
      {
        call: { name: "browse_shop", input: { sessionId, characterId: "hero", npcId: "merchant" } },
      },
      {},
      { text: "The trader displays a coil of rope." },
    ]);
    const { frame } = await runFrameTurn(sessionId, { text: "Browse wares" });
    expect(frame.sceneType).toBe("shop");
    const item = frame.shop!.items[0];
    expect(item.id).toBe("hemp-rope");
    expect((await projectGameFrame(sessionId))?.shop?.items[0].id).toBe("hemp-rope");

    const model = scriptedModel([
      loadFlows(),
      {
        call: {
          name: "buy_item",
          input: {
            sessionId,
            characterId: "hero",
            itemId: item.id,
            itemName: item.name,
            price: item.price,
          },
        },
      },
      {},
      { text: "You buy the rope." },
    ]);
    // This is the frame page's selected-item intent format (covered by page.test.tsx).
    await runFrameTurn(sessionId, { text: `Buy (item: ${item.name} [${item.id}])` });
    expect(JSON.stringify(model.doStreamCalls[0].prompt)).toContain("Buy (item: Rope [hemp-rope])");
    expect(stored().characters.hero.inventory?.gold).toBe(5);
    expect(stored().characters.hero.inventory?.items).toEqual([
      expect.objectContaining({ templateId: "hemp-rope", name: "Rope" }),
    ]);
  });

  it.each(
    ["dialogue", "shop", "rest"].flatMap((scene) => [
      { scene, combatFirst: false },
      { scene, combatFirst: true },
    ])
  )(
    "keeps combat targetable with $scene (combatFirst=$combatFirst)",
    async ({ scene, combatFirst }) => {
      const calls = combatFirst
        ? [startCombat(), sceneCall(scene)]
        : [sceneCall(scene), startCombat()];
      const model = scriptedModel([
        loadFlows(),
        loadCombat(),
        ...calls,
        {},
        { text: "The bandit attacks." },
      ]);
      const { frame } = await runFrameTurn(sessionId, { text: "Continue" });
      expect(stored().combat?.active).toBe(true);
      expect(frame.sceneType).toBe("combat");
      expect(frame.combat?.enemies).toEqual([expect.objectContaining({ id: "bandit" })]);
      expect(frame.actions.length).toBeGreaterThan(0);
      expect(frame.dialogue).toBeUndefined();
      expect(frame.shop).toBeUndefined();
      expect(frame.rest).toBeUndefined();
      expect((await projectGameFrame(sessionId))?.sceneType).toBe("combat");
      // By the last step combat is active, so resolveActiveToolNames (recomputed
      // per step from session.combat, #907 L2) serves the combat hot set — the
      // combat core is reachable. The scene opener still executes when scripted
      // (ai@6 dispatches any registered tool, not just the advertised subset),
      // but persisted combat wins the frame regardless.
      // The last call is the tool-free NARRATE, so read the last RESOLVE step.
      expect(providerToolNames(model, model.doStreamCalls.length - 2)).toContain("attack");
    }
  );

  it.each([
    ["dialogue", "shop"],
    ["shop", "dialogue"],
    ["rest", "shop"],
    ["shop", "rest"],
  ])("shows the last successful noncombat scene: %s then %s", async (first, last) => {
    scriptedModel([loadFlows(), sceneCall(first), sceneCall(last), {}, { text: "You continue." }]);
    const { frame } = await runFrameTurn(sessionId, { text: "Continue" });
    expect(frame.sceneType).toBe(last);
    expect(frame[first as "dialogue" | "shop" | "rest"]).toBeUndefined();
  });

  it.each([undefined, "dialogue", "shop", "rest"])(
    "ends combat coherently before %s",
    async (next) => {
      scriptedModel([loadCombat(), startCombat(), {}, { text: "The bandit attacks." }]);
      await runFrameTurn(sessionId, { text: "Fight" });
      scriptedModel([
        loadFlows(),
        loadCombat(),
        { call: { name: "end_combat", input: { sessionId, outcome: "victory" } } },
        {},
        { text: "The fight is over." },
      ]);
      const { frame } = await runFrameTurn(sessionId, { text: "Resolve the encounter" });
      expect(stored().combat).toBeNull();
      expect(frame.sceneType).toBe("exploration");
      expect(frame.combat).toBeUndefined();
      expect((await projectGameFrame(sessionId))?.sceneType).toBe("exploration");
      if (next) {
        scriptedModel([loadFlows(), sceneCall(next), {}, { text: "You continue." }]);
        const { frame: following } = await runFrameTurn(sessionId, { text: "Continue" });
        expect(following.sceneType).toBe(next);
        expect(following.combat).toBeUndefined();
        expect((await projectGameFrame(sessionId))?.sceneType).toBe(next);
      }
    }
  );

  it("does not restore a stale combat band after combat ends outside the frame turn", async () => {
    scriptedModel([loadCombat(), startCombat(), {}, { text: "The bandit attacks." }]);
    const { frame } = await runFrameTurn(sessionId, { text: "Fight" });
    await endCombatTool.handler({ sessionId, outcome: "fled" }, createSqliteToolContext());
    const refreshed = await projectGameFrame(sessionId);
    expect(refreshed?.id).toBe(frame.id);
    expect(refreshed?.sceneType).toBe("exploration");
    expect(refreshed?.combat).toBeUndefined();
    expect(refreshed?.actions).toEqual([]);
  });

  it("runs a host-supplied turn port through prompt, events, projection, and persistence", async () => {
    let request: HostGMTurnRequest | undefined;
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run(received) {
        request = received;
        received.stream.delta("A brass hatch opens in the floor.");
        received.stream.flush();
        return {
          narration: "A brass hatch opens in the floor.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: ["start_dialogue", "suggest_actions"],
          steps: [
            {
              text: "A brass hatch opens in the floor.",
              toolCalls: [
                { toolCallId: "dialogue-1", toolName: "start_dialogue" },
                { toolCallId: "actions-1", toolName: "suggest_actions" },
              ],
              toolResults: [
                {
                  toolCallId: "dialogue-1",
                  toolName: "start_dialogue",
                  output: {
                    npcId: "keeper",
                    npcName: "The Keeper",
                    greeting: "Mind the last step.",
                    responses: ["Who are you?"],
                  },
                },
                {
                  toolCallId: "actions-1",
                  toolName: "suggest_actions",
                  output: {
                    actions: [
                      {
                        id: "descend",
                        label: "Descend",
                        kind: "custom",
                        disabled: false,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        };
      },
    };

    const abort = new AbortController();
    const executeTool = vi.fn();
    const { frame } = await runFrameTurn(
      sessionId,
      { text: "Open the hatch" },
      { turnPort, signal: abort.signal, executeTool }
    );

    // The frame-turn instructions live in the session-stable (cached) half.
    expect(request?.system.stable).toContain("## FRAME TURN MODE");
    // The actor sheet + location facts change every turn (#1291 S2): they
    // ride in the per-turn half, never the block cached across turns.
    expect(request?.system.perTurn).toContain("## CURRENT TURN FACTS (fixture)");
    expect(request?.system.stable).not.toContain("CURRENT TURN FACTS");
    expect(request?.messages.at(-1)).toEqual({ role: "user", content: "Open the hatch" });
    expect(request?.tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["start_dialogue", "suggest_actions", "load_skill"])
    );
    expect(request?.toolContext.sessionId).toBe(sessionId);
    expect(request?.toolContext.abortSignal).toBe(abort.signal);
    expect(request?.signal).toBe(abort.signal);
    // The port gets a wrapper (it publishes live outcome beats) that
    // delegates every call to the host-supplied executor unchanged.
    const call = {
      toolCallId: "dialogue-1",
      tool: request!.tools.find((tool) => tool.name === "start_dialogue")!,
      input: {},
      execute: vi.fn(),
    };
    executeTool.mockResolvedValueOnce({ delegated: true });
    await expect(request?.executeTool?.(call)).resolves.toEqual({ delegated: true });
    expect(executeTool).toHaveBeenCalledWith(call);
    expect(call.execute).not.toHaveBeenCalled();
    expect(frame).toMatchObject({
      sceneType: "dialogue",
      narration: "A brass hatch opens in the floor.",
      dialogue: { npcId: "keeper", text: "Mind the last step." },
      actions: [{ id: "descend", label: "Descend" }],
    });
    expect(stored().worldState).toMatchObject({ frameTurn: 1, lastFrame: frame });
    expect(finished()[0].payload).toMatchObject({
      outcome: "ok",
      finishReason: "stop",
      toolsUsed: ["start_dialogue", "suggest_actions"],
    });
  });

  it("exposes the inventory reward flow through the production registry", async () => {
    const reward = { name: "modify_gold", input: { sessionId, characterId: "hero", amount: 5 } };
    const model = scriptedModel([
      { call: reward },
      { call: { name: "load_skill", input: { name: "engine-flows" } } },
      { call: reward },
      {},
      { text: "You collect five coins." },
    ]);
    await runFrameTurn(sessionId, { text: "Collect the reward" });
    expect(stored().characters.hero.inventory?.gold).toBe(15);
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(
      "Load the `engine-flows` skill first"
    );
  });

  it("never streams a step's text until that step is known to be prose", async () => {
    // The leak that matters: the model reasons about the lookups it is
    // about to make, and that reasoning names things players must not
    // know. Text arrives before the tool calls that classify the step, so
    // streaming as it arrived always put it on screen first.
    scriptedModel([
      {
        text: "Let me check the hidden doom clock before I decide what the player sees.",
        call: { name: "load_skill", input: { name: "engine-flows" } },
      },
      {},
      { text: "The bell in the drowned chapel tolls once, though no one is pulling it." },
    ]);

    await runFrameTurn(sessionId, { text: "Listen" }, { requestId: "request-listen" });

    const streamed = fixture.publish.mock.calls
      .map(([, event]) => event)
      .filter((event) => event.type === "FRAME_NARRATION_DELTA")
      .map((event) => (event.payload as { delta: string }).delta)
      .join("");

    expect(streamed).not.toMatch(/hidden doom clock|Let me check/i);
    expect(streamed).toContain("The bell in the drowned chapel tolls once");
    const correlated = fixture.publish.mock.calls
      .map(([, event]) => event)
      .filter(
        (event) => event.type.startsWith("FRAME_") && event.type !== "FRAME_IMAGE_UNAVAILABLE"
      );
    expect(correlated).not.toHaveLength(0);
    expect(correlated.every((event) => event.payload.requestId === "request-listen")).toBe(true);
  });

  it("keeps the model's tool-call preamble out of the narration", async () => {
    // The model narrates what it is about to look up before it looks it
    // up. That text used to be joined into the narration and shown as the
    // GM's own prose — worst on the opening frame of a new game, which
    // needs the most lookups.
    scriptedModel([
      {
        text: "Let me look up the opening scene location to frame this properly.",
        call: { name: "load_skill", input: { name: "engine-flows" } },
      },
      {},
      { text: "Rain finds the holes in the roof." },
    ]);

    const { frame } = await runFrameTurn(sessionId, { text: "Look around" });

    expect(frame.narration).toBe("Rain finds the holes in the roof.");
    expect(frame.narration).not.toContain("Let me look up");
  });

  it("drops every preamble across a multi-lookup turn, not just the first", async () => {
    // The opening beat of a new game makes several lookups in a row, each
    // one preceded by the model saying what it is about to do. All of that
    // is working-out; only the closing prose is the beat.
    scriptedModel([
      {
        text: "First let me check the location.",
        call: { name: "load_skill", input: { name: "engine-flows" } },
      },
      {
        text: "Now the character sheet.",
        call: { name: "modify_gold", input: { characterId: "hero", amount: 0 } },
      },
      {},
      { text: "Salt wind off the harbor, and the gulls have gone quiet." },
    ]);

    const { frame } = await runFrameTurn(sessionId, { text: "Begin" });

    expect(frame.narration).toBe("Salt wind off the harbor, and the gulls have gone quiet.");
    expect(frame.narration).not.toMatch(/let me|Now the/i);
  });

  it("requires a skill before mutation, then saves the complete frame and history", async () => {
    const damage = {
      name: "damage_character",
      input: { sessionId: "wrong", characterId: "hero", amount: 2 },
    };
    const model = scriptedModel([
      { call: damage },
      { call: { name: "load_skill", input: { name: "combat-runner" } } },
      { call: damage },
      {},
      { text: "You take two damage from the trap." },
    ]);
    const { frame } = await runFrameTurn(sessionId, { text: "Cross the trap" });
    expect(stored().characters.hero.hp.current).toBe(5);
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(
      "Load the `combat-runner` skill first"
    );
    expect(frame).toMatchObject({
      sessionId,
      turn: 1,
      narration: "You take two damage from the trap.",
      playerInput: "Cross the trap",
    });
    expect(stored().worldState).toMatchObject({
      frameTurn: 1,
      lastFrame: frame,
      frameHistory: [frame],
    });
    expect(finished()).toHaveLength(1);
    expect(finished()[0].payload).toMatchObject({
      outcome: "ok",
      finishReason: "stop",
      stepCount: 4,
      toolsUsed: ["damage_character", "load_skill", "damage_character"],
    });
  });

  it("recomputes the phase each step: start_combat reaches the combat core, same-phase steps are byte-identical", async () => {
    // The turn starts in exploration (no active combat). resolveActiveToolNames
    // recomputes from session.combat BEFORE every step (#907 L2): while the
    // phase is unchanged the advertised list is byte-identical (same names, same
    // order) so the Anthropic tool-prefix cache holds; a mid-turn start_combat
    // flips the phase to combat and the combat core (roll_initiative → attack →
    // end_combat) becomes reachable on the NEXT step — the frame GM prompt
    // drives that whole sequence inside ONE turn.
    // The turn advertises AND dispatches attack at step 3 (it is in the combat
    // hot set once start_combat flips the flag). Whether the attack's own domain
    // math lands is beside the point here — this guards the tool SURFACE: the
    // call is reachable mid-turn and recorded in toolsUsed.
    const model = scriptedModel([
      loadCombat(), // step 0 — exploration (combat not yet active)
      startCombat(), // step 1 — exploration (the flag flips only after this commits)
      { call: { name: "roll_initiative", input: { sessionId } } }, // step 2 — combat
      { call: { name: "attack", input: { sessionId, attackerId: "hero", defenderId: "bandit" } } }, // step 3 — combat
      { call: { name: "end_combat", input: { sessionId, outcome: "victory" } } }, // step 4 — combat (flips back off)
      {}, // step 5 — exploration again; RESOLVE ends
      { text: "The dust settles over the fallen raider." }, // NARRATE
    ]);

    const { frame } = await runFrameTurn(sessionId, { text: "Face the raider" });

    const perStep = [0, 1, 2, 3, 4, 5].map((step) => providerToolNames(model, step));

    // Steps 0 and 1 are both exploration (start_combat flips the flag only after
    // step 1 commits), so their advertised lists are byte-identical — and they
    // carry the scene openers, not the combat core.
    expect(perStep[1]).toEqual(perStep[0]);
    expect(perStep[0]).toEqual(
      expect.arrayContaining(["start_combat", "browse_shop", "take_rest", "set_party_location"])
    );
    expect(perStep[0]).not.toContain("attack");
    expect(perStep[0]).not.toContain("roll_initiative");

    // Steps 2–4 are all combat — same phase, so byte-identical step to step —
    // and they carry the combat core the GM drives after start_combat flips on.
    expect(perStep[2]).toEqual(perStep[3]);
    expect(perStep[3]).toEqual(perStep[4]);
    expect(perStep[2]).toEqual(
      expect.arrayContaining([
        "roll_initiative",
        "attack",
        "apply_damage",
        "next_turn",
        "end_combat",
        "get_combat_state",
      ])
    );
    expect(perStep[2]).not.toContain("browse_shop");

    // end_combat flipped combat back off, so the final (narration) step is
    // exploration again — identical to the opening exploration list.
    expect(perStep[5]).toEqual(perStep[0]);

    // World-gen never leaks into any gameplay step.
    for (const names of perStep) expect(names).not.toContain("generate_world_images");

    // The combat core actually ran this turn, and combat ended coherently.
    expect(stored().combat).toBeNull();
    expect(frame.narration).toBe("The dust settles over the fallen raider.");
    expect(finished()[0].payload).toMatchObject({
      outcome: "ok",
      finishReason: "stop",
      toolsUsed: expect.arrayContaining([
        "load_skill",
        "start_combat",
        "roll_initiative",
        "attack",
        "end_combat",
      ]),
    });
  });

  it("keeps a mid-turn transition committed and reports the real failure", async () => {
    const model = scriptedModel([
      { call: { name: "load_skill", input: { name: "combat-runner" } } },
      {
        call: {
          name: "start_combat",
          input: {
            sessionId: "untrusted",
            characterIds: ["hero"],
            enemies: [{ id: "sentinel", name: "Sentinel", hp: 5, attacks: [] }],
          },
        },
      },
      { error: new Error("Synthetic post-transition failure") },
    ]);

    await expect(runFrameTurn(sessionId, { text: "Face the sentinel" })).rejects.toThrow(
      "Synthetic post-transition failure"
    );

    // start_combat committed (combat is active), so the step AFTER the
    // transition re-derives the phase from session.combat and serves the combat
    // hot set — the combat core is reachable and the exploration scene openers
    // are gone (the per-step recompute that #907 L2 keys on the current phase).
    expect(providerToolNames(model, 2)).toEqual(
      expect.arrayContaining(["start_combat", "attack", "end_combat", "get_combat_state"])
    );
    expect(providerToolNames(model, 2)).not.toContain("browse_shop");
    expect(stored().combat).toMatchObject({ active: true });
    expect(stored().worldState).not.toHaveProperty("lastFrame");
    expect(finished()[0].payload).toMatchObject({ outcome: "error", finishReason: "error" });
  });

  it("keeps cap metadata and NARRATE prose when combat starts on the last step", async () => {
    const rolls = Array.from({ length: 10 }, () => ({
      call: { name: "roll_dice", input: { sessionId: "untrusted", expression: "1d6" } },
    }));
    const model = scriptedModel([
      { call: { name: "load_skill", input: { name: "combat-runner" } } },
      ...rolls,
      {
        call: {
          name: "start_combat",
          input: {
            sessionId: "untrusted",
            characterIds: ["hero"],
            enemies: [{ id: "warden", name: "Warden", hp: 8, attacks: [] }],
          },
        },
      },
      // RESOLVE hit the cap on start_combat: this is NARRATE.
      { text: "The warden bars the gate and draws steel." },
    ]);

    const { frame } = await runFrameTurn(sessionId, { text: "Challenge the warden" });

    expect(providerToolNames(model, 11)).toContain("start_combat");
    expect(model.doStreamCalls[12]?.toolChoice).toEqual({ type: "none" });
    expect(providerToolNames(model, 12)).toEqual([]);
    expect(stored().combat).toMatchObject({ active: true });
    // One die per roll_dice call: every filler step ran.
    expect(stored().rng.cursor).toBe(10);
    expect(frame).toMatchObject({
      sceneType: "combat",
      narration: "The warden bars the gate and draws steel.",
    });
    expect(finished()[0].payload).toMatchObject({
      outcome: "capped",
      finishReason: "stop",
      stepCount: 12,
      toolsUsed: ["load_skill", ...Array(10).fill("roll_dice"), "start_combat"],
    });
  });

  it("starts scene art only once the frame it resolves is stored", async () => {
    // With no usable image provider the outcome lands in milliseconds. A
    // generation started before the frame was written could settle first,
    // find nothing to resolve, and leave the stored frame pending forever.
    let storedAtStart: unknown;
    vi.mocked(requestSceneArt).mockImplementationOnce(async (_ctx, frame) => {
      frame.image = { url: null, status: "pending" };
      return {
        start: () => {
          storedAtStart = stored().worldState.lastFrame;
        },
      };
    });
    scriptedModel([{}, { text: "The fog lifts off the quay." }]);

    const { frame } = await runFrameTurn(sessionId, { text: "Look around" });

    expect(storedAtStart).toMatchObject({ id: frame.id, image: { status: "pending" } });
  });

  it("still narrates a RESOLVE that hits the step cap, and records the actual cap", async () => {
    const model = scriptedModel([
      ...Array.from({ length: 12 }, () => ({
        call: { name: "roll_dice", input: { sessionId, expression: "1d6" } },
      })),
      // RESOLVE hit the cap: this is NARRATE.
      { text: "You finish recording the evidence." },
    ]);
    const { frame } = await runFrameTurn(sessionId, { text: "Record the evidence" });
    expect(frame.narration).toBe("You finish recording the evidence.");
    expect(stored().rng.cursor).toBe(12);
    expect(model.doStreamCalls).toHaveLength(13);
    expect(model.doStreamCalls[12].toolChoice).toEqual({ type: "none" });
    expect(finished()[0].payload).toMatchObject({
      outcome: "capped",
      finishReason: "stop",
      stepCount: 12,
      toolsUsed: Array(12).fill("roll_dice"),
    });
  });

  it("fails the turn and commits nothing when NARRATE errors after streaming prose", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    scriptedModel([
      { call: { name: "roll_dice", input: { sessionId, expression: "1d6" } } },
      {},
      { text: "The lantern gutters as", error: new Error("Synthetic NARRATE failure") },
    ]);
    await expect(runFrameTurn(sessionId, { text: "Make a note" })).rejects.toThrow(
      "Synthetic NARRATE failure"
    );
    // The partial prose is never stored as the turn's narration, and the
    // canned fallback line is never committed in its place.
    expect(stored().worldState).not.toHaveProperty("lastFrame");
    expect(stored().worldState).not.toHaveProperty("frameHistory");
    expect(finished()[0].payload).toMatchObject({ outcome: "error", finishReason: "error" });
    vi.mocked(console.warn).mockRestore();
  });

  it("does not append a frame on model failure, without pretending to roll back tools", async () => {
    scriptedModel([
      { call: { name: "roll_dice", input: { sessionId, expression: "1d6" } } },
      { error: new Error("Synthetic provider failure") },
    ]);
    await expect(runFrameTurn(sessionId, { text: "Make a note" })).rejects.toThrow(
      "Synthetic provider failure"
    );
    expect(stored().rng.cursor).toBe(1);
    expect(stored().worldState).not.toHaveProperty("lastFrame");
    expect(stored().worldState).not.toHaveProperty("frameHistory");
    expect(finished()).toHaveLength(1);
    expect(finished()[0].payload).toMatchObject({ outcome: "error", finishReason: "error" });
  });

  it("commits one outcome beat per roll, in call order, then the narration beat", async () => {
    const roll = (difficulty: "easy" | "extreme") => ({
      call: {
        name: "roll_test",
        input: { sessionId, characterId: "hero", ability: "WIT", difficulty },
      },
    });
    scriptedModel([roll("easy"), roll("extreme"), {}, { text: "Two tries at the lock." }]);
    const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });

    expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "outcome", "narration"]);
    expect(beats.map((b) => b.id)).toEqual([`${frame.id}-b0`, `${frame.id}-b1`, frame.id]);
    expect(beats[2]).toEqual(frame);
    // Call order: the easy roll's DC first, the extreme roll's second.
    expect(beats.map((b) => b.resolution?.testLabel)).toEqual([
      "WIT · DC 8",
      "WIT · DC 20",
      "WIT · DC 20",
    ]);
    // The narration beat keeps the last roll, so a frame-only client still shows it.
    expect(frame.resolution).toEqual(beats[1].resolution);
    for (const outcome of beats.slice(0, 2)) {
      expect(outcome).toMatchObject({
        narration: "",
        turn: frame.turn,
        sessionId,
        party: frame.party,
        clocks: frame.clocks,
        location: frame.location,
        image: frame.image,
      });
    }
    expect(stored().worldState).toMatchObject({
      frameHistory: [frame],
      turnBeats: { [frame.turn]: beats },
    });
  });

  describe("live outcome beats (FRAME_BEAT_COMMITTED)", () => {
    const roll = (difficulty: "easy" | "extreme", characterId = "hero") => ({
      call: {
        name: "roll_test",
        input: { sessionId, characterId, ability: "WIT", difficulty },
      },
    });
    function streamTypes(): string[] {
      return fixture.publish.mock.calls.map(([, event]) => event.type as string);
    }
    function beatEvents() {
      return fixture.publish.mock.calls
        .map(([, event]) => event)
        .filter((event) => event.type === "FRAME_BEAT_COMMITTED");
    }

    it("publishes each roll's beat in call order, before the turn finishes, matching the committed beats", async () => {
      scriptedModel([roll("easy"), roll("extreme"), {}, { text: "Two tries at the lock." }]);
      const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });

      const live = beatEvents();
      expect(live.map((event) => event.payload.index)).toEqual([0, 1]);
      expect(live.map((event) => event.payload.resolution.testLabel)).toEqual([
        "WIT · DC 8",
        "WIT · DC 20",
      ]);
      for (const event of live) {
        expect(isFrameBeatCommittedPayload(event.payload)).toBe(true);
        expect(event.payload).toMatchObject({ turn: frame.turn });
        const committed = beats.find((b) => b.id === `${frame.id}-b${event.payload.index}`);
        expect(committed?.beatKind).toBe("outcome");
        expect(event.payload.resolution).toEqual(committed?.resolution);
      }
      // Correlated with the turn's other stream events.
      const started = fixture.publish.mock.calls
        .map(([, event]) => event)
        .find((event) => event.type === "FRAME_TURN_STARTED");
      for (const event of live) {
        expect(event.payload.turnToken).toBe(started.payload.turnToken);
        expect(event.payload.requestId).toBe(started.payload.requestId);
      }
      const types = streamTypes();
      const finishedAt = types.indexOf("FRAME_TURN_FINISHED");
      expect(finishedAt).toBeGreaterThan(-1);
      types.forEach((type, i) => {
        if (type === "FRAME_BEAT_COMMITTED") expect(i).toBeLessThan(finishedAt);
      });
    });

    it("publishes every beat before the turn's first narration delta, and streams no RESOLVE prose", async () => {
      // RESOLVE writes prose around and after its rolls; under the old
      // single loop the tool-free last step streamed as narration while
      // beats could still be pending. NARRATE starts only after RESOLVE ends.
      scriptedModel([
        { text: "Rolling the easy pick first.", ...roll("easy") },
        { text: "Now the hard one.", ...roll("extreme") },
        { text: "One landed, one did not; the guard is near." },
        { text: "The first pin lifts. The second jams, and boots scrape the stair." },
      ]);
      const { frame } = await runFrameTurn(sessionId, { text: "Pick the lock" });

      const events = fixture.publish.mock.calls.map(([, event]) => event);
      const types = events.map((event) => event.type as string);
      const firstDelta = types.indexOf("FRAME_NARRATION_DELTA");
      expect(firstDelta).toBeGreaterThan(-1);
      expect(beatEvents()).toHaveLength(2);
      types.forEach((type, i) => {
        if (type === "FRAME_BEAT_COMMITTED") expect(i).toBeLessThan(firstDelta);
      });

      const streamed = events
        .filter((event) => event.type === "FRAME_NARRATION_DELTA")
        .map((event) => (event.payload as { delta: string }).delta)
        .join("");
      expect(streamed).toBe("The first pin lifts. The second jams, and boots scrape the stair.");
      expect(streamed).not.toMatch(/Rolling|hard one|guard is near/);
      expect(frame.narration).toBe(
        "The first pin lifts. The second jams, and boots scrape the stair."
      );
    });

    it("holds a failed roll's beat until its harm lands, so the live RESIST offer matches the commit (#988)", async () => {
      // The default world spends stress. The extreme roll fails, the harm
      // lands on the same actor afterwards, and the actor rolls again.
      const harm: ScriptStep = {
        call: { name: "damage_character", input: { sessionId, characterId: "hero", amount: 2 } },
      };
      scriptedModel([
        loadCombat(),
        roll("extreme"),
        harm,
        roll("easy"),
        {},
        { text: "The pick snaps." },
      ]);
      const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });

      const outcomes = beats.filter((b) => b.beatKind === "outcome");
      expect(outcomes).toHaveLength(2);
      expect(["partial", "failure", "critical_failure"]).toContain(outcomes[0].resolution?.tier);
      expect(outcomes[0].resolution?.resistable).toEqual({ severity: "2 harm", damage: 2 });

      const live = beatEvents();
      expect(live.map((event) => event.payload.index)).toEqual([0, 1]);
      live.forEach((event, index) => {
        expect(event.payload.resolution).toEqual(
          beats.find((b) => b.id === `${frame.id}-b${index}`)?.resolution
        );
      });
      const types = streamTypes();
      const finishedAt = types.indexOf("FRAME_TURN_FINISHED");
      types.forEach((type, i) => {
        if (type === "FRAME_BEAT_COMMITTED") expect(i).toBeLessThan(finishedAt);
      });
    });

    it("publishes a failed roll's beat when RESOLVE ends, ahead of the prose, when only another roll by the same actor follows it (#988)", async () => {
      scriptedModel([roll("extreme"), roll("extreme"), {}, { text: "Two tries, both wide." }]);
      const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });

      const committed = beats.filter((b) => b.beatKind === "outcome");
      expect(committed).toHaveLength(2);
      const live = beatEvents();
      expect(live.map((event) => event.payload.index)).toEqual([0, 1]);
      live.forEach((event, index) => {
        expect(event.payload.resolution).toEqual(
          beats.find((b) => b.id === `${frame.id}-b${index}`)?.resolution
        );
      });
      const types = streamTypes();
      const finishedAt = types.indexOf("FRAME_TURN_FINISHED");
      expect(types.lastIndexOf("FRAME_BEAT_COMMITTED")).toBeLessThan(finishedAt);
      expect(types.lastIndexOf("FRAME_BEAT_COMMITTED")).toBeLessThan(
        types.indexOf("FRAME_NARRATION_DELTA")
      );
    });

    it("still publishes a held beat at commit when NARRATE streams no prose", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      scriptedModel([roll("extreme"), roll("extreme"), {}, {}]);
      const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });

      expect(frame.narration).toBe("The moment passes in silence.");
      expect(beats.filter((b) => b.beatKind === "outcome")).toHaveLength(2);
      expect(beatEvents().map((event) => event.payload.index)).toEqual([0, 1]);
      const types = streamTypes();
      expect(types).not.toContain("FRAME_NARRATION_DELTA");
      expect(types.lastIndexOf("FRAME_BEAT_COMMITTED")).toBeLessThan(
        types.indexOf("FRAME_TURN_FINISHED")
      );
      vi.mocked(console.warn).mockRestore();
    });

    it("publishes nothing for a turn without a roll", async () => {
      scriptedModel([{}, { text: "The corridor is quiet." }]);
      await runFrameTurn(sessionId, { text: "Listen" });
      expect(beatEvents()).toEqual([]);
      expect(streamTypes()).toContain("FRAME_TURN_FINISHED");
    });

    it("publishes nothing for a roll whose envelope errored, and keeps later indexes aligned", async () => {
      scriptedModel([roll("easy", "nobody"), roll("extreme"), {}, { text: "The tumblers give." }]);
      const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });

      expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
      const live = beatEvents();
      expect(live.map((event) => event.payload.index)).toEqual([0]);
      expect(live[0].payload.resolution).toEqual(
        beats.find((b) => b.id === `${frame.id}-b0`)?.resolution
      );
    });

    it("publishes nothing when the only roll errored", async () => {
      scriptedModel([roll("easy", "nobody"), {}, { text: "Nobody is there to try." }]);
      const { beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });
      expect(beats.map((b) => b.beatKind)).toEqual(["narration"]);
      expect(beatEvents()).toEqual([]);
    });

    it("does not fail the turn when the event bus throws", async () => {
      // Only the frame stream throws: the roll tool's own events ride the
      // same bus, and a tool that cannot emit is a different failure.
      fixture.publish.mockImplementation((_channel: string, event: { type: string }) => {
        if (event.type.startsWith("FRAME_")) throw new Error("bus down");
      });
      try {
        scriptedModel([roll("easy"), roll("extreme"), {}, { text: "Two tries at the lock." }]);
        const { frame, beats } = await runFrameTurn(sessionId, { text: "Pick the lock" });
        expect(beats.map((b) => b.beatKind)).toEqual(["outcome", "outcome", "narration"]);
        expect(stored().worldState).toMatchObject({ frameHistory: [frame] });
        expect(fixture.publish.mock.calls.some(([, e]) => e.type === "FRAME_BEAT_COMMITTED")).toBe(
          true
        );
      } finally {
        fixture.publish.mockReset();
      }
    });
  });

  it("commits a single narration beat for a turn without a roll", async () => {
    scriptedModel([{}, { text: "The corridor is quiet." }]);
    const { frame, beats } = await runFrameTurn(sessionId, { text: "Listen" });

    expect(beats).toEqual([frame]);
    expect(frame.beatKind).toBe("narration");
    expect(frame.resolution).toBeUndefined();
    expect(stored().worldState).toMatchObject({ turnBeats: { [frame.turn]: [frame] } });
  });

  it("stamps the human player's character on the committed frame", async () => {
    await seedPlayers(createSqliteToolContext().sessions, sessionId);
    scriptedModel([{}, { text: "The corridor is quiet." }]);
    const { frame } = await runFrameTurn(sessionId, { text: "Listen" });

    expect(frame).toMatchObject({ playerInput: "Listen", playerCharacterId: "hero" });
    expect((stored().worldState.frameHistory as GameFrame[]).at(-1)?.playerCharacterId).toBe(
      "hero"
    );
  });

  it("leaves playerCharacterId off when no human player plays a character", async () => {
    scriptedModel([{}, { text: "The corridor is quiet." }]);
    const { frame } = await runFrameTurn(sessionId, { text: "Listen" });

    expect(frame.playerInput).toBe("Listen");
    expect(frame).not.toHaveProperty("playerCharacterId");
  });

  it("keeps turnBeats to exactly the turns still in frameHistory", async () => {
    // A history at the cap (100), with beats for every stored turn plus one
    // already orphaned. The next turn pushes turn 1 out of the history.
    const ctx = createSqliteToolContext();
    await ctx.sessions.mutate(sessionId, (current) => {
      const history = Array.from({ length: 100 }, (_, i) => ({
        ...frameTemplate(i + 1),
        beatKind: "narration" as const,
      }));
      const turnBeats: Record<string, unknown[]> = { "0": [frameTemplate(0)] };
      for (const f of history) turnBeats[String(f.turn)] = [f];
      current.worldState = {
        ...(current.worldState ?? {}),
        frameTurn: 100,
        lastFrame: history.at(-1),
        frameHistory: history,
        turnBeats,
      };
    });

    scriptedModel([{}, { text: "The hundred-and-first beat." }]);
    const { frame } = await runFrameTurn(sessionId, { text: "Go on" });

    const world = stored().worldState as {
      frameHistory: Array<{ turn: number }>;
      turnBeats: Record<string, unknown>;
    };
    expect(frame.turn).toBe(101);
    expect(world.frameHistory).toHaveLength(100);
    expect(Object.keys(world.turnBeats).sort()).toEqual(
      world.frameHistory.map((f) => String(f.turn)).sort()
    );
    expect(world.turnBeats).not.toHaveProperty("1");
    expect(world.turnBeats).not.toHaveProperty("0");
    expect(world.turnBeats["101"]).toEqual([frame]);
  });

  it("reports a provider length stop without claiming a normal stop", async () => {
    // NARRATE runs out of tokens mid-sentence: the turn reports "length".
    scriptedModel([{}, { text: "You walk on, and the", finishReason: "length" }]);
    await runFrameTurn(sessionId, { text: "Walk onward" });
    expect(finished()[0].payload).toMatchObject({
      finishReason: "length",
      stepCount: 1,
      toolsUsed: [],
    });
  });

  it("replays the previous beat but requires reloading skills absent from frame memory", async () => {
    scriptedModel([
      { call: { name: "load_skill", input: { name: "combat-runner" } } },
      {},
      { text: "You inspect the pressure plate." },
    ]);
    const { frame: first } = await runFrameTurn(sessionId, { text: "Inspect the trap" });
    const secondModel = scriptedModel([
      { call: { name: "damage_character", input: { sessionId, characterId: "hero", amount: 2 } } },
      {},
      { text: "You hold back." },
    ]);
    const { frame: second } = await runFrameTurn(sessionId, { text: "Cross cautiously" });
    expect(stored().characters.hero.hp.current).toBe(7);
    expect(JSON.stringify(secondModel.doStreamCalls[0].prompt)).toContain(first.narration);
    expect(JSON.stringify(secondModel.doStreamCalls[0].prompt)).toContain("Inspect the trap");
    expect(second.turn).toBe(2);
    expect(stored().worldState).toMatchObject({ frameHistory: [first, second] });
  });
});

describe("a paused turn 1 resumes with the onSessionStart framing and opening art (#1024)", () => {
  const framingContext = {
    locationId: "gatehouse",
    locationName: "The Drowned Gatehouse",
    locationDescription: "Salt-crusted arches over black water.",
    openingSceneHint: "A bell tolls from beneath the tide.",
    activeClockNames: ["The Tide Rises"],
  };
  const openingArt = "/media/worlds/fixture-pack/gatehouse.png";
  // The framing as the system-prompt mock renders it, escaped as it sits
  // inside the JSON-serialized provider prompt.
  const framingBlock = JSON.stringify(`Opening framing: ${JSON.stringify(framingContext)}`).slice(
    1,
    -1
  );
  const extremeRoll = (): ScriptStep => ({
    call: {
      name: "roll_test",
      input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
    },
  });

  async function startInWorld(): Promise<void> {
    const session = (await getSessionManager().get(sessionId))!;
    session.worldPackId = "fixture-pack";
    await getSessionManager().save(session);
    fixture.onSessionStart.mockResolvedValueOnce({
      ran: true,
      startedAt: "2026-11-27T00:00:00.000Z",
      resolvedFrom: "first-location-id",
      currentLocationId: framingContext.locationId,
      locationName: framingContext.locationName,
      startedClocks: [],
      framingContext,
      sceneCard: { imageUrl: openingArt },
    });
  }

  it("unpaused turn 1: the prompt carries the framing and the frame the opening art", async () => {
    await startInWorld();
    // RESOLVE ends with no tool call, then NARRATE: both read the framing.
    const model = scriptedModel([{}, { text: "The bell tolls." }]);
    const { frame } = await runFrameTurn(sessionId, { text: "Look around" });

    expect(fixture.onSessionStart).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(framingBlock);
    expect(frame.image).toEqual({ url: openingArt, status: "ready" });
  });

  it("paused on a push, then resumed: NARRATE reads the same framing, the frame keeps the art", async () => {
    await startInWorld();
    scriptedModel([extremeRoll(), {}]);
    const paused = await runFrameTurn(
      sessionId,
      { text: "Pick the lock" },
      { pauseForDecisions: true }
    );
    expect(paused.frame.awaiting?.kind).toBe("push");

    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    expect(pending.turn).toBe(1);
    expect(pending.opening).toEqual({ framingContext, imageUrl: openingArt });

    const model = scriptedModel([{ text: "The pick slips; the bell answers." }]);
    const { frame, beats } = await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);

    // The hook ran once, on the turn that paused; the resume reuses its output.
    expect(fixture.onSessionStart).toHaveBeenCalledTimes(1);
    const prompt = JSON.stringify(model.doStreamCalls[0].prompt);
    expect(prompt).toContain(framingBlock);
    expect(frame.image).toEqual({ url: openingArt, status: "ready" });
    expect(beats.every((beat) => beat.image.url === openingArt)).toBe(true);
    expect(stored().worldState.lastFrame).toMatchObject({
      image: { url: openingArt, status: "ready" },
    });
  });

  it("a missing model credential throws before the hook commits, so a retry still frames turn 1", async () => {
    await startInWorld();
    fixture.modelError = new Error(
      '[ai-provider] No API key for openai-compatible provider on role "orchestrator" (source: legacy-config).'
    );
    await expect(runFrameTurn(sessionId, { text: "Look around" })).rejects.toThrow("No API key");
    expect(fixture.onSessionStart).not.toHaveBeenCalled();
    expect(stored().worldState).not.toHaveProperty("frameTurn");

    // The connection is set: the retry runs the hook and carries its framing.
    fixture.modelError = undefined;
    const model = scriptedModel([{}, { text: "The bell tolls." }]);
    const { frame } = await runFrameTurn(sessionId, { text: "Look around" });
    expect(fixture.onSessionStart).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain(framingBlock);
    expect(frame.image).toEqual({ url: openingArt, status: "ready" });
  });

  it("a paused turn that did not run the hook saves no opening and resumes without framing", async () => {
    scriptedModel([extremeRoll(), {}]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    expect(pending).not.toHaveProperty("opening");

    const model = scriptedModel([{ text: "The pick slips." }]);
    await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);
    expect(JSON.stringify(model.doStreamCalls[0].prompt)).not.toContain("Opening framing");
  });
});

describe("the frame turn runs RESOLVE and NARRATE on separate roles (#863 latency)", () => {
  it("RESOLVE runs on the orchestrator model, NARRATE on the gm-narrator model", async () => {
    const resolve = scriptedModel([
      { call: { name: "load_skill", input: { name: "engine-flows" } } },
      {},
    ]);
    const narrate = scriptedNarrateModel([{ text: "The corridor is quiet." }]);

    const { frame } = await runFrameTurn(sessionId, { text: "Listen" });

    expect(fixture.modelRoles).toEqual(expect.arrayContaining(["orchestrator", "gm-narrator"]));
    // Both RESOLVE steps went to the orchestrator model; it never saw NARRATE.
    expect(resolve.doStreamCalls).toHaveLength(2);
    // The one NARRATE call went to the gm-narrator model, and its prose is the narration.
    expect(narrate.doStreamCalls).toHaveLength(1);
    expect(frame.narration).toContain("The corridor is quiet.");
  });

  it("a resumed paused turn narrates on the gm-narrator model", async () => {
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    const resolve = scriptedModel([]);
    const narrate = scriptedNarrateModel([{ text: "The pick slips." }]);
    fixture.modelRoles = [];
    const { frame } = await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);

    expect(fixture.modelRoles).toContain("gm-narrator");
    expect(resolve.doStreamCalls).toHaveLength(0);
    expect(narrate.doStreamCalls).toHaveLength(1);
    expect(frame.narration).toContain("The pick slips.");
  });

  it("a fresh turn and a resumed turn build the default port from the same roles (#1175)", async () => {
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });
    const freshRoles = [...fixture.modelRoles];
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    scriptedNarrateModel([{ text: "The pick slips." }]);
    fixture.modelRoles = [];
    await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);
    const resumedRoles = [...fixture.modelRoles];

    expect(freshRoles).toEqual(["orchestrator", "gm-narrator"]);
    expect(resumedRoles).toEqual(freshRoles);
  });
});

/** A scripted model for BOOKKEEP alone (the narrate model's post-prose call). */
function scriptedBookkeepModel(script: ScriptStep[]): MockLanguageModelV3 {
  const bookkeep = buildScriptedModel(script);
  fixture.bookkeepModel = bookkeep;
  return bookkeep;
}

function narrationDeltaCount(): number {
  return fixture.publish.mock.calls.filter(([, event]) => event.type === "FRAME_NARRATION_DELTA")
    .length;
}

describe("BOOKKEEP runs after the narration (#863 latency, part 3)", () => {
  const descend = (): ScriptStep => ({
    call: {
      name: "suggest_actions",
      input: { sessionId, actions: [{ label: "Descend the stair" }, { label: "Call out" }] },
    },
  });

  it("never offers RESOLVE the bookkeeping tools, in exploration or combat", async () => {
    const offered: string[][] = [];
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run(request) {
        offered.push([...(await request.resolveActiveToolNames())]);
        const session = (await getSessionManager().get(sessionId))!;
        session.combat = {
          active: true,
          round: 1,
          turnOrder: [],
          currentTurnIndex: 0,
          combatants: {},
          log: [],
        } as unknown as SessionState["combat"];
        await getSessionManager().save(session);
        offered.push([...(await request.resolveActiveToolNames())]);
        // The bookkeeping tools are still registered, for BOOKKEEP.
        expect(request.tools.map((tool) => tool.name)).toEqual(
          expect.arrayContaining([...BOOKKEEPING_TOOLS])
        );
        expect(request.bookkeep?.toolNames).toEqual(BOOKKEEPING_TOOLS);
        expect(request.bookkeep?.prompt).toContain("Record the turn");
        return {
          steps: [],
          narration: "Quiet.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: [],
        };
      },
    };

    await runFrameTurn(sessionId, { text: "Wait" }, { turnPort });

    expect(offered).toHaveLength(2);
    expect(offered[0]).toContain("roll_test");
    expect(offered[1]).toContain("attack");
    for (const names of offered) {
      for (const tool of BOOKKEEPING_TOOLS) expect(names).not.toContain(tool);
    }
  });

  it("keeps the bookkeeping instructions out of RESOLVE's system prompt", async () => {
    const model = scriptedModel([{}, { text: "Nothing stirs." }]);
    await runFrameTurn(sessionId, { text: "Wait" });
    const prompt = JSON.stringify(model.doStreamCalls[0]?.prompt);
    expect(prompt).not.toContain("suggest_actions");
    expect(prompt).not.toContain("advance_time");
    for (const tool of BOOKKEEPING_TOOLS) expect(providerToolNames(model, 0)).not.toContain(tool);
  });

  it("fills frame.actions from a port's bookkeeping steps", async () => {
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run() {
        return {
          steps: [],
          narration: "A brass hatch opens.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: [],
          bookkeeping: [
            {
              text: "",
              toolCalls: [{ toolCallId: "actions-1", toolName: "suggest_actions" }],
              toolResults: [
                {
                  toolCallId: "actions-1",
                  toolName: "suggest_actions",
                  output: {
                    actions: [{ id: "descend", label: "Descend", kind: "custom", disabled: false }],
                  },
                },
              ],
            },
          ],
        };
      },
    };

    const { frame } = await runFrameTurn(sessionId, { text: "Open it" }, { turnPort });

    expect(frame.actions).toEqual([
      { id: "descend", label: "Descend", kind: "custom", disabled: false },
    ]);
    expect(finished()[0].payload).toMatchObject({ toolsUsed: ["suggest_actions"] });
  });

  it("starts after the last narration delta, offers only bookkeeping tools, and its actions land", async () => {
    scriptedModel([{}]);
    scriptedNarrateModel([{ text: "The stair drops into the dark." }]);
    let deltasAtBookkeep = -1;
    const bookkeep = scriptedBookkeepModel([descend(), { text: "Recorded." }]);
    const doStream = bookkeep.doStream.bind(bookkeep);
    bookkeep.doStream = async (options) => {
      if (deltasAtBookkeep < 0) deltasAtBookkeep = narrationDeltaCount();
      return doStream(options);
    };

    const { frame } = await runFrameTurn(sessionId, { text: "Look down" });

    // Every narration delta was out before BOOKKEEP's first call, and
    // BOOKKEEP's own text never streamed.
    expect(deltasAtBookkeep).toBeGreaterThan(0);
    expect(narrationDeltaCount()).toBe(deltasAtBookkeep);
    expect(bookkeep.doStreamCalls).toHaveLength(2);
    expect(providerToolNames(bookkeep, 0).sort()).toEqual([...BOOKKEEPING_TOOLS].sort());
    // It reads the narration as the GM's own reply.
    expect(JSON.stringify(bookkeep.doStreamCalls[0].prompt)).toContain(
      "The stair drops into the dark."
    );
    expect(frame.narration).toBe("The stair drops into the dark.");
    expect(frame.actions.map((action) => action.label)).toEqual(["Descend the stair", "Call out"]);
    expect(stored().worldState).toMatchObject({ lastFrame: { actions: frame.actions } });
  });

  it("commits the turn with its narration and the fallback actions when BOOKKEEP throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    scriptedModel([{}]);
    scriptedNarrateModel([{ text: "The lamp gutters." }]);
    scriptedBookkeepModel([{ error: new Error("Synthetic BOOKKEEP failure") }]);

    const { frame } = await runFrameTurn(sessionId, { text: "Wait" });

    expect(frame.narration).toBe("The lamp gutters.");
    expect(frame.actions).toEqual([]);
    expect(stored().worldState).toMatchObject({ frameTurn: 1, lastFrame: { id: frame.id } });
    expect(finished()[0].payload).toMatchObject({ outcome: "ok" });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(`BOOKKEEP failed for session ${sessionId}`),
      expect.any(Error)
    );
    warn.mockRestore();
  });

  it("skips BOOKKEEP on a paused turn and runs it after the resumed NARRATE", async () => {
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    const pausedBookkeep = scriptedBookkeepModel([]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });
    expect(pausedBookkeep.doStreamCalls).toHaveLength(0);
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    scriptedModel([]);
    scriptedNarrateModel([{ text: "The pick slips." }]);
    let deltasAtBookkeep = -1;
    const bookkeep = scriptedBookkeepModel([descend(), {}]);
    const doStream = bookkeep.doStream.bind(bookkeep);
    bookkeep.doStream = async (options) => {
      if (deltasAtBookkeep < 0) deltasAtBookkeep = narrationDeltaCount();
      return doStream(options);
    };
    const { frame } = await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);

    expect(bookkeep.doStreamCalls).toHaveLength(2);
    expect(deltasAtBookkeep).toBe(narrationDeltaCount());
    expect(providerToolNames(bookkeep, 0).sort()).toEqual([...BOOKKEEPING_TOOLS].sort());
    expect(frame.narration).toBe("The pick slips.");
    expect(frame.actions.map((action) => action.label)).toEqual(["Descend the stair", "Call out"]);
  });

  it("keeps the actions of a BOOKKEEP step that ran before a later step failed (#1187)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    scriptedModel([{}]);
    scriptedNarrateModel([{ text: "The stair drops into the dark." }]);
    const bookkeep = scriptedBookkeepModel([
      descend(),
      { error: new Error("Synthetic BOOKKEEP step-2 failure") },
    ]);

    const { frame } = await runFrameTurn(sessionId, { text: "Look down" });

    expect(bookkeep.doStreamCalls).toHaveLength(2);
    expect(frame.narration).toBe("The stair drops into the dark.");
    // Step 1's suggest_actions already ran; the frame reads its result.
    expect(frame.actions.map((action) => action.label)).toEqual(["Descend the stair", "Call out"]);
    expect(stored().worldState).toMatchObject({ lastFrame: { actions: frame.actions } });
    expect(finished()[0].payload).toMatchObject({
      outcome: "ok",
      toolsUsed: expect.arrayContaining(["suggest_actions"]),
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(`BOOKKEEP failed for session ${sessionId}`),
      expect.any(Error)
    );
    warn.mockRestore();
  });

  it("runs a resumed turn's BOOKKEEP tools through the request ledger (#1187)", async () => {
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    scriptedNarrateModel([{ text: "The pick slips." }]);
    scriptedBookkeepModel([descend(), {}]);
    const ledgered: string[] = [];
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>(async (call) => {
      ledgered.push(call.tool.name);
      return call.execute();
    });
    const { frame } = await resumePendingTurn(
      stored(),
      pending,
      [{ toolName: "push_roll", output: { declined: true } }],
      { executeTool }
    );

    expect(ledgered).toEqual(["suggest_actions"]);
    expect(executeTool).toHaveBeenCalledWith(
      expect.objectContaining({ toolCallId: "tool-1", input: expect.anything() })
    );
    // The ledger's result is the one the frame reads.
    expect(frame.actions.map((action) => action.label)).toEqual(["Descend the stair", "Call out"]);
  });

  it("keeps a resumed turn's BOOKKEEP actions from before a later step failed (#1187)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    scriptedNarrateModel([{ text: "The pick slips." }]);
    scriptedBookkeepModel([descend(), { error: new Error("Synthetic BOOKKEEP step-2 failure") }]);
    const { frame } = await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);

    expect(frame.actions.map((action) => action.label)).toEqual(["Descend the stair", "Call out"]);
    expect(stored().worldState).not.toHaveProperty("pendingTurn");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(`BOOKKEEP failed for session ${sessionId}`),
      expect.any(Error)
    );
    warn.mockRestore();
  });

  it("still commits a resumed turn when its BOOKKEEP throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);

    scriptedNarrateModel([{ text: "The pick slips." }]);
    scriptedBookkeepModel([{ error: new Error("Synthetic BOOKKEEP failure") }]);
    const { frame } = await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);

    expect(frame.narration).toBe("The pick slips.");
    expect(stored().worldState).not.toHaveProperty("pendingTurn");
    expect(stored().worldState).toMatchObject({ lastFrame: { id: frame.id } });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(`BOOKKEEP failed for session ${sessionId}`),
      expect.any(Error)
    );
    warn.mockRestore();
  });
});

describe("runFrameTurn stamps the clocks this turn revealed (#579)", () => {
  async function seedClock(clockId: string, playerVisible: boolean): Promise<void> {
    const session = (await getSessionManager().get(sessionId))!;
    session.activeClocks = [
      ...(session.activeClocks ?? []),
      {
        clockId,
        situationId: "fixture-situation",
        name: `Clock ${clockId}`,
        doom: "Something closes in",
        currentStage: 0,
        startedAt: session.gameTime,
        paused: false,
        playerVisible,
        totalStages: 4,
        stages: [0, 1, 2, 3].map((n) => ({
          id: `${clockId}-s${n}`,
          name: `Stage ${n}`,
          description: `Stage ${n}`,
          trigger: {},
          consequences: { narrative: `Stage ${n} lands` },
          reversible: false,
        })),
      },
    ];
    await getSessionManager().save(session);
  }

  function clockTurn(call: ScriptStep["call"]): void {
    scriptedModel([
      { call: { name: "load_skill", input: { name: "engine-flows" } } },
      { call },
      {},
      { text: "The bells begin to toll." },
    ]);
  }

  it("names a hidden clock reveal_clock surfaced, and shows it", async () => {
    await seedClock("tide", false);
    await seedClock("watch", false);
    clockTurn({ name: "reveal_clock", input: { sessionId, clockId: "tide" } });

    const { frame } = await runFrameTurn(sessionId, { text: "Look to the sea" });

    expect(frame.revealedClockIds).toEqual(["tide"]);
    expect(frame.clocks.map((c) => c.id)).toEqual(["tide"]);
  });

  it("names a hidden clock tick_clock revealed", async () => {
    await seedClock("tide", false);
    clockTurn({ name: "tick_clock", input: { sessionId, clockId: "tide", reveal: true } });

    const { frame } = await runFrameTurn(sessionId, { text: "Wait for the tide" });

    expect(frame.revealedClockIds).toEqual(["tide"]);
    expect(frame.clocks.map((c) => c.id)).toEqual(["tide"]);
  });

  it("names nothing when the turn only ticks a clock already shown", async () => {
    await seedClock("tide", true);
    clockTurn({ name: "tick_clock", input: { sessionId, clockId: "tide" } });

    const { frame } = await runFrameTurn(sessionId, { text: "Wait for the tide" });

    expect(frame.clocks.map((c) => c.id)).toEqual(["tide"]);
    expect(frame.revealedClockIds).toEqual([]);
    // A reload re-serves the beat without replaying a reveal.
    const reloaded = await projectGameFrame(sessionId);
    expect(reloaded?.revealedClockIds).toEqual([]);
  });

  // The GM's active set has no start_situation_clock, so a host turn port
  // runs the real clock tools against the turn's context, as a native
  // transport would.
  async function startClockTurn(playerVisible?: boolean): Promise<HostGMTurnPort> {
    const session = (await getSessionManager().get(sessionId))!;
    session.worldPackId = `clocks-${sessionId}`;
    await getWorldPackManager().save(session.worldPackId, {
      meta: { name: "Clocks" },
      situations: {
        flood: {
          id: "flood",
          name: "The Flood",
          clock: {
            id: "tide",
            name: "Rising Tide",
            doom: "The harbor drowns",
            stages: [0, 1, 2, 3].map((n) => ({
              id: `tide-s${n}`,
              name: `Stage ${n}`,
              description: `Stage ${n}`,
              trigger: {},
              consequences: { narrative: `Stage ${n} lands` },
              reversible: false,
            })),
          },
        },
      },
    });
    await getSessionManager().save(session);

    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run({ toolContext }) {
        const started = await startSituationClockTool.handler(
          startSituationClockTool.inputSchema.parse({
            sessionId,
            situationId: "flood",
            clockId: "tide",
            playerVisible,
          }),
          toolContext
        );
        const toolResults: HostGMTurnStep["toolResults"] = [
          { toolCallId: "start-1", toolName: "start_situation_clock", output: started },
        ];
        if (playerVisible === undefined) {
          const revealed = await revealClockTool.handler(
            revealClockTool.inputSchema.parse({ sessionId, clockId: "tide" }),
            toolContext
          );
          toolResults.push({ toolCallId: "reveal-1", toolName: "reveal_clock", output: revealed });
        }
        return {
          narration: "The bells begin to toll.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: toolResults.map((r) => r.toolName),
          steps: [
            {
              text: "",
              toolCalls: toolResults.map((r) => ({
                toolCallId: r.toolCallId ?? r.toolName,
                toolName: r.toolName,
              })),
              toolResults,
            },
          ],
        };
      },
    };
    return turnPort;
  }

  it("names a clock started hidden and revealed in the same turn", async () => {
    const turnPort = await startClockTurn();

    const { frame } = await runFrameTurn(sessionId, { text: "Look to the sea" }, { turnPort });

    expect(frame.clocks.map((c) => c.id)).toEqual(["tide"]);
    expect(frame.revealedClockIds).toEqual(["tide"]);
  });

  it("names nothing for a clock started already visible", async () => {
    const turnPort = await startClockTurn(true);

    const { frame } = await runFrameTurn(sessionId, { text: "Look to the sea" }, { turnPort });

    expect(frame.clocks.map((c) => c.id)).toEqual(["tide"]);
    expect(frame.revealedClockIds).toEqual([]);
  });

  it("serves no reveal on reload after a turn that revealed one", async () => {
    await seedClock("tide", false);
    clockTurn({ name: "reveal_clock", input: { sessionId, clockId: "tide" } });
    await runFrameTurn(sessionId, { text: "Look to the sea" });

    const reloaded = await projectGameFrame(sessionId);
    expect(reloaded?.clocks.map((c) => c.id)).toEqual(["tide"]);
    expect(reloaded?.revealedClockIds).toEqual([]);
  });
});

describe("runFrameTurn stamps the leads this turn revealed (#580)", () => {
  const harborLead: RevealLeadOutput = {
    message: "Lead discovered!",
    lead: {
      id: "harbor-ledger",
      information: "The harbormaster's ledger names the smuggler's ship.",
      targetSituation: { id: "smugglers", name: "The Smugglers' Cove" },
    },
    discoveryMethod: "searched the harbor office",
    totalDiscovered: 1,
  };

  // A host turn port returning the given reveal_lead envelopes, as a
  // native transport would after running the tool.
  function leadTurn(outputs: RevealLeadOutput[]): HostGMTurnPort {
    const toolResults: HostGMTurnStep["toolResults"] = outputs.map((output, n) => ({
      toolCallId: `reveal-${n}`,
      toolName: "reveal_lead",
      output,
    }));
    return {
      transport: "native",
      async run() {
        return {
          narration: "Ink and salt: the ledger gives up its secret.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: toolResults.map((r) => r.toolName),
          steps: [
            {
              text: "",
              toolCalls: toolResults.map((r) => ({
                toolCallId: r.toolCallId ?? r.toolName,
                toolName: r.toolName,
              })),
              toolResults,
            },
          ],
        };
      },
    };
  }

  it("names a lead reveal_lead discovered, with its information and method", async () => {
    const turnPort = leadTurn([harborLead]);

    const { frame } = await runFrameTurn(sessionId, { text: "Search the office" }, { turnPort });

    expect(frame.leadsRevealed).toEqual([
      {
        id: "harbor-ledger",
        information: "The harbormaster's ledger names the smuggler's ship.",
        targetSituationName: "The Smugglers' Cove",
        discoveryMethod: "searched the harbor office",
      },
    ]);
  });

  it("names nothing for a lead already discovered", async () => {
    const turnPort = leadTurn([
      {
        message: "Lead already discovered",
        lead: { id: "harbor-ledger", information: harborLead.lead.information },
        alreadyDiscovered: true,
      },
    ]);

    const { frame } = await runFrameTurn(sessionId, { text: "Search the office" }, { turnPort });

    expect(frame.leadsRevealed).toEqual([]);
  });

  it("names a lead revealed twice in one turn once", async () => {
    const turnPort = leadTurn([harborLead, harborLead]);

    const { frame } = await runFrameTurn(sessionId, { text: "Search the office" }, { turnPort });

    expect(frame.leadsRevealed.map((l) => l.id)).toEqual(["harbor-ledger"]);
  });

  it("serves no lead reveal on reload after a turn that revealed one", async () => {
    await runFrameTurn(
      sessionId,
      { text: "Search the office" },
      { turnPort: leadTurn([harborLead]) }
    );

    const reloaded = await projectGameFrame(sessionId);
    expect(reloaded?.leadsRevealed).toEqual([]);
  });
});

describe("STAKES: an unstaked roll pauses before the dice (#577 S4)", () => {
  function events(type: string) {
    return fixture.publish.mock.calls.map(([, event]) => event).filter((e) => e.type === type);
  }
  const desperateRoll = () => ({
    sessionId,
    characterId: "hero",
    ability: "WIT",
    difficulty: "hard",
    position: "desperate",
  });

  it("a port that holds: pendingTurn phase stakes with `held`, one stakes beat, frameTurn unchanged, no NARRATE", async () => {
    const narrate = vi.fn();
    const bookkeep = vi.fn();
    const input = desperateRoll();
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run(request: HostGMTurnRequest) {
        // A lookup passes; the first desperate roll after it is held.
        expect(
          request.holdToolCall?.({ toolName: "quick_research", input: {}, priorToolNames: [] })
        ).toBe(false);
        expect(
          request.holdToolCall?.({
            toolName: "roll_test",
            input,
            priorToolNames: ["quick_research"],
          })
        ).toBe(true);
        const steps: HostGMTurnStep[] = [
          {
            text: "",
            toolCalls: [
              { toolCallId: "look-1", toolName: "quick_research" },
              { toolCallId: "roll-1", toolName: "roll_test", input },
            ],
            toolResults: [
              { toolCallId: "look-1", toolName: "quick_research", output: { found: true } },
              { toolCallId: "roll-1", toolName: "roll_test", output: { held: true } },
            ],
          },
        ];
        return {
          steps,
          narration: "",
          finishReason: "tool-calls",
          outcome: "ok",
          toolsUsed: ["quick_research", "roll_test"],
          paused: true,
          held: { toolCallId: "roll-1", toolName: "roll_test", input },
        };
      },
      narrate,
      bookkeep,
    };

    const { frame, beats } = await runFrameTurn(
      sessionId,
      { text: "Leap the chasm" },
      { turnPort, stakesConfirm: "desperate", staked: false, pauseForDecisions: true }
    );

    expect(beats).toHaveLength(1);
    expect(frame).toEqual(beats[0]);
    expect(frame.beatKind).toBe("stakes");
    expect(frame.narration).toBe("");
    expect(frame.awaiting).toMatchObject({
      kind: "stakes_confirm",
      actorId: "hero",
      attempt: "Leap the chasm",
      stakes: { position: "desperate", effect: "standard", ability: "WIT", difficulty: "DC 16" },
      testLabel: "WIT · DC 16",
      traumaCertain: false,
    });

    const world = stored().worldState;
    const pending = PendingTurnSchema.parse(world.pendingTurn);
    expect(pending.phase).toBe("stakes");
    if (pending.phase !== "stakes") throw new Error("unreachable");
    expect(pending.held).toEqual({ toolCallId: "roll-1", toolName: "roll_test", input });
    expect(pending.awaiting).toEqual(frame.awaiting);
    expect(pending.beats).toEqual(beats);
    // Only what ran: the held call's stub is not a result.
    expect(pending.toolResults).toEqual([{ toolName: "quick_research", output: { found: true } }]);
    // The turn is not over: no counter move, no history entry.
    expect(world.frameTurn).toBeUndefined();
    expect(world.lastFrame).toBeUndefined();
    expect(world.frameHistory).toBeUndefined();

    const stakesEvents = events("FRAME_STAKES_BEAT");
    expect(stakesEvents).toHaveLength(1);
    expect(isFrameStakesBeatPayload(stakesEvents[0].payload)).toBe(true);
    expect(stakesEvents[0].payload.beat).toEqual(frame);
    expect(events("FRAME_BEAT_COMMITTED")).toHaveLength(0);
    expect(events("FRAME_NARRATION_DELTA")).toHaveLength(0);
    expect(events("FRAME_TURN_FINISHED").at(-1)?.payload).toMatchObject({ status: "ok" });
    expect(narrate).not.toHaveBeenCalled();
    expect(bookkeep).not.toHaveBeenCalled();
    expect(fixture.attributes).toHaveBeenCalledWith(
      expect.objectContaining({ "frame.paused": "stakes_confirm" })
    );
  });

  it("offers no hold to the port without a stakes policy", async () => {
    let offered: unknown = "unset";
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run(request) {
        offered = request.holdToolCall;
        return {
          steps: [],
          narration: "Quiet.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: [],
        };
      },
    };
    await runFrameTurn(sessionId, { text: "Wait" }, { turnPort });
    expect(offered).toBeUndefined();
  });

  it("never holds an enemy's attack: only a party member's roll is the player's", async () => {
    let hold: boolean | undefined;
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run(request) {
        hold = request.holdToolCall?.({
          toolName: "attack",
          input: { sessionId, attackerId: "ghoul", defenderId: "hero", position: "desperate" },
          priorToolNames: [],
        });
        return {
          steps: [],
          narration: "Quiet.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: [],
        };
      },
    };
    await runFrameTurn(sessionId, { text: "Brace" }, { turnPort, stakesConfirm: "always" });
    expect(hold).toBe(false);
  });

  it("with the real SDK: the desperate roll never runs and RESOLVE stops on it", async () => {
    const model = scriptedModel([{ call: { name: "roll_test", input: desperateRoll() } }]);
    const { frame } = await runFrameTurn(
      sessionId,
      { text: "Leap the chasm" },
      { stakesConfirm: "desperate" }
    );

    expect(model.doStreamCalls).toHaveLength(1);
    expect(frame.beatKind).toBe("stakes");
    const pending = PendingTurnSchema.parse(stored().worldState.pendingTurn);
    expect(pending.phase).toBe("stakes");
    expect(pending.toolResults).toEqual([]);
    // The dice never rolled: the session's RNG did not move.
    expect(stored().rng).toEqual({ seed: 1, cursor: 0 });
    expect(stored().worldState.frameTurn).toBeUndefined();
  });

  it("with the real SDK: a staked input rolls straight through", async () => {
    scriptedModel([{ call: { name: "roll_test", input: desperateRoll() } }, {}]);
    scriptedNarrateModel([{ text: "You leap." }]);
    const { frame } = await runFrameTurn(
      sessionId,
      { text: "Leap the chasm" },
      { stakesConfirm: "always", staked: true }
    );
    expect(frame.beatKind).toBe("narration");
    expect(frame.resolution).toBeDefined();
    expect(stored().worldState.pendingTurn).toBeUndefined();
  });

  it("with the real SDK: a state-changing tool before the roll means no hold, and the span says so", async () => {
    scriptedModel([
      {
        call: {
          name: "apply_condition",
          input: {
            sessionId,
            characterId: "hero",
            condition: {
              id: "winded",
              name: "Winded",
              description: "Short of breath",
              duration: 1,
            },
          },
        },
      },
      { call: { name: "roll_test", input: desperateRoll() } },
      {},
    ]);
    scriptedNarrateModel([{ text: "Too late to turn back; you leap." }]);
    const { frame } = await runFrameTurn(
      sessionId,
      { text: "Catch my breath, then leap the chasm" },
      { stakesConfirm: "desperate" }
    );
    expect(frame.beatKind).toBe("narration");
    expect(frame.resolution).toBeDefined();
    expect(stored().worldState.pendingTurn).toBeUndefined();
    expect(fixture.attributes).toHaveBeenCalledWith({ "frame.stakes_skipped": true });
  });
});

describe("scene art starts before the turn commits (KJ playtest 2026-11-29)", () => {
  async function placeParty(locationId: string): Promise<void> {
    const session = (await getSessionManager().get(sessionId))!;
    session.worldPackId = `art-${sessionId}`;
    session.currentLocationId = locationId;
    // The lifecycle hook already ran: the session has its location.
    session.worldState = {
      ...session.worldState,
      lifecycle: { onSessionStart: { completedAt: "2026-11-29T00:00:00.000Z" } },
    };
    await getSessionManager().save(session);
  }

  const prefetchedLocations = () =>
    vi.mocked(prefetchSceneArt).mock.calls.map(([, opts]) => opts.locationId);

  it("prefetches the current location before RESOLVE returns, and the new one after set_party_location", async () => {
    await placeParty("loc-wharf");
    let beforeResolve: Array<string | null> = [];
    let afterMove: Array<string | null> = [];
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run(request) {
        beforeResolve = prefetchedLocations();
        const tool = request.tools.find((candidate) => candidate.name === "set_party_location");
        if (!tool) throw new Error("set_party_location is not registered");
        await request.executeTool?.({
          toolCallId: "move-1",
          tool,
          input: { sessionId, locationId: "loc-market" },
          execute: async () => ({
            previousLocationId: "loc-wharf",
            currentLocationId: "loc-market",
            locationName: "Market",
          }),
        });
        afterMove = prefetchedLocations();
        return {
          steps: [],
          narration: "The market crowds in.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: ["set_party_location"],
        };
      },
    };

    await runFrameTurn(sessionId, { text: "Head to the market" }, { turnPort });

    expect(beforeResolve).toEqual(["loc-wharf"]);
    expect(afterMove).toEqual(["loc-wharf", "loc-market"]);
    expect(vi.mocked(prefetchSceneArt).mock.calls[0][1]).toEqual({
      sessionId,
      worldPackId: `art-${sessionId}`,
      locationId: "loc-wharf",
    });
  });

  it("calls the real image generator before RESOLVE returns, and again for the new location after set_party_location", async () => {
    // The module mock above stubs prefetchSceneArt; this test runs the real
    // one so the assertion lands on the generator itself.
    const actual = await vi.importActual<typeof import("../scene-art")>("../scene-art");
    vi.mocked(prefetchSceneArt).mockImplementation(actual.prefetchSceneArt);
    const generator = vi
      .spyOn(generateSceneImageTool, "handler")
      .mockImplementation(async ({ locationId }) => ({
        requestId: `art-${locationId}`,
        prompt: "(fixture)",
        message: "Scene image generated.",
        imageUrl: `/media/${locationId}.png`,
      }));
    const generatedLocations = () =>
      generator.mock.calls.map(([input]) => (input as { locationId: string }).locationId);
    try {
      await placeParty("loc-wharf");
      let beforeResolve: string[] = [];
      let afterMove: string[] = [];
      const turnPort: HostGMTurnPort = {
        transport: "native",
        async run(request) {
          beforeResolve = generatedLocations();
          const tool = request.tools.find((candidate) => candidate.name === "set_party_location");
          if (!tool) throw new Error("set_party_location is not registered");
          await request.executeTool?.({
            toolCallId: "move-1",
            tool,
            input: { sessionId, locationId: "loc-market" },
            execute: async () => ({
              previousLocationId: "loc-wharf",
              currentLocationId: "loc-market",
              locationName: "Market",
            }),
          });
          afterMove = generatedLocations();
          return {
            steps: [],
            narration: "The market crowds in.",
            finishReason: "stop",
            outcome: "ok",
            toolsUsed: ["set_party_location"],
          };
        },
      };

      await runFrameTurn(sessionId, { text: "Head to the market" }, { turnPort });

      expect(beforeResolve).toEqual(["loc-wharf"]);
      expect(afterMove).toEqual(["loc-wharf", "loc-market"]);
      expect(generator.mock.calls[0][0]).toEqual({ sessionId, locationId: "loc-wharf" });
    } finally {
      generator.mockRestore();
      vi.mocked(prefetchSceneArt).mockReset();
    }
  });

  it("does not prefetch after a set_party_location that failed", async () => {
    await placeParty("loc-wharf");
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run(request) {
        const tool = request.tools.find((candidate) => candidate.name === "set_party_location");
        if (!tool) throw new Error("set_party_location is not registered");
        await request
          .executeTool?.({
            toolCallId: "move-1",
            tool,
            input: { sessionId, locationId: "nowhere" },
            execute: async () => {
              throw new Error("Location 'nowhere' not found");
            },
          })
          .catch(() => undefined);
        return {
          steps: [],
          narration: "The road goes nowhere.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: [],
        };
      },
    };

    await runFrameTurn(sessionId, { text: "Go nowhere" }, { turnPort });

    expect(prefetchedLocations()).toEqual(["loc-wharf"]);
  });
});

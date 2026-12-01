/**
 * show_picture in the frame turn (#1291 M3.2): the turn's first accepted
 * call becomes one `image` beat whose picture ships `pending` and settles
 * after the turn — prose never waits on it, a second call is refused, and a
 * failed picture is never an error.
 *
 * Real SQLite, shared tools, SDK dispatch, projection and scene-art module;
 * only the model, the event bus and the picture generation are faked.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  PendingTurnSchema,
  type GameFrame,
  type SessionState,
} from "@mythxengine/types";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";
import { rmSync } from "node:fs";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-show-picture-"));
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
  const { withBookkeepModel } = await import("./helpers/bookkeep-model");
  return {
    getModel: () => withBookkeepModel(fixture.model as MockLanguageModelV3),
  };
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
vi.mock("../../eventBus", async (original) => ({
  ...(await original<typeof import("../../eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

// The real continuation, spied so a test can read what it was handed.
vi.mock("../executor", async (original) => {
  const actual = await original<typeof import("../executor")>();
  return { ...actual, continuePendingTurn: vi.fn(actual.continuePendingTurn) };
});

const { getSessionManager } = await import("../../../lib/sqlite-tool-context");
const { runFrameTurn, resumePendingTurn, continuePendingTurn } = await import("../executor");
const { runFrameDecision } = await import("../decision");
const { generatePortraitTool, generateItemArtTool } = await import("@mythxengine/tools");
const { withoutPendingArt } = await import("../../../lib/frame-art");

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;
type ScriptStep = { text?: string; call?: { name: string; input: Record<string, unknown> } };

/** A model that plays `script`, one entry per provider call. */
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

function showPicture(subject: string, kind = "character"): ScriptStep {
  return { call: { name: "show_picture", input: { subject, kind } } };
}

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type PortraitOutput = Awaited<ReturnType<typeof generatePortraitTool.handler>>;

function portrait(imageUrl?: string): PortraitOutput {
  return {
    requestId: "req",
    prompt: "fixture",
    entityType: "npc",
    message: imageUrl ? "Portrait generated." : "Portrait generation failed.",
    ...(imageUrl ? { imageUrl } : {}),
  };
}

function events(): Array<{ type: string; payload: Record<string, unknown> }> {
  return fixture.publish.mock.calls.map(([, event]) => event);
}

function stored(): SessionState {
  return JSON.parse(getSessionState(getDb(fixture.dbPath), sessionId)!) as SessionState;
}

function storedBeats(turn: number): GameFrame[] {
  const turnBeats = stored().worldState?.turnBeats as Record<string, GameFrame[]> | undefined;
  return turnBeats?.[String(turn)] ?? [];
}

/** The text of every tool result the model was handed, across its calls. */
function toolResultsSeen(model: MockLanguageModelV3): string {
  return JSON.stringify(model.doStreamCalls.map((call) => call.prompt));
}

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  // A configured provider: the picture is generated (by the spied tools).
  vi.stubEnv("PIXELGEN_URL", "http://pixelgen.fixture");
  vi.stubEnv("IMAGE_API_URL", "");
  sessionId = `show-picture-${++counter}`;
  const session = createEmptySession(sessionId, "Show picture fixture");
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
afterEach(() => {
  vi.unstubAllEnvs();
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

describe("show_picture in a frame turn", () => {
  it("adds one pending image beat, and the prose streams before the picture settles", async () => {
    const art = deferred<PortraitOutput>();
    const generate = vi.spyOn(generatePortraitTool, "handler").mockReturnValue(art.promise);
    scriptedModel([
      showPicture("the harbormaster, a scarred old woman in an oilskin coat"),
      {},
      { text: "The harbormaster looks you over." },
    ]);

    const result = await runFrameTurn(sessionId, { text: "Approach the harbormaster" });

    // Generation started during RESOLVE and is still running: the turn
    // committed without it.
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0]).toMatchObject({
      sessionId,
      name: "the harbormaster, a scarred old woman in an oilskin coat",
    });
    const images = result.beats.filter((b) => b.beatKind === "image");
    expect(images).toHaveLength(1);
    const [beat] = images;
    expect(beat.id).toBe(`${result.frame.id}-picture`);
    expect(beat.picture).toEqual({
      image: { url: null, status: "pending" },
      subject: "the harbormaster, a scarred old woman in an oilskin coat",
    });
    expect(beat.narration).toBe("");
    // The narration beat stands for the turn and stays last.
    expect(result.beats.at(-1)?.id).toBe(result.frame.id);
    expect(result.frame.narration).toBe("The harbormaster looks you over.");
    expect(result.frame.picture).toBeUndefined();
    expect(
      storedBeats(result.frame.turn).find((b) => b.id === beat.id)?.picture?.image.status
    ).toBe("pending");

    const typesBefore = events().map((e) => e.type);
    expect(typesBefore).toContain("FRAME_NARRATION_DELTA");
    expect(typesBefore).toContain("FRAME_TURN_FINISHED");
    expect(typesBefore).not.toContain("FRAME_IMAGE_READY");

    // The art lands after NARRATE and the commit.
    art.resolve(portrait("/api/media/fixture/portrait.png"));
    await vi.waitFor(() => expect(events().map((e) => e.type)).toContain("FRAME_IMAGE_READY"));
    const types = events().map((e) => e.type);
    expect(types.indexOf("FRAME_NARRATION_DELTA")).toBeLessThan(types.indexOf("FRAME_IMAGE_READY"));
    const ready = events().find((e) => e.type === "FRAME_IMAGE_READY")!;
    expect(ready.payload).toMatchObject({
      frameId: beat.id,
      url: "/api/media/fixture/portrait.png",
    });
    expect(storedBeats(result.frame.turn).find((b) => b.id === beat.id)?.picture?.image).toEqual({
      url: "/api/media/fixture/portrait.png",
      status: "ready",
    });
  });

  it("refuses a second call in the turn and adds no second beat", async () => {
    const generate = vi
      .spyOn(generatePortraitTool, "handler")
      .mockResolvedValue(portrait("/api/media/fixture/one.png"));
    const items = vi.spyOn(generateItemArtTool, "handler");
    const model = scriptedModel([
      showPicture("a hulking dock guard"),
      showPicture("a brass sextant", "object"),
      {},
      { text: "The guard steps aside." },
    ]);

    const result = await runFrameTurn(sessionId, { text: "Push past" });

    expect(result.beats.filter((b) => b.beatKind === "image")).toHaveLength(1);
    expect(result.beats.find((b) => b.beatKind === "image")?.picture?.subject).toBe(
      "a hulking dock guard"
    );
    expect(generate).toHaveBeenCalledTimes(1);
    expect(items).not.toHaveBeenCalled();
    // The GM saw the refusal as the second call's result.
    expect(toolResultsSeen(model)).toContain("one picture per turn");
    expect(storedBeats(result.frame.turn).filter((b) => b.beatKind === "image")).toHaveLength(1);
  });

  it("settles a failed picture `none`: the turn commits and nothing errors", async () => {
    const art = deferred<PortraitOutput>();
    vi.spyOn(generatePortraitTool, "handler").mockReturnValue(art.promise);
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    scriptedModel([showPicture("a drowned sailor", "creature"), {}, { text: "It lurches up." }]);

    const result = await runFrameTurn(sessionId, { text: "Look into the water" });
    const beat = result.beats.find((b) => b.beatKind === "image")!;
    expect(beat.picture?.image.status).toBe("pending");

    art.reject(new Error("pixelgen exploded"));
    await vi.waitFor(() =>
      expect(events().map((e) => e.type)).toContain("FRAME_IMAGE_UNAVAILABLE")
    );

    const unavailable = events().find((e) => e.type === "FRAME_IMAGE_UNAVAILABLE")!;
    expect(unavailable.payload).toEqual({ frameId: beat.id });
    expect(storedBeats(result.frame.turn).find((b) => b.id === beat.id)?.picture?.image).toEqual({
      url: null,
      status: "none",
    });
    // The turn committed normally, and no error went out.
    expect(stored().worldState?.frameTurn).toBe(result.frame.turn);
    expect((stored().worldState?.lastFrame as GameFrame | undefined)?.id).toBe(result.frame.id);
    const finishedEvents = events().filter((e) => e.type === "FRAME_TURN_FINISHED");
    expect(finishedEvents.map((e) => e.payload.status)).toEqual(["ok"]);
    expect(events().some((e) => e.payload?.status === "error")).toBe(false);
    errorLog.mockRestore();
  });

  it("refuses the call with no beat when no image provider is configured", async () => {
    vi.stubEnv("PIXELGEN_URL", "");
    vi.stubEnv("IMAGE_API_URL", "");
    const generate = vi.spyOn(generatePortraitTool, "handler");
    const model = scriptedModel([showPicture("a lighthouse keeper"), {}, { text: "He nods." }]);

    const result = await runFrameTurn(sessionId, { text: "Greet the keeper" });

    expect(result.beats.some((b) => b.beatKind === "image")).toBe(false);
    expect(generate).not.toHaveBeenCalled();
    expect(toolResultsSeen(model)).toContain("no art configured");
  });
});

describe("show_picture in a turn paused at DECIDE", () => {
  it("waits with the pause before the decision beat, settles there, and commits on resume", async () => {
    const art = deferred<PortraitOutput>();
    vi.spyOn(generatePortraitTool, "handler").mockReturnValue(art.promise);
    scriptedModel([
      showPicture("a rusted lock"),
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);

    const paused = await runFrameTurn(
      sessionId,
      { text: "Pick the lock" },
      { pauseForDecisions: true }
    );
    expect(paused.frame.awaiting?.kind).toBe("push");
    // The decision beat stays last; the picture sits just before it.
    expect(paused.beats.map((b) => b.beatKind)).toEqual(["image", "outcome"]);
    const pictureId = paused.beats[0].id;

    // The art lands while the turn is paused: it settles the paused beat.
    art.resolve(portrait("/api/media/fixture/lock.png"));
    await vi.waitFor(() => expect(events().map((e) => e.type)).toContain("FRAME_IMAGE_READY"));
    const pending = PendingTurnSchema.parse(stored().worldState?.pendingTurn);
    expect(pending.beats[0].picture?.image).toEqual({
      url: "/api/media/fixture/lock.png",
      status: "ready",
    });

    scriptedModel([{ text: "The pick slips." }]);
    const { frame, beats } = await resumePendingTurn(stored(), pending, [
      { toolName: "push_roll", output: { declined: true } },
    ]);
    // The narration beat keeps the id every beat of the turn was cut from.
    expect(pictureId).toBe(`${frame.id}-picture`);
    expect(beats.map((b) => b.beatKind)).toEqual(["image", "outcome", "narration"]);
    expect(storedBeats(frame.turn)[0].picture?.image.status).toBe("ready");
  });
});

describe("show_picture settling while a paused turn resumes", () => {
  it("commits the picture stored on the pause, not the stale copy the resume was handed", async () => {
    const art = deferred<PortraitOutput>();
    vi.spyOn(generatePortraitTool, "handler").mockReturnValue(art.promise);
    scriptedModel([
      showPicture("a rusted lock"),
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    await runFrameTurn(sessionId, { text: "Pick the lock" }, { pauseForDecisions: true });

    // The resume reads the pause while the picture is still pending…
    const session = stored();
    const stale = PendingTurnSchema.parse(session.worldState?.pendingTurn);
    expect(stale.beats[0].picture?.image.status).toBe("pending");
    // …and the art lands before the resume commits.
    art.resolve(portrait("/api/media/fixture/lock.png"));
    await vi.waitFor(() => expect(events().map((e) => e.type)).toContain("FRAME_IMAGE_READY"));

    scriptedModel([{ text: "The pick slips." }]);
    const { frame, beats } = await resumePendingTurn(session, stale, [
      { toolName: "push_roll", output: { declined: true } },
    ]);

    const ready = { url: "/api/media/fixture/lock.png", status: "ready" };
    expect(beats[0].picture?.image).toEqual(ready);
    expect(storedBeats(frame.turn)[0].picture?.image).toEqual(ready);
  });
});

describe("show_picture settling while a decision's tool runs", () => {
  it("keeps the picture that settled before the answer was recorded", async () => {
    const art = deferred<PortraitOutput>();
    vi.spyOn(generatePortraitTool, "handler").mockReturnValue(art.promise);
    scriptedModel([
      showPicture("a rusted lock"),
      {
        call: {
          name: "roll_test",
          input: { sessionId, characterId: "hero", ability: "WIT", difficulty: "extreme" },
        },
      },
      {},
    ]);
    const paused = await runFrameTurn(
      sessionId,
      { text: "Pick the lock" },
      { pauseForDecisions: true }
    );
    const decisionId = paused.frame.awaiting?.decisionId;
    expect(decisionId).toBeDefined();
    expect(
      PendingTurnSchema.parse(stored().worldState?.pendingTurn).beats[0].picture?.image.status
    ).toBe("pending");

    const ready = { url: "/api/media/fixture/lock.png", status: "ready" };
    scriptedModel([{ text: "The pick slips." }]);
    // The decision reads the pause (picture pending), then the art lands
    // while its push runs — between that read and the answer's write.
    const result = await runFrameDecision(
      sessionId,
      { decisionId: decisionId!, choice: "push" },
      {
        executeTool: async ({ execute }) => {
          art.resolve(portrait(ready.url));
          await vi.waitFor(() =>
            expect(
              PendingTurnSchema.parse(stored().worldState?.pendingTurn).beats[0].picture?.image
            ).toEqual(ready)
          );
          return execute();
        },
      }
    );

    expect("rethink" in result).toBe(false);
    const { frame, beats } = result as Awaited<ReturnType<typeof resumePendingTurn>>;
    expect(beats[0].picture?.image).toEqual(ready);
    expect(storedBeats(frame.turn)[0].picture?.image).toEqual(ready);
  });
});

describe("show_picture before a held roll (#577 S4)", () => {
  it("still holds the desperate roll for Roll or Rethink, and drops the picture", async () => {
    const art = deferred<PortraitOutput>();
    vi.spyOn(generatePortraitTool, "handler").mockReturnValue(art.promise);
    scriptedModel([
      showPicture("a crumbling ledge"),
      {
        call: {
          name: "roll_test",
          input: {
            sessionId,
            characterId: "hero",
            ability: "WIT",
            difficulty: "hard",
            position: "desperate",
          },
        },
      },
    ]);

    const { frame, beats } = await runFrameTurn(
      sessionId,
      { text: "Leap the chasm" },
      { stakesConfirm: "desperate" }
    );

    expect(frame.beatKind).toBe("stakes");
    expect(beats.map((b) => b.beatKind)).toEqual(["stakes"]);
    const pending = PendingTurnSchema.parse(stored().worldState?.pendingTurn);
    expect(pending.phase).toBe("stakes");
    // The dice never rolled.
    expect(stored().rng).toEqual({ seed: 1, cursor: 0 });

    // The abandoned picture announces nothing when its art lands.
    art.resolve(portrait("/api/media/fixture/ledge.png"));
    await new Promise((r) => setTimeout(r, 20));
    expect(events().map((e) => e.type)).not.toContain("FRAME_IMAGE_READY");
  });
});

/** Set the stored pause's picture on beat `beatId`. */
function setStoredPicture(
  beatId: string,
  image: { url: string | null; status: "pending" | "ready" }
) {
  return getSessionManager().mutate(sessionId, (current) => {
    const pending = PendingTurnSchema.parse(current.worldState?.pendingTurn);
    const beats = pending.beats.map((b) =>
      b.id === beatId && b.picture ? { ...b, picture: { ...b.picture, image } } : b
    );
    current.worldState = {
      ...(current.worldState ?? {}),
      pendingTurn: PendingTurnSchema.parse({ ...pending, beats }),
    };
  });
}

describe("a picture settling while a STAKES pause waits (#1398)", () => {
  it("Roll keeps the settled picture in the stored pause and continues over it", async () => {
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: {
            sessionId,
            characterId: "hero",
            ability: "WIT",
            difficulty: "hard",
            position: "desperate",
          },
        },
      },
    ]);
    const paused = await runFrameTurn(
      sessionId,
      { text: "Leap the chasm" },
      { stakesConfirm: "desperate" }
    );
    const decisionId = paused.frame.awaiting?.decisionId;
    expect(paused.frame.beatKind).toBe("stakes");
    expect(decisionId).toBeDefined();

    // The pause holds an image beat whose picture still waits…
    const stakesBeat = PendingTurnSchema.parse(stored().worldState?.pendingTurn).beats[0];
    const { awaiting: _awaiting, ...beat } = stakesBeat;
    const pictureId = `${paused.frame.id}-picture`;
    const imageBeat: GameFrame = {
      ...beat,
      id: pictureId,
      beatKind: "image",
      narration: "",
      picture: { image: { url: null, status: "pending" }, subject: "a crumbling ledge" },
    };
    const setPicture = (image: { url: string | null; status: "pending" | "ready" }) =>
      getSessionManager().mutate(sessionId, (current) => {
        const pending = PendingTurnSchema.parse(current.worldState?.pendingTurn);
        const beats = pending.beats.some((b) => b.id === pictureId)
          ? pending.beats.map((b) =>
              b.id === pictureId && b.picture ? { ...b, picture: { ...b.picture, image } } : b
            )
          : [...pending.beats, { ...imageBeat, picture: { ...imageBeat.picture!, image } }];
        current.worldState = {
          ...(current.worldState ?? {}),
          pendingTurn: PendingTurnSchema.parse({ ...pending, beats }),
        };
      });
    await setPicture({ url: null, status: "pending" });

    // …and settles after the Roll read the pause, while the held roll runs.
    const ready = { url: "/api/media/fixture/ledge.png", status: "ready" as const };
    let storedAtContinue: unknown;
    vi.mocked(continuePendingTurn).mockImplementationOnce(async (...args) => {
      storedAtContinue = stored().worldState?.pendingTurn;
      const actual = await vi.importActual<typeof import("../executor")>("../executor");
      return actual.continuePendingTurn(...args);
    });
    scriptedModel([{ text: "You leap." }, {}]);
    await runFrameDecision(
      sessionId,
      { decisionId: decisionId!, choice: "roll" },
      {
        executeTool: async ({ execute }) => {
          await setPicture(ready);
          return execute();
        },
      }
    );

    // The recorded roll did not revert the stored picture to `pending`…
    const recorded = PendingTurnSchema.parse(storedAtContinue);
    expect(recorded.answer?.choice).toBe("roll");
    expect(recorded.beats.find((b) => b.id === pictureId)?.picture?.image).toEqual(ready);
    // …and the continuation was handed the settled picture, not the stale read.
    const continued = vi.mocked(continuePendingTurn).mock.calls[0][1];
    expect(continued.beats.find((b) => b.id === pictureId)?.picture?.image).toEqual(ready);
  });

  it("a reused roll continues over the picture stored on the pause", async () => {
    scriptedModel([
      {
        call: {
          name: "roll_test",
          input: {
            sessionId,
            characterId: "hero",
            ability: "WIT",
            difficulty: "hard",
            position: "desperate",
          },
        },
      },
    ]);
    const paused = await runFrameTurn(
      sessionId,
      { text: "Leap the chasm" },
      { stakesConfirm: "desperate" }
    );
    const decisionId = paused.frame.awaiting!.decisionId;
    const pictureId = `${paused.frame.id}-picture`;
    const ready = { url: "/api/media/fixture/ledge.png", status: "ready" as const };

    // A Roll whose continuation failed: the roll is recorded, the turn still
    // paused, and its picture settled in storage since.
    vi.mocked(continuePendingTurn).mockRejectedValueOnce(new Error("narration failed"));
    scriptedModel([]);
    await expect(runFrameDecision(sessionId, { decisionId, choice: "roll" })).rejects.toThrow(
      "narration failed"
    );
    await getSessionManager().mutate(sessionId, (current) => {
      const pending = PendingTurnSchema.parse(current.worldState?.pendingTurn);
      const { awaiting: _awaiting, ...beat } = pending.beats[0];
      const imageBeat: GameFrame = {
        ...beat,
        id: pictureId,
        beatKind: "image",
        narration: "",
        picture: { image: ready, subject: "a crumbling ledge" },
      };
      current.worldState = {
        ...(current.worldState ?? {}),
        pendingTurn: PendingTurnSchema.parse({ ...pending, beats: [...pending.beats, imageBeat] }),
      };
    });

    // The request runs again: it reads the pause with the picture still
    // waiting, and the art lands once the decision is under way.
    await setStoredPicture(pictureId, { url: null, status: "pending" });
    const manager = getSessionManager();
    const read = manager.get.bind(manager);
    let underway = false;
    vi.spyOn(manager, "get").mockImplementation(async (id) => {
      if (underway) {
        underway = false;
        await setStoredPicture(pictureId, ready);
      }
      return read(id);
    });
    vi.mocked(continuePendingTurn).mockResolvedValueOnce(paused);
    await runFrameDecision(
      sessionId,
      { decisionId, choice: "roll" },
      { onExecutionStart: () => (underway = true) }
    );

    const continued = vi.mocked(continuePendingTurn).mock.calls.at(-1)![1];
    expect(continued.answer?.choice).toBe("roll");
    expect(continued.beats.find((b) => b.id === pictureId)?.picture?.image).toEqual(ready);
  });
});

describe("withoutPendingArt", () => {
  it("reads a stored pending picture back as none", () => {
    const beat = {
      id: "frame-1-x-picture",
      image: { url: "/scene.png", status: "ready" },
      beatKind: "image",
      picture: { image: { url: null, status: "pending" }, subject: "a gull" },
    } as GameFrame;
    expect(withoutPendingArt(beat)).toMatchObject({
      image: { url: "/scene.png", status: "ready" },
      picture: { image: { url: null, status: "none" }, subject: "a gull" },
    });
  });
});

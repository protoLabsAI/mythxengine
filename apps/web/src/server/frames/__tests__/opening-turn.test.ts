/**
 * The opening turn is server-driven (KJ playtest): runFrameTurn with
 * `{ opening: true }` sends OPENING_TURN_PROMPT to the model as the user
 * message and commits the frame with no `playerInput` or
 * `playerCharacterId`, so the turn log never shows the prompt as the
 * player's line. Later turns replay it from frameHistory as the opening
 * prompt.
 *
 * Real SQLite and frame projection; the turn port is a fake that records
 * the request and narrates.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
  type GameFrame,
  type SessionState,
} from "@mythxengine/types";
import { closeSqliteConnections, getDb, getSessionState } from "@mythxengine/storage";
import { seedPlayers } from "./helpers/players";
import type { HostGMTurnPort, HostGMTurnRequest } from "../../gm-turn/host-turn";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-opening-turn-"));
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
const { runFrameTurn, OPENING_TURN_PROMPT } = await import("../executor");

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  vi.clearAllMocks();
  sessionId = `opening-${++counter}`;
  const session = createEmptySession(sessionId, "Opening fixture");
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
  // A human player who plays `hero`: a text turn would credit its line to them.
  await seedPlayers(createSqliteToolContext().sessions, sessionId);
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function stored(): SessionState {
  return JSON.parse(getSessionState(getDb(fixture.dbPath), sessionId)!) as SessionState;
}

/** A GM that reads the request, rolls nothing and narrates `narration`. */
function narratingPort(narration: string) {
  const seen: { request?: HostGMTurnRequest } = {};
  const port: HostGMTurnPort = {
    transport: "native",
    async run(request) {
      seen.request = request;
      request.stream.delta(narration);
      request.stream.flush();
      return {
        steps: [{ text: "", toolCalls: [], toolResults: [] }],
        narration,
        finishReason: "stop",
        outcome: "ok",
        toolsUsed: [],
        bookkeeping: [],
      };
    },
  };
  return { port, seen };
}

describe("the opening turn", () => {
  it("sends the opening prompt to the model and commits a frame with no player line", async () => {
    const { port, seen } = narratingPort("Fog rolls over the wharf.");

    const { frame, beats } = await runFrameTurn(sessionId, { opening: true }, { turnPort: port });

    expect(seen.request?.messages.at(-1)).toEqual({ role: "user", content: OPENING_TURN_PROMPT });
    expect(frame.turn).toBe(1);
    expect(frame.narration).toBe("Fog rolls over the wharf.");
    expect(frame).not.toHaveProperty("playerInput");
    expect(frame).not.toHaveProperty("playerCharacterId");
    for (const beat of beats) expect(beat).not.toHaveProperty("playerInput");
    const committed = (stored().worldState.frameHistory as GameFrame[]).at(-1);
    expect(committed?.id).toBe(frame.id);
    expect(committed).not.toHaveProperty("playerInput");
    expect(committed).not.toHaveProperty("playerCharacterId");
  });

  it("replays the opening turn as the opening prompt on the next turn", async () => {
    await runFrameTurn(
      sessionId,
      { opening: true },
      { turnPort: narratingPort("Fog rolls over the wharf.").port }
    );
    const { port, seen } = narratingPort("The pier creaks.");

    const { frame } = await runFrameTurn(
      sessionId,
      { text: "Walk to the pier" },
      { turnPort: port }
    );

    expect(seen.request?.messages).toEqual([
      { role: "user", content: OPENING_TURN_PROMPT },
      { role: "assistant", content: "Fog rolls over the wharf." },
      { role: "user", content: "Walk to the pier" },
    ]);
    expect(frame).toMatchObject({ playerInput: "Walk to the pier", playerCharacterId: "hero" });
  });

  it("replays a later frame with no player line as an unnamed action, not the opening prompt", async () => {
    const at = (turn: number, extra: Partial<GameFrame>): GameFrame => ({
      id: `seed-${turn}`,
      sessionId,
      turn,
      sceneType: "exploration",
      location: null,
      image: { url: null, status: "none" },
      party: [],
      clocks: [],
      revealedClockIds: [],
      leadsRevealed: [],
      actions: [],
      allowFreeText: true,
      hints: [],
      narration: "",
      ...extra,
    });
    await createSqliteToolContext().sessions.mutate(sessionId, (current) => {
      current.worldState = {
        ...(current.worldState ?? {}),
        frameTurn: 2,
        frameHistory: [
          at(1, { narration: "Opening.", playerInput: "Look around" }),
          at(2, { narration: "Later." }),
        ],
      };
    });
    const { port, seen } = narratingPort("Onward.");

    await runFrameTurn(sessionId, { text: "Go on" }, { turnPort: port });

    expect(seen.request?.messages).toEqual([
      { role: "user", content: "Look around" },
      { role: "assistant", content: "Opening." },
      { role: "user", content: "(the player acts)" },
      { role: "assistant", content: "Later." },
      { role: "user", content: "Go on" },
    ]);
  });
});

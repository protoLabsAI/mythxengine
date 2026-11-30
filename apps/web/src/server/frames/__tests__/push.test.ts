/**
 * runFramePush tests — the deterministic push interrupt (feel-report
 * §(b)3). Pushing the live frame's resolution runs push_roll directly
 * (no LLM), upgrades the persisted resolution (tier/total/margin/
 * summary), records the cost in `pushed`, refreshes the actor's party
 * snapshot, and replaces the frame in history. One push per roll.
 */

import { describe, it, expect, vi } from "vitest";
import type {
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  SessionState,
  GameFrame,
} from "@mythxengine/types";
import { DEFAULT_OUTCOME_THRESHOLDS } from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, determineOutcome } from "@mythxengine/engine";
import { FramePushError, runFramePush } from "../push";
import { createDatabase, initializeSchema, SqliteSessionManager } from "@mythxengine/storage";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function makeFrame(over: Partial<GameFrame["resolution"]> = {}): GameFrame {
  return {
    id: "frame-3-abc",
    sessionId: "s1",
    turn: 3,
    sceneType: "exploration",
    location: "Port Miriam",
    image: { url: null, status: "none" },
    narration: "The satchel spills open and the whistle blows.",
    party: [
      {
        id: "char-1",
        name: "Marlowe",
        hp: 7,
        maxHp: 7,
        conditions: [],
        isPlayer: true,
        portraitUrl: null,
        stress: { current: 0, max: 9 },
      },
    ],
    clocks: [],
    revealedClockIds: [],
    leadsRevealed: [],
    actions: [],
    allowFreeText: true,
    hints: [],
    resolution: {
      tier: "failure",
      summary: "Marlowe failed at WIT (hard, controlled)",
      testLabel: "WIT · DC 14",
      roll: { natural: 4, total: 8, margin: -6 },
      position: "controlled",
      effect: "great",
      gmMoves: [{ id: "offer_hard_bargain", label: "OFFER HARD BARGAIN" }],
      clocksTicked: [],
      pushAvailable: true,
      actorId: "char-1",
      ...over,
    },
  } as GameFrame;
}

function makeSession(frame: GameFrame, stress = 0): SessionState {
  return {
    metadata: {
      id: "s1",
      name: "Test Session",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    rng: { seed: 1, cursor: 0 },
    seq: 0,
    characters: {
      "char-1": {
        id: "char-1",
        name: "Marlowe",
        hp: { current: 7, max: 7 },
        stress: { current: stress, max: 9 },
        abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
      },
    },
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: { frameTurn: frame.turn, lastFrame: frame, frameHistory: [frame] },
    gameTime: { day: 1, hour: 8, minute: 0 },
    deadlines: [],
    currentLocationId: null,
  } as unknown as SessionState;
}

function makeCtx(session: SessionState) {
  const sessions = new Map<string, SessionState>([[session.metadata.id, session]]);

  const sessionManager: ISessionManager = {
    get: vi.fn(async (id: string) => structuredClone(sessions.get(id) ?? null)),
    getOrCreate: vi.fn(async (id: string) => structuredClone(sessions.get(id)!)),
    create: vi.fn(async (state: SessionState) => {
      sessions.set(state.metadata.id, structuredClone(state));
    }),
    save: vi.fn(async (state: SessionState) => {
      sessions.set(state.metadata.id, structuredClone(state));
    }),
    mutate: vi.fn(async (id: string, change) => {
      const current = structuredClone(sessions.get(id) ?? null);
      if (!current) return null;
      const next = (await change(current)) ?? current;
      sessions.set(id, structuredClone(next));
      return next;
    }),
    delete: vi.fn(async (id: string) => {
      sessions.delete(id);
    }),
    list: vi.fn(async () => Array.from(sessions.keys())),
    invalidate: vi.fn(),
    discard: vi.fn(),
  };

  const worldPackManager: IWorldPackManager = {
    get: vi.fn(async () => null),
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
  };

  return { ctx, sessions };
}

function tierFor(margin: number) {
  return determineOutcome(margin, 0, DEFAULT_OUTCOME_THRESHOLDS, { success: [], failure: [] });
}

describe("runFramePush", () => {
  it.each(["during tool completion", "during frame commit"])(
    "preserves concurrent art and state %s without repeating push effects",
    async (interleave) => {
      const directory = mkdtempSync(join(tmpdir(), "mythx-push-cas-"));
      const db = createDatabase(join(directory, "state.db"));
      initializeSchema(db);
      const writer = new SqliteSessionManager(db);
      const other = new SqliteSessionManager(db);
      try {
        const initial = makeSession(makeFrame());
        await writer.create(initial);
        const { ctx } = makeCtx(initial);
        ctx.sessions = writer;
        const concurrentArt = async () => {
          await other.mutate("s1", (state) => {
            state.flags = ["other writer"];
            const world = state.worldState as Record<string, unknown>;
            const frame = world.lastFrame as GameFrame;
            const updated = { ...frame, image: { status: "ready" as const, url: "/arrived.png" } };
            world.lastFrame = updated;
            world.frameHistory = [updated];
          });
        };
        if (interleave === "during tool completion") {
          ctx.getRules = vi.fn(async () => {
            await concurrentArt();
            return getDefaultRulesContext();
          });
        } else {
          const mutate = writer.mutate.bind(writer);
          let first = true;
          vi.spyOn(writer, "mutate").mockImplementation((id, change) =>
            mutate(id, async (state) => {
              const changed = await change(state);
              if (first) {
                first = false;
                await concurrentArt();
              }
              return changed;
            })
          );
        }
        const pushed = await runFramePush("s1", "frame-3-abc", ctx);
        expect(pushed.image).toEqual({ status: "ready", url: "/arrived.png" });
        const persisted = (await other.get("s1"))!;
        expect(persisted.flags).toEqual(["other writer"]);
        expect(persisted.characters["char-1"].stress?.current).toBe(2);
        expect(persisted.rng.cursor).toBe(1);
        expect(ctx.getRules).toHaveBeenCalledTimes(1);
        const history = persisted.worldState.frameHistory as GameFrame[];
        expect(history[0].image).toEqual(pushed.image);
        expect(history[0].resolution?.pushed).toEqual(pushed.resolution?.pushed);
      } finally {
        db.close();
        rmSync(directory, { recursive: true, force: true });
      }
    }
  );

  it("rejects a stale displayed frame before spending stress or advancing RNG", async () => {
    const { ctx, sessions } = makeCtx(makeSession(makeFrame()));
    const before = structuredClone(sessions.get("s1"));
    await expect(runFramePush("s1", "an-older-frame", ctx)).rejects.toMatchObject({
      status: 409,
    });
    expect(sessions.get("s1")).toEqual(before);
  });

  it("replaces the pushed frame's narration beat in the turn's stored beats", async () => {
    const frame = makeFrame();
    const outcome = { ...frame, id: "frame-3-abc-b0", beatKind: "outcome" as const };
    const session = makeSession(frame);
    session.worldState.turnBeats = { [frame.turn]: [outcome, frame] };
    const { ctx, sessions } = makeCtx(session);

    const updated = await runFramePush("s1", "frame-3-abc", ctx);

    const beats = (sessions.get("s1")!.worldState.turnBeats as Record<string, GameFrame[]>)[
      String(frame.turn)
    ];
    expect(beats).toEqual([
      { ...outcome, resolution: updated.resolution, party: updated.party },
      updated,
    ]);
  });

  it("upgrades only the pushed roll's outcome beat in a two-roll turn", async () => {
    const frame = makeFrame();
    const firstOutcome: GameFrame = {
      ...frame,
      id: "frame-3-abc-b0",
      beatKind: "outcome",
      narration: "",
      resolution: {
        ...frame.resolution!,
        tier: "success",
        summary: "Marlowe succeeded at GRIT",
        roll: { natural: 15, total: 17, margin: 3 },
        gmMoves: [],
        pushAvailable: false,
      },
    };
    const lastOutcome: GameFrame = {
      ...frame,
      id: "frame-3-abc-b1",
      beatKind: "outcome",
      narration: "",
    };
    const narration: GameFrame = { ...frame, beatKind: "narration" };
    const session = makeSession(narration);
    session.worldState.turnBeats = { [frame.turn]: [firstOutcome, lastOutcome, narration] };
    const { ctx, sessions } = makeCtx(session);

    const updated = await runFramePush("s1", "frame-3-abc", ctx);

    const history = sessions.get("s1")!.worldState.frameHistory as GameFrame[];
    const beats = (sessions.get("s1")!.worldState.turnBeats as Record<string, GameFrame[]>)[
      String(frame.turn)
    ];
    expect(beats).toHaveLength(3);
    expect(beats[0]).toEqual(firstOutcome);
    expect(beats[1].id).toBe("frame-3-abc-b1");
    expect(beats[1].beatKind).toBe("outcome");
    expect(beats[1].resolution).toEqual(updated.resolution);
    expect(beats[1].resolution).toEqual(history[history.length - 1].resolution);
    expect(beats[1].resolution?.pushAvailable).toBe(false);
    expect(beats[1].resolution?.pushed).toBeDefined();
    expect(beats[1].resolution?.roll.total).not.toBe(frame.resolution!.roll.total);
    expect(beats[2]).toEqual(updated);
  });

  it("upgrades the persisted resolution and records the push cost", async () => {
    const frame = makeFrame();
    const session = makeSession(frame);
    const { ctx, sessions } = makeCtx(session);

    const updated = await runFramePush("s1", "frame-3-abc", ctx);

    const res = updated.resolution!;
    expect(res.pushed).toBeDefined();
    expect(res.pushed!.stressCost).toBe(2);
    expect(res.pushAvailable).toBe(false);
    expect(res.roll.margin).toBe(-6 + res.pushed!.bonus);
    expect(res.roll.total).toBe(8 + res.pushed!.bonus);
    expect(res.tier).toBe(tierFor(res.roll.margin!));
    expect(res.summary).toContain("pushed");

    // Actor's party snapshot shows the spent stress immediately.
    expect(updated.party[0].stress).toEqual({ current: 2, max: 9 });

    // Persisted: lastFrame and the history copy both upgraded.
    const saved = sessions.get("s1")!;
    const world = saved.worldState as Record<string, unknown>;
    expect((world.lastFrame as GameFrame).resolution?.pushed).toBeDefined();
    expect((world.frameHistory as GameFrame[])[0].resolution?.pushed).toBeDefined();
  });

  it("drops the partial/failure GM moves when the push clears into success", async () => {
    // Margin -1: any bonus lands ≥ 0 → success.
    const frame = makeFrame({ roll: { natural: 13, total: 13, margin: -1 }, tier: "partial" });
    const session = makeSession(frame);
    const { ctx } = makeCtx(session);

    const updated = await runFramePush("s1", "frame-3-abc", ctx);

    expect(updated.resolution!.tier).toBe("success");
    expect(updated.resolution!.gmMoves).toEqual([]);
  });

  it("records trauma when the push breaks the actor", async () => {
    const frame = makeFrame();
    const session = makeSession(frame, 8); // 8 + 2 > 9 → trauma certain
    const { ctx } = makeCtx(session);

    const updated = await runFramePush("s1", "frame-3-abc", ctx);

    expect(updated.resolution!.pushed!.traumaGained).toBe("Pushed Too Far");
    expect(updated.party[0].trauma?.length).toBe(1);
  });

  it("marks execution started before a push save can fail with partial state", async () => {
    const frame = makeFrame();
    const { ctx, sessions } = makeCtx(makeSession(frame));
    let executionBegan = false;
    ctx.sessions.save = vi.fn(async (state: SessionState) => {
      // Model a driver that committed the stress/RNG write but lost the
      // response before the frame-upgrade write could run.
      sessions.set(state.metadata.id, structuredClone(state));
      throw new Error("connection lost after commit");
    });

    await expect(
      runFramePush("s1", frame.id, ctx, { onExecutionStart: () => (executionBegan = true) })
    ).rejects.toThrow("connection lost after commit");
    expect(executionBegan).toBe(true);
    // The failed push drops the session's cached snapshot (#828)
    expect(ctx.sessions.discard).toHaveBeenCalledWith("s1");
    expect(sessions.get("s1")!.characters["char-1"].stress?.current).toBe(2);
    expect(
      ((sessions.get("s1")!.worldState as Record<string, unknown>).lastFrame as GameFrame)
        .resolution?.pushed
    ).toBeUndefined();
  });

  it("refuses with 409, before execution starts, in a world that doesn't spend stress", async () => {
    const { ctx, sessions } = makeCtx(makeSession(makeFrame()));
    ctx.getRules = vi.fn(async () =>
      createRulesContext({ mechanics: { fitd: { stressSpends: false } } })
    );
    const before = structuredClone(sessions.get("s1"));
    let executionBegan = false;

    await expect(
      runFramePush("s1", "frame-3-abc", ctx, { onExecutionStart: () => (executionBegan = true) })
    ).rejects.toMatchObject({ name: "FramePushError", status: 409 });
    expect(executionBegan).toBe(false);
    expect(sessions.get("s1")).toEqual(before);
  });

  it("rejects a second push of the same roll with 409", async () => {
    const frame = makeFrame();
    const session = makeSession(frame);
    const { ctx } = makeCtx(session);

    await runFramePush("s1", "frame-3-abc", ctx);
    await expect(runFramePush("s1", "frame-3-abc", ctx)).rejects.toMatchObject({
      name: "FramePushError",
      status: 409,
    });
  });

  it("rejects when the resolution is not pushable / absent / actorless", async () => {
    for (const over of [
      { pushAvailable: false },
      { actorId: undefined },
      { roll: { natural: 4, total: 8 } },
    ]) {
      const session = makeSession(makeFrame(over as Partial<GameFrame["resolution"]>));
      const { ctx } = makeCtx(session);
      await expect(runFramePush("s1", "frame-3-abc", ctx)).rejects.toBeInstanceOf(FramePushError);
    }
  });

  it("404s on unknown session", async () => {
    const { ctx } = makeCtx(makeSession(makeFrame()));
    await expect(runFramePush("nope", "frame-3-abc", ctx)).rejects.toMatchObject({ status: 404 });
  });
});

it("returns none for persisted pending art without preventing a live outcome from settling storage", async () => {
  const frame = makeFrame();
  frame.image = { url: null, status: "pending" };
  const { ctx, sessions } = makeCtx(makeSession(frame));
  const response = await runFramePush("s1", frame.id, ctx);
  expect(response.image).toEqual({ url: null, status: "none" });
  expect((sessions.get("s1")!.worldState.lastFrame as GameFrame).image.status).toBe("pending");
  expect(response.resolution?.pushed).toBeDefined();
});

/**
 * turn-log (#1291 M0b): toLogBlocks flattens beat frames into chat-log
 * blocks — player → beats (BeatReel order) → leads → bands → decision per
 * turn — with only the newest decision live and keys stable across calls.
 */
import { describe, expect, it } from "vitest";
import { GameFrameSchema, type GameFrame } from "@mythxengine/types";
import { pushTraumaText } from "../ConsequenceLines";
import {
  TurnLogBlockSchema,
  localPlayerCharacterId,
  pushBonusLabel,
  toLogBlocks,
} from "../turn-log";

function frame(input: Record<string, unknown>): GameFrame {
  return GameFrameSchema.parse({
    sessionId: "s1",
    sceneType: "exploration",
    location: "Undercroft",
    image: { url: null, status: "none" },
    narration: "",
    party: [],
    ...input,
  });
}

const resolution = (extra: Record<string, unknown> = {}) => ({
  tier: "partial",
  summary: "The lock holds.",
  roll: { natural: 9, total: 12, margin: -2 },
  ...extra,
});

const PUSH = {
  kind: "push",
  decisionId: "dec-push-1",
  actorId: "pc-1",
  bonusDice: 2,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.5,
  traumaCertain: false,
};

const RESIST = {
  kind: "resist",
  decisionId: "dec-resist-3",
  actorId: "pc-1",
  severity: "2 harm",
  stressMin: 1,
  stressMax: 2,
  traumaCertain: false,
};

const LEAD = {
  id: "lead-ledger",
  information: "The ledger names the harbourmaster.",
  targetSituationName: "The Harbour Office",
  discoveryMethod: "searched the desk",
};

const DIALOGUE = { npcName: "Mara", text: "You're late.", responses: [] };
const COMBAT = {
  round: 1,
  enemies: [],
  initiative: [{ id: "pc-1", name: "Rook", isEnemy: false }],
};

// Turn 1: outcome beat (ticks a clock) + narration beat, a lead, a dialogue band.
const turn1 = [
  frame({
    id: "f1-b0",
    turn: 1,
    playerInput: "Search the desk",
    beatKind: "outcome",
    resolution: resolution({
      clocksTicked: [{ clockId: "c1", name: "Alarm", previousStage: 0, currentStage: 1 }],
    }),
    leadsRevealed: [LEAD],
    dialogue: DIALOGUE,
  }),
  frame({
    id: "f1",
    turn: 1,
    playerInput: "Search the desk",
    beatKind: "narration",
    narration: "Papers scatter.",
    sceneType: "dialogue",
    leadsRevealed: [LEAD],
    dialogue: DIALOGUE,
  }),
];

// Turn 2: an outcome offering a push, then the pushed outcome and prose; combat band.
const turn2 = [
  frame({
    id: "f2-b0",
    turn: 2,
    playerInput: "Force the door",
    beatKind: "outcome",
    resolution: resolution(),
    awaiting: PUSH,
  }),
  frame({
    id: "f2-b1",
    turn: 2,
    playerInput: "Force the door",
    beatKind: "outcome",
    resolution: resolution({
      tier: "success",
      pushed: { bonus: 4, stressCost: 2, traumaGained: "Paranoid" },
    }),
  }),
  frame({
    id: "f2",
    turn: 2,
    playerInput: "Force the door",
    beatKind: "narration",
    narration: "The door gives.",
    sceneType: "combat",
    combat: COMBAT,
    awaiting: RESIST,
  }),
];

// Turn 3: one narration beat closing on an open resist decision.
const turn3 = [
  frame({
    id: "f3",
    turn: 3,
    playerInput: "Hold the line",
    beatKind: "narration",
    narration: "Steel rings.",
    awaiting: { ...RESIST, decisionId: "dec-resist-4" },
  }),
];

const history = [...turn1, ...turn2, ...turn3];

describe("toLogBlocks", () => {
  it("orders each turn player → beats (BeatReel order) → lead → bands → decision", () => {
    const blocks = toLogBlocks(history, {});
    expect(blocks.map((b) => `${b.turn}:${b.kind}`)).toEqual([
      "1:player",
      "1:outcome",
      "1:consequence",
      "1:prose",
      "1:lead",
      "1:dialogue",
      "2:player",
      "2:outcome",
      "2:decision",
      "2:outcome",
      "2:consequence",
      "2:prose",
      "2:combat",
      "2:decision",
      "3:player",
      "3:prose",
      "3:decision",
    ]);
  });

  it("carries the data BeatReel's consequence lines draw", () => {
    const blocks = toLogBlocks(history, {});
    const consequences = blocks.filter((b) => b.kind === "consequence");
    expect(consequences[0]).toMatchObject({
      beatId: "f1-b0",
      pushed: undefined,
      clocksTicked: [{ clockId: "c1", name: "Alarm" }],
    });
    // History without stress costs carries no expression: the line shows the roll.
    expect(consequences[1]).toMatchObject({
      beatId: "f2-b1",
      pushed: { bonus: 4, stressCost: 2, traumaGained: "Paranoid" },
      pushBonusDice: undefined,
      clocksTicked: [],
    });
  });

  describe("the push line's bonus", () => {
    const costs = (expression: string) => ({
      push: 2,
      pushBonus: { expression },
      flashback: 2,
      resist: { min: 1, max: 3 },
      newTracker: { current: 0, max: 9 },
    });
    const pushedBeats = (offerCosts?: string, outcomeCosts?: string) => [
      frame({
        id: "p-b0",
        turn: 1,
        beatKind: "outcome",
        resolution: resolution(),
        awaiting: PUSH,
        ...(offerCosts ? { stressCosts: costs(offerCosts) } : {}),
      }),
      frame({
        id: "p-b1",
        turn: 1,
        beatKind: "outcome",
        resolution: resolution({ tier: "success", pushed: { bonus: 3, stressCost: 2 } }),
        ...(outcomeCosts ? { stressCosts: costs(outcomeCosts) } : {}),
      }),
    ];
    const pushLine = (beats: GameFrame[]) => {
      const block = toLogBlocks(beats, {}).find((b) => b.kind === "consequence");
      if (block?.kind !== "consequence" || !block.pushed) throw new Error("no push consequence");
      return pushTraumaText(block.pushed, block.pushBonusDice);
    };

    it('reads "+1d4" in a world whose push bonus is 1d4', () => {
      const beats = pushedBeats("1d4", "1d4");
      expect(pushBonusLabel(beats, 1)).toBe("1d4");
      expect(pushLine(beats)).toBe("Pushed · +1d4 · 2 stress");
    });

    it("takes the expression from the push offer, else from the outcome beat's own costs", () => {
      expect(pushBonusLabel(pushedBeats("2d4+1", "1d6"), 1)).toBe("2d4+1");
      expect(pushBonusLabel(pushedBeats(undefined, "1d4"), 1)).toBe("1d4");
    });

    it("shows the rolled bonus when no expression is available", () => {
      const beats = pushedBeats();
      expect(pushBonusLabel(beats, 1)).toBeUndefined();
      expect(pushLine(beats)).toBe("Pushed · +3 · 2 stress");
    });
  });

  it("collects a lead repeated across a turn's beats once", () => {
    const leads = toLogBlocks(history, {}).filter((b) => b.kind === "lead");
    expect(leads).toHaveLength(1);
    expect(leads[0]).toMatchObject({ lead: LEAD });
  });

  it("makes only the last frame's decision live", () => {
    const decisions = toLogBlocks(history, {}).filter((b) => b.kind === "decision");
    expect(decisions.map((d) => [d.turn, d.awaiting.decisionId, d.live])).toEqual([
      [2, "dec-push-1", false],
      [2, "dec-resist-3", false],
      [3, "dec-resist-4", true],
    ]);
  });

  it("puts the frame's playerCharacterId on the player block as actorId", () => {
    const beats = [
      frame({ id: "a", turn: 1, playerInput: "Listen", playerCharacterId: "pc-hero" }),
      frame({ id: "b", turn: 2, playerInput: "Wait" }),
    ];
    const players = toLogBlocks(beats).filter((b) => b.kind === "player");
    expect(players[0]).toMatchObject({ text: "Listen", actorId: "pc-hero" });
    expect(players[1]).not.toHaveProperty("actorId");
  });

  it("puts the local player's character on the pending line", () => {
    const beats = [
      frame({ id: "a", turn: 1, playerInput: "Listen", playerCharacterId: "pc-hero" }),
    ];
    expect(localPlayerCharacterId(beats)).toBe("pc-hero");
    expect(localPlayerCharacterId([])).toBeUndefined();
    const blocks = toLogBlocks(beats, {
      pendingPlayerLine: "Run",
      pendingPlayerActorId: localPlayerCharacterId(beats),
    });
    expect(blocks.at(-1)).toMatchObject({ kind: "player", text: "Run", actorId: "pc-hero" });
    expect(toLogBlocks([], { pendingPlayerLine: "Run" }).at(-1)).not.toHaveProperty("actorId");
  });

  it("adds a pending player line as the final block, and none for blank text", () => {
    const withPending = toLogBlocks(history, { pendingPlayerLine: "  Run for it  " });
    expect(withPending.at(-1)).toMatchObject({ kind: "player", turn: 4, text: "Run for it" });
    expect(withPending).toHaveLength(toLogBlocks(history, {}).length + 1);

    for (const blank of ["", "   \n\t", null, undefined]) {
      const blocks = toLogBlocks(history, { pendingPlayerLine: blank });
      expect(blocks.at(-1)?.kind).toBe("decision");
      expect(blocks).toHaveLength(toLogBlocks(history, {}).length);
    }

    expect(toLogBlocks([], { pendingPlayerLine: "Begin" })).toEqual([
      { kind: "player", turn: 0, key: "0:player:0", text: "Begin" },
    ]);
  });

  it("produces schema-valid blocks with unique keys, identical across calls", () => {
    const a = toLogBlocks(history, { pendingPlayerLine: "Next" });
    const b = toLogBlocks(history, { pendingPlayerLine: "Next" });
    for (const block of a) expect(TurnLogBlockSchema.parse(block)).toEqual(block);
    const keys = a.map((x) => x.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(b.map((x) => x.key)).toEqual(keys);
    expect(keys.slice(0, 3)).toEqual(["1:player:0", "1:outcome:0", "1:consequence:0"]);
    expect(
      a.find((x) => x.turn === 2 && x.kind === "outcome" && x.key.endsWith(":1"))
    ).toBeTruthy();
  });

  it("draws no block for a stakes beat beyond its decision, nor for empty prose or images", () => {
    const blocks = toLogBlocks(
      [
        frame({
          id: "f5-stakes",
          turn: 5,
          playerInput: "Pry the grate",
          beatKind: "stakes",
          awaiting: {
            kind: "stakes_confirm",
            decisionId: "dec-stakes-5",
            actorId: "pc-1",
            attempt: "Pry the grate",
            stakes: { position: "risky", effect: "standard" },
            traumaCertain: false,
          },
        }),
      ],
      {}
    );
    expect(blocks.map((b) => b.kind)).toEqual(["player", "decision"]);
    expect(blocks[1]).toMatchObject({ live: true });
    expect(toLogBlocks(history, {}).some((b) => b.kind === "image")).toBe(false);
  });

  it("emits a turn-0 projection's narration with no player line", () => {
    const blocks = toLogBlocks([frame({ id: "f0", turn: 0, narration: "You wake." })], {});
    expect(blocks).toEqual([
      { kind: "prose", turn: 0, key: "0:prose:0", beatId: "f0", text: "You wake." },
    ]);
  });
});

describe("toLogBlocks image beats (#1291 M3.3)", () => {
  const PICTURE = {
    image: { url: null, status: "pending" },
    subject: "The drowned bell-ringer",
  };

  it("maps an image beat to an image block, in beat order", () => {
    const blocks = toLogBlocks(
      [
        frame({ id: "f7-b0", turn: 7, playerInput: "Wade in", narration: "The water is cold." }),
        frame({
          id: "f7-b1",
          turn: 7,
          playerInput: "Wade in",
          beatKind: "image",
          picture: PICTURE,
        }),
        frame({ id: "f7", turn: 7, playerInput: "Wade in", narration: "It turns to face you." }),
      ],
      {}
    );
    expect(blocks.map((b) => b.kind)).toEqual(["player", "prose", "image", "prose"]);
    expect(blocks[2]).toEqual({
      kind: "image",
      turn: 7,
      key: "7:image:0",
      beatId: "f7-b1",
      picture: PICTURE,
    });
    for (const block of blocks) expect(() => TurnLogBlockSchema.parse(block)).not.toThrow();
  });

  it("keeps an image beat's own line under its picture", () => {
    const blocks = toLogBlocks(
      [frame({ id: "f8", turn: 8, beatKind: "image", picture: PICTURE, narration: "Look." })],
      {}
    );
    expect(blocks.map((b) => b.kind)).toEqual(["image", "prose"]);
  });
});

describe("toLogBlocks scene cards (#1291 M2.2)", () => {
  const SHOP = {
    shopName: "The Brass Lantern",
    keeperName: "Ollo",
    keeperPortraitUrl: null,
    playerGold: 12,
    flavor: "",
    items: [],
  };
  const REST = { haven: "The Salt Cellar", options: [] };
  const close = (extra: Record<string, unknown>) =>
    frame({
      id: "f9",
      turn: 9,
      playerInput: "Look around",
      narration: "The room settles.",
      awaiting: RESIST,
      ...extra,
    });

  it.each([
    ["dialogue", { sceneType: "dialogue", dialogue: DIALOGUE }],
    ["shop", { sceneType: "shop", shop: SHOP }],
    ["rest", { sceneType: "rest", rest: REST }],
  ])("orders prose → %s card → decision", (kind, extra) => {
    const blocks = toLogBlocks([close(extra)]);
    expect(blocks.map((b) => b.kind)).toEqual(["player", "prose", kind, "decision"]);
  });

  it("draws a card only for its own scene type, as the bands did", () => {
    const blocks = toLogBlocks([
      close({ sceneType: "exploration", dialogue: DIALOGUE, shop: SHOP }),
    ]);
    expect(blocks.map((b) => b.kind)).toEqual(["player", "prose", "decision"]);
  });
});

describe("toLogBlocks combat cards (#1291 M2.3)", () => {
  const enemy = (id: string, hp: number) => ({ id, name: id, hp, maxHp: 8 });
  const combatFrame = (turn: number, enemies: ReturnType<typeof enemy>[]) =>
    frame({
      id: `c${turn}`,
      turn,
      playerInput: "Fight",
      narration: "Steel rings.",
      sceneType: "combat",
      combat: { round: turn, enemies, initiative: [] },
      awaiting: RESIST,
    });

  it("orders prose → combat card → decision", () => {
    const blocks = toLogBlocks([combatFrame(1, [enemy("a", 8)])]);
    expect(blocks.map((b) => b.kind)).toEqual(["player", "prose", "combat", "decision"]);
    for (const block of blocks) expect(TurnLogBlockSchema.safeParse(block).success).toBe(true);
  });

  it("carries each enemy's HP change since the previous combat card", () => {
    const blocks = toLogBlocks([
      combatFrame(1, [enemy("a", 8), enemy("b", 8)]),
      combatFrame(2, [enemy("a", 3), enemy("b", 8), enemy("c", 5)]),
      combatFrame(3, [enemy("a", 5), enemy("b", 0), enemy("c", 5)]),
    ]);
    const combats = blocks.filter((b) => b.kind === "combat");
    expect(combats.map((b) => b.hpChanges)).toEqual([{}, { a: -5 }, { a: 2, b: -8 }]);
  });

  it("starts a fresh fight with no HP changes after a turn out of combat", () => {
    const blocks = toLogBlocks([
      combatFrame(1, [enemy("a", 8)]),
      frame({ id: "q", turn: 2, playerInput: "Breathe", narration: "Quiet." }),
      combatFrame(3, [enemy("a", 4)]),
    ]);
    const combats = blocks.filter((b) => b.kind === "combat");
    expect(combats.map((b) => b.hpChanges)).toEqual([{}, {}]);
  });
});

describe("the opening turn", () => {
  // The server-driven opening turn commits without playerInput or
  // playerCharacterId: the log shows the GM's prose and no player row.
  it("renders prose with no player row", () => {
    const blocks = toLogBlocks([
      frame({ id: "open", turn: 1, beatKind: "narration", narration: "Fog on the wharf." }),
      frame({ id: "next", turn: 2, playerInput: "Walk to the pier", narration: "Boards creak." }),
    ]);
    expect(blocks.map((b) => [b.turn, b.kind])).toEqual([
      [1, "prose"],
      [2, "player"],
      [2, "prose"],
    ]);
    expect(blocks[0]).toMatchObject({ kind: "prose", text: "Fog on the wharf." });
  });
});

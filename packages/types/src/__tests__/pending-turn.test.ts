/**
 * The paused-turn contract (#863 S3, #577 S4): a turn pauses at DECIDE
 * (push/resist/… on a rolled outcome) or at STAKES (a desperate roll from
 * unstaked input, held unexecuted until the player says Roll or Rethink).
 */

import { describe, it, expect } from "vitest";
import {
  GameFrameSchema,
  PendingTurnAnswerSchema,
  PendingTurnSchema,
  type FrameAwaiting,
  type GameFrame,
  type PendingTurn,
} from "../frames.js";

const stakesConfirm = {
  kind: "stakes_confirm",
  decisionId: "d-stakes",
  actorId: "rook",
  attempt: "Leap the gap between the warehouse roofs",
  stakes: { position: "desperate", effect: "standard", ability: "DEX" },
  testLabel: "DEX · DC 14",
  traumaCertain: false,
} satisfies FrameAwaiting;

const pushOffer = {
  kind: "push",
  decisionId: "d-push",
  actorId: "rook",
  bonusDice: 1,
  stressCost: 2,
  bestReachableTier: "success",
  bestReachOdds: 0.42,
  traumaCertain: false,
} satisfies FrameAwaiting;

function beat(beatKind: GameFrame["beatKind"], awaiting: FrameAwaiting): GameFrame {
  return GameFrameSchema.parse({
    id: "frame-3-abc",
    sessionId: "s1",
    turn: 3,
    sceneType: "exploration",
    location: "Blackwater Wharf",
    image: { url: null, status: "none" },
    narration: "",
    party: [],
    beatKind,
    awaiting,
  });
}

const held = {
  toolCallId: "call-1",
  toolName: "roll_test",
  input: { sessionId: "s1", characterId: "rook", ability: "DEX", position: "desperate" },
} as const;

function stakesTurn(): Record<string, unknown> {
  return {
    turn: 3,
    phase: "stakes",
    requestId: "request-3",
    awaiting: stakesConfirm,
    beats: [beat("stakes", stakesConfirm)],
    toolResults: [],
    held,
  };
}

function decideTurn(): Record<string, unknown> {
  return {
    turn: 3,
    phase: "decide",
    requestId: "request-3",
    awaiting: pushOffer,
    beats: [beat("outcome", pushOffer)],
    toolResults: [{ toolCallId: "call-1", toolName: "roll_test", output: { total: 9 } }],
  };
}

describe("PendingTurnSchema", () => {
  it("parses a decide-phase turn as before", () => {
    const parsed = PendingTurnSchema.parse(decideTurn());
    expect(parsed.phase).toBe("decide");
  });

  it("parses a stakes-phase turn holding the unrolled call", () => {
    const parsed: PendingTurn = PendingTurnSchema.parse(stakesTurn());
    expect(parsed.phase).toBe("stakes");
    if (parsed.phase !== "stakes") throw new Error("expected stakes");
    expect(parsed.held).toEqual(held);
    expect(parsed.awaiting.kind).toBe("stakes_confirm");
  });

  it("accepts an attack as the held call", () => {
    const turn = { ...stakesTurn(), held: { ...held, toolName: "attack" } };
    expect(PendingTurnSchema.safeParse(turn).success).toBe(true);
  });

  it("rejects a stakes-phase turn without held", () => {
    const { held: _held, ...turn } = stakesTurn();
    expect(PendingTurnSchema.safeParse(turn).success).toBe(false);
  });

  it("rejects a decide-phase turn carrying held", () => {
    expect(PendingTurnSchema.safeParse({ ...decideTurn(), held }).success).toBe(false);
  });

  it("rejects a stakes-phase turn whose awaiting is a push offer", () => {
    const turn = { ...stakesTurn(), awaiting: pushOffer };
    expect(PendingTurnSchema.safeParse(turn).success).toBe(false);
  });

  it("rejects a held call for any tool but roll_test or attack", () => {
    const turn = { ...stakesTurn(), held: { ...held, toolName: "push_roll" } };
    expect(PendingTurnSchema.safeParse(turn).success).toBe(false);
  });

  it("rejects unknown keys on either phase and on held", () => {
    expect(PendingTurnSchema.safeParse({ ...decideTurn(), extra: 1 }).success).toBe(false);
    expect(PendingTurnSchema.safeParse({ ...stakesTurn(), extra: 1 }).success).toBe(false);
    const turn = { ...stakesTurn(), held: { ...held, extra: 1 } };
    expect(PendingTurnSchema.safeParse(turn).success).toBe(false);
  });

  it("rejects an unknown phase", () => {
    expect(PendingTurnSchema.safeParse({ ...decideTurn(), phase: "resolve" }).success).toBe(false);
  });
});

describe("PendingTurnAnswerSchema", () => {
  it("parses every choice, including roll", () => {
    for (const choice of ["push", "resist", "accept", "roll"]) {
      expect(PendingTurnAnswerSchema.parse({ choice })).toEqual({ choice });
    }
    expect(PendingTurnAnswerSchema.safeParse({ choice: "rethink" }).success).toBe(false);
  });
});

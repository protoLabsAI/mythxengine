/**
 * The #863 Phase 1 beat contract: a frame names its beat (`beatKind`) and
 * may carry one typed pending decision (`awaiting`); a phased turn answers
 * with a non-empty list of beats.
 */

import { describe, it, expect } from "vitest";
import {
  BeatKindSchema,
  FrameAwaitingSchema,
  FrameResolutionSchema,
  FrameTurnBeatsSchema,
  GameFrameSchema,
  OutcomeTierSchema,
  type FrameAwaiting,
  type GameFrame,
} from "../frames.js";

const baseFrame = {
  id: "frame-1-abc",
  sessionId: "s1",
  turn: 1,
  sceneType: "exploration",
  location: "Blackwater Wharf",
  image: { url: null, status: "none" },
  narration: "Fog rolls in off the water.",
  party: [],
} as const;

const variants: FrameAwaiting[] = [
  {
    kind: "stakes_confirm",
    decisionId: "d1",
    actorId: "rook",
    attempt: "Slip past the dockhand",
    stakes: { position: "risky", effect: "standard", ability: "WIT", skill: "stealth" },
    testLabel: "WIT · DC 14",
    bestReachableTier: "critical_success",
    traumaCertain: false,
  },
  {
    kind: "push",
    decisionId: "d2",
    actorId: "rook",
    bonusDice: 1,
    stressCost: 2,
    bestReachableTier: "success",
    bestReachOdds: 0.42,
    traumaCertain: false,
  },
  {
    kind: "resist",
    decisionId: "d3",
    actorId: "rook",
    severity: "severe",
    stressMin: 1,
    stressMax: 3,
    traumaCertain: true,
  },
  {
    kind: "bargain",
    decisionId: "d4",
    actorId: "rook",
    offer: "You make the jump, but the harbor watch hears you.",
    cost: { clockId: "harbor-watch", clockTicks: 1 },
  },
];

describe("BeatKindSchema / OutcomeTierSchema", () => {
  it("accepts every beat kind and rejects others", () => {
    for (const k of [
      "stakes",
      "outcome",
      "consequence",
      "narration",
      "activity",
      "reveal",
      "image",
    ]) {
      expect(BeatKindSchema.parse(k)).toBe(k);
    }
    expect(BeatKindSchema.safeParse("intent").success).toBe(false);
  });

  it("FrameResolution.tier is the shared OutcomeTierSchema", () => {
    expect(FrameResolutionSchema.shape.tier).toBe(OutcomeTierSchema);
    expect(OutcomeTierSchema.options).toEqual([
      "critical_success",
      "success",
      "partial",
      "failure",
      "critical_failure",
    ]);
  });
});

describe("FrameAwaitingSchema", () => {
  it.each(variants.map((v) => [v.kind, v] as const))("parses the %s variant", (_kind, v) => {
    expect(FrameAwaitingSchema.parse(v)).toEqual(v);
  });

  it("rejects an unknown kind", () => {
    const r = FrameAwaitingSchema.safeParse({ ...variants[2], kind: "flashback" });
    expect(r.success).toBe(false);
  });

  it.each(variants.map((v) => [v.kind, v] as const))(
    "rejects an extra key on the %s variant",
    (_kind, v) => {
      expect(FrameAwaitingSchema.safeParse({ ...v, odds: 0.5 }).success).toBe(false);
    }
  );

  it("rejects an extra key inside the bargain cost", () => {
    const bargain = variants[3];
    if (bargain.kind !== "bargain") throw new Error("fixture order");
    const r = FrameAwaitingSchema.safeParse({
      ...bargain,
      cost: { ...bargain.cost, odds: 0.5 },
    });
    expect(r.success).toBe(false);
  });

  it("requires decisionId and actorId", () => {
    const { decisionId: _d, ...noDecision } = variants[1];
    const { actorId: _a, ...noActor } = variants[1];
    expect(FrameAwaitingSchema.safeParse(noDecision).success).toBe(false);
    expect(FrameAwaitingSchema.safeParse(noActor).success).toBe(false);
  });

  it("bounds push odds to [0, 1] and dice/stress to integers", () => {
    const push = variants[1];
    expect(FrameAwaitingSchema.safeParse({ ...push, bestReachOdds: 1.2 }).success).toBe(false);
    expect(FrameAwaitingSchema.safeParse({ ...push, bonusDice: 1.5 }).success).toBe(false);
  });
});

describe("GameFrameSchema beat fields", () => {
  it("parses a frame with no beatKind or awaiting (state-only projection)", () => {
    const frame: GameFrame = GameFrameSchema.parse(baseFrame);
    expect(frame.beatKind).toBeUndefined();
    expect(frame.awaiting).toBeUndefined();
  });

  it("carries beatKind and awaiting through a parse", () => {
    const frame = GameFrameSchema.parse({
      ...baseFrame,
      beatKind: "stakes",
      awaiting: variants[0],
    });
    expect(frame.beatKind).toBe("stakes");
    expect(frame.awaiting).toEqual(variants[0]);
  });

  it("rejects an unknown beatKind and a malformed awaiting", () => {
    expect(GameFrameSchema.safeParse({ ...baseFrame, beatKind: "intent" }).success).toBe(false);
    expect(
      GameFrameSchema.safeParse({ ...baseFrame, awaiting: { kind: "push", decisionId: "d" } })
        .success
    ).toBe(false);
  });
});

describe("image beats (#1291)", () => {
  const picture = {
    image: { url: null, status: "pending", prompt: "a scarred harbormaster" },
    subject: "the harbormaster",
  } as const;

  it("parses an image beat with a pending picture", () => {
    const frame = GameFrameSchema.parse({ ...baseFrame, beatKind: "image", picture });
    expect(frame.beatKind).toBe("image");
    expect(frame.picture).toEqual(picture);
  });

  it("rejects an image beat without a picture", () => {
    expect(GameFrameSchema.safeParse({ ...baseFrame, beatKind: "image" }).success).toBe(false);
  });

  it("rejects an image beat whose picture has no image", () => {
    expect(
      GameFrameSchema.safeParse({
        ...baseFrame,
        beatKind: "image",
        picture: { subject: "the harbormaster" },
      }).success
    ).toBe(false);
  });

  it("rejects a narration beat carrying a picture", () => {
    expect(
      GameFrameSchema.safeParse({ ...baseFrame, beatKind: "narration", picture }).success
    ).toBe(false);
  });

  it("rejects a picture on a frame with no beatKind", () => {
    expect(GameFrameSchema.safeParse({ ...baseFrame, picture }).success).toBe(false);
  });

  it("bounds the subject to 1..120 characters and rejects extra picture keys", () => {
    const at = (p: unknown) =>
      GameFrameSchema.safeParse({ ...baseFrame, beatKind: "image", picture: p }).success;
    expect(at({ ...picture, subject: "" })).toBe(false);
    expect(at({ ...picture, subject: "x".repeat(121) })).toBe(false);
    expect(at({ ...picture, subject: "x".repeat(120) })).toBe(true);
    expect(at({ ...picture, kind: "creature" })).toBe(false);
  });
});

describe("FrameTurnBeatsSchema", () => {
  it("parses a turn with beats", () => {
    const r = FrameTurnBeatsSchema.parse({
      turn: 3,
      beats: [
        { ...baseFrame, turn: 3, beatKind: "outcome" },
        { ...baseFrame, turn: 3, beatKind: "narration" },
      ],
    });
    expect(r.beats.map((b) => b.beatKind)).toEqual(["outcome", "narration"]);
  });

  it("rejects an empty beats array", () => {
    expect(FrameTurnBeatsSchema.safeParse({ turn: 3, beats: [] }).success).toBe(false);
  });

  it("takes the same turn as GameFrameSchema: a nonnegative integer", () => {
    const at = (turn: number) =>
      FrameTurnBeatsSchema.safeParse({
        turn,
        beats: [{ ...baseFrame, turn: 3, beatKind: "narration" }],
      }).success;
    expect(at(3)).toBe(true);
    expect(at(0)).toBe(true);
    expect(at(-1)).toBe(false);
    expect(at(1.5)).toBe(false);
  });
});

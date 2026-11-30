/**
 * Game Frame Contract
 *
 * The frame loop's envelope: one GameFrame per turn, rendered as a
 * composed retro screen (scene image + narration + scene-type band +
 * party HUD + action input) instead of a chat transcript. See
 * docs/frame-loop-design.md for the presentation model and
 * stories/4-GameFrame for the comps this contract feeds.
 *
 * Projection composes the existing snapshot schemas (CharacterSnapshot,
 * ClockSnapshot, TimeSnapshot) so the HUD speaks the same shapes the
 * rest of the frontend sync already uses.
 */

import { z } from "zod";
import { ItemRaritySchema } from "./game/items.js";
import { OutcomeTierSchema } from "./outcome-tier.js";
import { CharacterSnapshotSchema, ClockSnapshotSchema, TimeSnapshotSchema } from "./snapshots.js";

// ============================================================================
// Scene type
// ============================================================================

/**
 * Selects the frame's anatomy: shared chrome stays constant, the
 * center band + action affordances change per type. MVP set — loot,
 * travel, and investigation are added when the projector produces them.
 */
export const SceneTypeSchema = z.enum(["exploration", "combat", "dialogue", "shop", "rest"]);
export type SceneType = z.infer<typeof SceneTypeSchema>;

// ============================================================================
// Frame image
// ============================================================================

/**
 * Scene art slot. Frames never wait on image generation: a frame ships
 * with `status: "pending"` and the viewport swaps the image in when
 * generation lands (same flow as ImageCard executing→complete).
 * `pending` is never a resting state — it resolves to `ready` with the
 * art, or to `none` when no art is coming, which renders no viewport.
 */
export const FrameImageSchema = z.object({
  url: z.string().nullable(),
  status: z.enum(["pending", "ready", "none"]),
  /** Prompt used (or to be used) for generation — lets a client re-request. */
  prompt: z.string().optional(),
  caption: z.string().optional(),
});
export type FrameImage = z.infer<typeof FrameImageSchema>;

// ============================================================================
// Suggested actions
// ============================================================================

/**
 * Pre-roll stakes on a suggested action — position/effect framed
 * BEFORE the dice (feel-report §(b)1: "the desperate framing before
 * the roll is what made the failure fair"). The action bar renders
 * these as chips; `hint` stays the free-form fallback for actions
 * without structured stakes. A world without position and effect
 * (`mechanics.fitd.positionEffect: false`) sends just the test line.
 */
export const ActionStakesSchema = z.object({
  position: z.enum(["controlled", "risky", "desperate"]).optional(),
  effect: z.enum(["limited", "standard", "great"]).optional(),
  /** Ability tested, e.g. "WIT". */
  ability: z.string().optional(),
  /** Skill applied, e.g. "stealth". */
  skill: z.string().optional(),
  /** Difficulty as display text — a level name ("hard") or DC. */
  difficulty: z.string().optional(),
});
export type ActionStakes = z.infer<typeof ActionStakesSchema>;

/**
 * GM-curated affordances for this frame. `kind` mirrors the game-loop
 * protocol's PlayerActionCategory so dispatch stays one switch.
 */
export const SuggestedActionSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["move", "attack", "dialogue_choice", "use_item", "rest", "custom"]),
  /** Short mechanical context, e.g. "Kez — Finesse, risky". */
  hint: z.string().optional(),
  /** Structured stakes — preferred over `hint` when present. */
  stakes: ActionStakesSchema.optional(),
  disabled: z.boolean().default(false),
});
export type SuggestedAction = z.infer<typeof SuggestedActionSchema>;

// ============================================================================
// Resolution beat
// ============================================================================

/**
 * A GM move suggested by a resolution envelope. `id` is the GMMove
 * union value; `label` is display-ready ("OFFER HARD BARGAIN").
 */
export const FrameGMMoveSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
});
export type FrameGMMove = z.infer<typeof FrameGMMoveSchema>;

/**
 * A clock the resolution ticked. Stage numbers are 1-based ("stage N
 * of totalStages"), matching the clock tools' output convention.
 *
 * Hidden clocks (GM-state, `playerVisible: false`) arrive REDACTED:
 * `hidden: true`, name is the redaction glyph, and stage numbers /
 * narrative are absent — dread needs a channel ("▓▓▓▓▓ advances…")
 * but the doom text stays GM-only.
 */
export const FrameClockTickSchema = z.object({
  clockId: z.string(),
  name: z.string(),
  hidden: z.boolean().default(false),
  previousStage: z.number().optional(),
  currentStage: z.number().optional(),
  totalStages: z.number().optional(),
  reachedDoom: z.boolean().default(false),
  /** Stage narrative — the dramatic line for the beat. */
  narrative: z.string().optional(),
});
export type FrameClockTick = z.infer<typeof FrameClockTickSchema>;

export { OutcomeTierSchema, type OutcomeTier } from "./outcome-tier.js";

/**
 * The resolution beat — a direct projection of the roll_test / attack
 * envelope so the frame can stage the outcome (tier banner, named GM
 * move, clock ticks) instead of mulching it into narration. The frame
 * carries the LAST resolution of the turn; absent when the turn
 * resolved without dice.
 */
export const FrameResolutionSchema = z.object({
  tier: OutcomeTierSchema,
  /** Diegetic one-liner from the envelope. */
  summary: z.string(),
  /** What was attempted, for the card header (e.g. "WIT · DC 14" or "Iron Knife vs Enforcer"). */
  testLabel: z.string().optional(),
  roll: z.object({
    /** The dice alone; 0 is a real face on zero-based dice (d100 00–99). */
    natural: z.number().int().nonnegative(),
    /**
     * Natural plus modifiers: the engine's signed total. A penalty can take it
     * under zero (a natural 1 at -2 totals -1; a roll-under push subtracts its
     * bonus), and the card derives "needs N" from total and margin, so it is
     * never clipped.
     */
    total: z.number().int(),
    /**
     * Roll total minus difficulty; absent for attacks (not exposed). In a
     * roll-under world it is target minus total (≥ 0 still a success).
     */
    margin: z.number().int().optional(),
    /** Set in roll-under worlds: the roll has to come in at or under total + margin. */
    rollUnder: z.boolean().optional(),
  }),
  /** Absent in worlds without position and effect (mechanics.fitd.positionEffect). */
  position: z.enum(["controlled", "risky", "desperate"]).optional(),
  effect: z.enum(["limited", "standard", "great"]).optional(),
  /** Suggested GM moves on partial/failure — first is the primary offer. */
  gmMoves: z.array(FrameGMMoveSchema).default([]),
  clocksTicked: z.array(FrameClockTickSchema).default([]),
  /**
   * FitD meta-currency gate: the roll can be pushed. What a push costs and
   * adds is the world's (`GameFrame.stressCosts`), not a fixed 2 stress / +1d6.
   */
  pushAvailable: z.boolean().default(false),
  /** Resolved id of the character who rolled — the push interrupt acts on them. */
  actorId: z.string().optional(),
  /**
   * Set after the player pushes this resolution (the push interrupt):
   * tier/roll/summary above are already upgraded to the pushed values;
   * this block records what the push cost so the card can stage it.
   */
  pushed: z
    .object({
      bonus: z.number(),
      stressCost: z.number(),
      traumaGained: z.string().optional(),
    })
    .optional(),
  /**
   * The consequence carries damage the actor could still resist (the world's
   * per-severity resist cost, by resistance roll; `reduced` halves it, `absorbed` pays full stress AND takes the
   * hit). Set by the producer when a partial/failure's state delta shows damage
   * landing on the actor — a GM-side override may clear it. Feeds the RESIST
   * affordance (issue #578); absent = nothing to resist this beat.
   */
  resistable: z
    .object({
      /** How the offer reads on the chip ("2 harm — Dock Ganger's hook"). */
      severity: z.string(),
      /** The damage figure the resist would halve. */
      damage: z.number().optional(),
    })
    .optional(),
});
export type FrameResolution = z.infer<typeof FrameResolutionSchema>;

// ============================================================================
// Stress costs
// ============================================================================

/**
 * What the world's stress spends cost (`mechanics.stressConfig`), resolved
 * so the client can price the push and flashback affordances without the
 * rules. A world sets its own push cost, push bonus dice and flashback
 * cost; 2 stress / +1d6 / 2 stress are only the defaults.
 */
export const FrameStressCostsSchema = z.object({
  /** Stress a push spends. */
  push: z.number().int().nonnegative(),
  /** The dice a push adds to the roll. */
  pushBonus: z.object({
    /** The world's expression, as the push rolls it (e.g. "1d6", "2d4+1"). */
    expression: z.string().min(1),
    /**
     * The expression parsed, for the odds preview. Absent when it isn't
     * plain dice (e.g. it names an ability): the client then shows the
     * expression without odds.
     */
    dice: z
      .object({
        count: z.number().int().positive(),
        sides: z.number().int().positive(),
        modifier: z.number().int(),
      })
      .optional(),
  }),
  /** Stress a flashback spends. */
  flashback: z.number().int().nonnegative(),
  /** The range a resist spends, cheapest to dearest severity. */
  resist: z
    .object({
      min: z.number().int().nonnegative(),
      max: z.number().int().nonnegative(),
    })
    .refine((r) => r.min <= r.max, {
      message: "resist.min must not exceed resist.max",
      path: ["min"],
    }),
  /**
   * The tracker a character without one gets on their first spend (the
   * world's starting stress and stress max), so a cost can be previewed
   * against it.
   */
  newTracker: z
    .object({
      current: z.number().int().nonnegative(),
      max: z.number().int().positive(),
    })
    .refine((t) => t.current <= t.max, {
      message: "newTracker.current must not exceed newTracker.max",
      path: ["current"],
    }),
});
export type FrameStressCosts = z.infer<typeof FrameStressCostsSchema>;

// ============================================================================
// Scene-type bands
// ============================================================================

export const FrameDialogueSchema = z.object({
  npcId: z.string().optional(),
  npcName: z.string(),
  npcPortraitUrl: z.string().nullable().default(null),
  text: z.string(),
  responses: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      /** One-word read on the response, e.g. "Defiant", "Press". */
      tone: z.string().optional(),
    })
  ),
});
export type FrameDialogue = z.infer<typeof FrameDialogueSchema>;

export const FrameShopItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number(),
  rarity: ItemRaritySchema.default("common"),
  blurb: z.string().default(""),
});
export type FrameShopItem = z.infer<typeof FrameShopItemSchema>;

export const FrameShopSchema = z.object({
  shopName: z.string(),
  keeperName: z.string(),
  keeperPortraitUrl: z.string().nullable().default(null),
  playerGold: z.number(),
  flavor: z.string().default(""),
  items: z.array(FrameShopItemSchema),
});
export type FrameShop = z.infer<typeof FrameShopSchema>;

export const FrameRestSchema = z.object({
  haven: z.string(),
  options: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      /** What it spends: time, clock ticks, etc. */
      cost: z.string().default(""),
      /** What it recovers or unlocks. */
      effect: z.string().default(""),
    })
  ),
  /** Optional interruption beat surfaced during the rest. */
  campEvent: z.string().optional(),
});
export type FrameRest = z.infer<typeof FrameRestSchema>;

/** Mirrors Enemy["threat"] from game/character.ts. */
export const FrameEnemyTierSchema = z.enum(["minion", "standard", "elite", "boss"]);
export type FrameEnemyTier = z.infer<typeof FrameEnemyTierSchema>;

export const FrameEnemySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    /** Current HP; never below 0 and never above maxHp (healing clamps to max). */
    hp: z.number().int().nonnegative(),
    maxHp: z.number().int().positive(),
    tier: FrameEnemyTierSchema.default("standard"),
    conditions: z.array(z.string()).default([]),
    portraitUrl: z.string().nullable().default(null),
  })
  .refine((e) => e.hp <= e.maxHp, {
    message: "hp must not exceed maxHp",
    path: ["hp"],
  });
export type FrameEnemy = z.infer<typeof FrameEnemySchema>;

export const FrameCombatSchema = z.object({
  round: z.number().int().nonnegative(),
  enemies: z.array(FrameEnemySchema),
  /** Display order; `active` marks whose turn it is. */
  initiative: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      isEnemy: z.boolean(),
      active: z.boolean().default(false),
    })
  ),
});
export type FrameCombat = z.infer<typeof FrameCombatSchema>;

// ============================================================================
// GameFrame
// ============================================================================

// ============================================================================
// Beats and pending decisions (#863 §3.2)
// ============================================================================

/**
 * What a beat is in the phased turn. A turn commits a sequence of beats
 * (INTENT → STAKES → RESOLVE → DECIDE → NARRATE → OFFER); each committed
 * frame names which one it is so the client can stage it.
 */
export const BeatKindSchema = z.enum([
  "stakes",
  "outcome",
  "consequence",
  "narration",
  "activity",
  "reveal",
  "image",
]);
export type BeatKind = z.infer<typeof BeatKindSchema>;

/**
 * What an `image` beat shows: a picture partway through the turn of a new
 * character, creature or important object the GM chose with
 * `show_picture` — at most one per turn (#1291). The art slot follows the
 * scene image's rules: it ships `pending` and never holds the prose back.
 * Only an image beat carries it, and an image beat always does.
 */
export const FramePictureSchema = z
  .object({
    image: FrameImageSchema,
    /** What the picture is of, as the GM named it. */
    subject: z.string().min(1).max(120),
  })
  .strict();
export type FramePicture = z.infer<typeof FramePictureSchema>;

/** Confirm the framed stakes before the dice roll. */
const AwaitingStakesConfirmSchema = z
  .object({
    kind: z.literal("stakes_confirm"),
    decisionId: z.string(),
    actorId: z.string(),
    /** One line of what is being tried. */
    attempt: z.string(),
    stakes: ActionStakesSchema,
    /** What is tested, for the card header (e.g. "WIT · DC 14"). */
    testLabel: z.string().optional(),
    /** The best tier this roll can reach, when the world bounds it. */
    bestReachableTier: OutcomeTierSchema.optional(),
    /** Whether a bad outcome is certain to push the actor into trauma. */
    traumaCertain: z.boolean(),
  })
  .strict();

/** Offer to push a failed or partial roll for bonus dice at a stress cost. */
const AwaitingPushSchema = z
  .object({
    kind: z.literal("push"),
    decisionId: z.string(),
    actorId: z.string(),
    bonusDice: z.number().int().nonnegative(),
    stressCost: z.number().int().nonnegative(),
    /** The best tier the pushed roll can reach. */
    bestReachableTier: OutcomeTierSchema,
    /** Probability (0–1) of reaching `bestReachableTier` when pushing. */
    bestReachOdds: z.number().min(0).max(1),
    /** Whether paying the stress cost is certain to cause trauma. */
    traumaCertain: z.boolean(),
  })
  .strict();

/** Offer to resist a consequence by spending stress. */
const AwaitingResistSchema = z
  .object({
    kind: z.literal("resist"),
    decisionId: z.string(),
    actorId: z.string(),
    /** Severity of the consequence being resisted. */
    severity: z.string(),
    stressMin: z.number().int().nonnegative(),
    stressMax: z.number().int().nonnegative(),
    /** Whether resisting is certain to cause trauma. */
    traumaCertain: z.boolean(),
  })
  .strict()
  .refine((r) => r.stressMin <= r.stressMax, {
    message: "stressMin must not exceed stressMax",
    path: ["stressMin"],
  });

/** A devil's bargain: a plain offer with a stated cost. No odds (KJ decision 4). */
const AwaitingBargainSchema = z
  .object({
    kind: z.literal("bargain"),
    decisionId: z.string(),
    actorId: z.string(),
    /** One plain sentence. */
    offer: z.string(),
    cost: z
      .object({
        stress: z.number().int().optional(),
        clockId: z.string().optional(),
        clockTicks: z.number().int().optional(),
      })
      .strict(),
  })
  .strict();

/**
 * The typed decision a beat is waiting on. The turn pauses on it until the
 * player answers `decisionId`; `actorId` is the character the decision acts on.
 */
export const FrameAwaitingSchema = z.discriminatedUnion("kind", [
  AwaitingStakesConfirmSchema,
  AwaitingPushSchema,
  AwaitingResistSchema,
  AwaitingBargainSchema,
]);
export type FrameAwaiting = z.infer<typeof FrameAwaitingSchema>;

/**
 * A lead the party discovered this turn by `reveal_lead`: what they learned,
 * where it points, and how they found it.
 */
export const FrameLeadRevealSchema = z
  .object({
    /** The lead's id in the world pack. */
    id: z.string(),
    /** What the party learned. */
    information: z.string(),
    /** The situation the lead points to, by name; null when unknown. */
    targetSituationName: z.string().nullable(),
    /** How the party found it, as the GM recorded it; null when unstated. */
    discoveryMethod: z.string().nullable(),
  })
  .strict();
export type FrameLeadReveal = z.infer<typeof FrameLeadRevealSchema>;

export const GameFrameSchema = z
  .object({
    /** Stable id for this frame (frame-<turn>-<nonce>). */
    id: z.string(),
    sessionId: z.string(),
    /** Monotonic per-session frame counter. */
    turn: z.number().int().nonnegative(),
    sceneType: SceneTypeSchema,
    /** Display name of where the party is; null before first framing. */
    location: z.string().nullable(),
    image: FrameImageSchema,
    /** The GM beat for this frame — prose, no tool chatter. */
    narration: z.string(),
    /**
     * The dice beat that produced this frame, when one happened —
     * rendered as the outcome card above the narration.
     */
    resolution: FrameResolutionSchema.optional(),
    /**
     * The player intent that produced this frame — free text or a
     * suggested-action label. Persisted so the executor can replay
     * frameHistory as alternating user/assistant conversation memory.
     * Absent on state-only projections (turn 0 HUD frames).
     */
    playerInput: z.string().optional(),
    /**
     * The id of the character whose intent `playerInput` is — the party
     * member the turn log credits the line to. Stamped wherever the turn
     * executor stamps `playerInput`; absent on state-only projections.
     */
    playerCharacterId: z.string().optional(),
    /**
     * The narrative act this beat was committed in. Stamped by the turn
     * executor on every frame it commits, so frame memory can page beats
     * without ever folding two acts into one story page. Absent on
     * state-only projections, which belong to no committed turn.
     */
    actNumber: z.number().int().positive().optional(),
    /**
     * Which beat of the phased turn this frame is. Stamped by the turn
     * executor on every beat it commits, so the client can stage the reel.
     * Absent on state-only projections (turn 0 HUD frames), which are no beat.
     */
    beatKind: BeatKindSchema.optional(),
    /**
     * The decision this beat is waiting on, when the turn paused for the
     * player (confirm stakes, push, resist, bargain). Absent when nothing
     * is pending.
     */
    awaiting: FrameAwaitingSchema.optional(),
    /**
     * The picture an `image` beat shows. Present exactly when `beatKind` is
     * `"image"`.
     */
    picture: FramePictureSchema.optional(),
    party: z.array(CharacterSnapshotSchema),
    clocks: z.array(ClockSnapshotSchema).default([]),
    /**
     * The ids of clocks that became playerVisible during this turn — by
     * `reveal_clock` or `tick_clock` with `reveal` — used to stage the
     * reveal — including a clock started hidden and revealed in the same
     * turn. Every id is also in `clocks`; a clock created already visible
     * is no reveal. Stamped by the turn executor on the frames it commits;
     * a state-only projection (GET /frame, including the re-served last
     * beat) carries `[]`, so a reload never replays a reveal.
     */
    revealedClockIds: z.array(z.string()).default([]),
    /**
     * The leads discovered during this turn by `reveal_lead`, one entry per
     * lead, in call order — used to stage the reveal. A repeat reveal of a
     * lead already discovered is no reveal. Stamped by the turn executor on
     * the frames it commits; a state-only projection (GET /frame, including
     * the re-served last beat) carries `[]`, so a reload never replays a reveal.
     */
    leadsRevealed: z.array(FrameLeadRevealSchema).default([]),
    time: TimeSnapshotSchema.optional(),
    actions: z.array(SuggestedActionSchema).default([]),
    /**
     * Whether this world spends stress (`mechanics.fitd.stressSpends`). The
     * frame carries it because standing affordances are the client's to
     * offer — a world where every character has a stress tracker but can't
     * spend it (a penalty-stress world) must not show a push or flashback.
     * Absent on frames stored before this field: treated as on.
     */
    stressSpends: z.boolean().optional(),
    /**
     * The world's stress-spend costs, stamped by projection alongside
     * `stressSpends` so the push overlay and the flashback chip price
     * themselves from the world rather than from the defaults.
     */
    stressCosts: FrameStressCostsSchema.optional(),
    allowFreeText: z.boolean().default(true),
    /** Discoverable threads surfaced in exploration frames. */
    hints: z.array(z.string()).default([]),
    // Exactly the band matching sceneType is expected to be present.
    dialogue: FrameDialogueSchema.optional(),
    shop: FrameShopSchema.optional(),
    rest: FrameRestSchema.optional(),
    combat: FrameCombatSchema.optional(),
  })
  .superRefine((frame, ctx) => {
    const isImageBeat = frame.beatKind === "image";
    if (isImageBeat && !frame.picture) {
      ctx.addIssue({
        code: "custom",
        message: "an image beat must carry a picture",
        path: ["picture"],
      });
    } else if (!isImageBeat && frame.picture) {
      ctx.addIssue({
        code: "custom",
        message: "only an image beat may carry a picture",
        path: ["picture"],
      });
    }
  });
export type GameFrame = z.infer<typeof GameFrameSchema>;

/** The response of one phased turn: the beats it committed, in order. */
export const FrameTurnBeatsSchema = z.object({
  turn: z.number().int().nonnegative(),
  beats: z.array(GameFrameSchema).min(1),
});
export type FrameTurnBeats = z.infer<typeof FrameTurnBeatsSchema>;

/**
 * One tool result the paused turn's RESOLVE produced, in call order. The
 * output is whatever the tool returned — NARRATE reads it back as the
 * turn's mechanical record, so it is kept verbatim rather than reshaped.
 */
export const PendingTurnToolResultSchema = z
  .object({
    toolCallId: z.string().optional(),
    toolName: z.string(),
    output: z.unknown().optional(),
  })
  .strict();
export type PendingTurnToolResult = z.infer<typeof PendingTurnToolResultSchema>;

/**
 * The player's answer to a paused turn, recorded once the decision's tool
 * (push_roll or resist_consequence) has run and before NARRATE does. A
 * resume that fails leaves it in place, so a later request for the same
 * decision narrates over `toolResult` instead of spending stress again. An
 * accept runs no tool, so a later push or resist may replace it.
 */
export const PendingTurnAnswerSchema = z
  .object({
    /** "roll" confirms a stakes pause: the held roll runs as framed. */
    choice: z.enum(["push", "resist", "accept", "roll"]),
    /** What the decision's tool returned; absent on accept, which runs none. */
    toolResult: PendingTurnToolResultSchema.optional(),
  })
  .strict();
export type PendingTurnAnswer = z.infer<typeof PendingTurnAnswerSchema>;

/**
 * The turn-1 framing the `onSessionStart` hook produced: where the party
 * starts, the pack's opening-scene hint and the clocks it primed. The
 * frame GM's prompt carries it on the session's first turn.
 */
export const FrameFramingContextSchema = z
  .object({
    locationId: z.string(),
    locationName: z.string().nullable(),
    locationDescription: z.string().nullable(),
    openingSceneHint: z.string().nullable(),
    activeClockNames: z.array(z.string()),
  })
  .strict();
export type FrameFramingContext = z.infer<typeof FrameFramingContextSchema>;

/**
 * What the session's first turn got from `onSessionStart`, kept on a paused
 * turn 1 so its resumed NARRATE reads the same framing and its narration
 * frame carries the same opening scene art. The hook runs once per session,
 * so a resume cannot ask it again.
 */
export const PendingTurnOpeningSchema = z
  .object({
    framingContext: FrameFramingContextSchema,
    /** The opening scene card's art; absent when the card had none. */
    imageUrl: z.string().optional(),
  })
  .strict();
export type PendingTurnOpening = z.infer<typeof PendingTurnOpeningSchema>;

/** What every paused turn records, whichever phase it paused at. */
const pendingTurnCommonShape = {
  /** The frame turn that paused; it commits under this number on resume. */
  turn: z.number().int().positive(),
  /** The turn request that paused, settled as completed with `beats`. */
  requestId: z.string(),
  /** The beats committed so far, in order; the last awaits. */
  beats: z.array(GameFrameSchema).min(1),
  /** RESOLVE's tool results, in call order. */
  toolResults: z.array(PendingTurnToolResultSchema),
  /**
   * Set once the decision is answered and its tool has run; `beats` then
   * already carry the answered outcome. An accept (no tool) leaves `beats`
   * as they were, offer intact, and may be replaced by a push or resist.
   * Absent while the turn waits.
   */
  answer: PendingTurnAnswerSchema.optional(),
  /** Set when the paused turn is the one `onSessionStart` ran on. */
  opening: PendingTurnOpeningSchema.optional(),
};

/**
 * A turn paused at DECIDE (#863 Phase 1, S3): RESOLVE ended on a roll the
 * player can push or resist, so NARRATE waits for their answer. Saved as
 * `worldState.pendingTurn` in the same write that commits the beats so far;
 * the last beat carries `awaiting`, the same decision this records. Resuming
 * narrates over `beats` + `toolResults` (plus the decision's own results),
 * commits the turn and clears it. No connection is held while it waits.
 */
export const PendingTurnDecideSchema = z
  .object({
    ...pendingTurnCommonShape,
    phase: z.literal("decide"),
    /** The decision the turn waits on (also on the last beat). */
    awaiting: FrameAwaitingSchema,
  })
  .strict();
export type PendingTurnDecide = z.infer<typeof PendingTurnDecideSchema>;

/**
 * RESOLVE's first roll, held unexecuted while a stakes pause waits on the
 * player (#577 S4): the model's tool call, verbatim, run on "roll".
 */
export const PendingTurnHeldCallSchema = z
  .object({
    toolCallId: z.string(),
    toolName: z.enum(["roll_test", "attack"]),
    input: z.unknown(),
  })
  .strict();
export type PendingTurnHeldCall = z.infer<typeof PendingTurnHeldCallSchema>;

/**
 * A turn paused at STAKES (#577 S4): the player's unstaked input led to a
 * desperate roll, so RESOLVE holds its first roll_test/attack call until
 * the player answers "Roll or Rethink?". `beats` holds the single stakes
 * beat, which carries the same stakes_confirm `awaiting`. Roll runs `held`
 * and the turn continues; Rethink clears the pause and commits nothing.
 */
export const PendingTurnStakesSchema = z
  .object({
    ...pendingTurnCommonShape,
    phase: z.literal("stakes"),
    /** The stakes confirm the turn waits on (also on the stakes beat). */
    awaiting: AwaitingStakesConfirmSchema,
    /** The roll call RESOLVE made, not yet executed. */
    held: PendingTurnHeldCallSchema,
  })
  .strict();
export type PendingTurnStakes = z.infer<typeof PendingTurnStakesSchema>;

/** A paused turn, by the phase it paused at. */
export const PendingTurnSchema = z.discriminatedUnion("phase", [
  PendingTurnDecideSchema,
  PendingTurnStakesSchema,
]);
export type PendingTurn = z.infer<typeof PendingTurnSchema>;

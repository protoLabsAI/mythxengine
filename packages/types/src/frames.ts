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
 * GM-curated affordances for this frame. `kind` mirrors the game-loop
 * protocol's PlayerActionCategory so dispatch stays one switch.
 */
export const SuggestedActionSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["move", "attack", "dialogue_choice", "use_item", "rest", "custom"]),
  /** Short mechanical context, e.g. "Kez — Finesse, risky". */
  hint: z.string().optional(),
  disabled: z.boolean().default(false),
});
export type SuggestedAction = z.infer<typeof SuggestedActionSchema>;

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

export const FrameEnemySchema = z.object({
  id: z.string(),
  name: z.string(),
  hp: z.number(),
  maxHp: z.number(),
  tier: FrameEnemyTierSchema.default("standard"),
  conditions: z.array(z.string()).default([]),
  portraitUrl: z.string().nullable().default(null),
});
export type FrameEnemy = z.infer<typeof FrameEnemySchema>;

export const FrameCombatSchema = z.object({
  round: z.number(),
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

export const GameFrameSchema = z.object({
  /** Stable id for this frame (frame-<turn>-<nonce>). */
  id: z.string(),
  sessionId: z.string(),
  /** Monotonic per-session frame counter. */
  turn: z.number(),
  sceneType: SceneTypeSchema,
  /** Display name of where the party is; null before first framing. */
  location: z.string().nullable(),
  image: FrameImageSchema,
  /** The GM beat for this frame — prose, no tool chatter. */
  narration: z.string(),
  /**
   * The player intent that produced this frame — free text or a
   * suggested-action label. Persisted so the executor can replay
   * frameHistory as alternating user/assistant conversation memory.
   * Absent on state-only projections (turn 0 HUD frames).
   */
  playerInput: z.string().optional(),
  party: z.array(CharacterSnapshotSchema),
  clocks: z.array(ClockSnapshotSchema).default([]),
  time: TimeSnapshotSchema.optional(),
  actions: z.array(SuggestedActionSchema).default([]),
  allowFreeText: z.boolean().default(true),
  /** Discoverable threads surfaced in exploration frames. */
  hints: z.array(z.string()).default([]),
  // Exactly the band matching sceneType is expected to be present.
  dialogue: FrameDialogueSchema.optional(),
  shop: FrameShopSchema.optional(),
  rest: FrameRestSchema.optional(),
  combat: FrameCombatSchema.optional(),
});
export type GameFrame = z.infer<typeof GameFrameSchema>;

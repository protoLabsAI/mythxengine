/**
 * What one committed frame turn hands back — the turn's frame and the
 * beats it committed (#863 Phase 1). The turn route responds with it and
 * the request ledger stores it, so a replayed request returns the same
 * beats as the original response.
 */
import { z } from "zod";
import { GameFrameSchema, type GameFrame } from "@mythxengine/types";

export const FrameTurnResultSchema = z
  .object({
    /** The narration beat — the frame GET /frame serves for this turn. */
    frame: GameFrameSchema,
    /** Every beat the turn committed, in order; the last is `frame`. */
    beats: z.array(GameFrameSchema).min(1),
  })
  .strict();
export type FrameTurnResult = z.infer<typeof FrameTurnResultSchema>;

/**
 * What a Rethink on a STAKES pause hands back (#577 S4): no turn committed,
 * no roll, nothing spent — the pause is dropped and `frame` is the session
 * re-projected as it stood before the paused turn, so the client lands back
 * on the pre-turn frame with the player's draft. The decision route responds
 * with it and the request ledger stores it, so a replay returns the same.
 */
export const FrameRethinkResultSchema = z
  .object({
    rethink: z.literal(true),
    /** The pre-turn frame, re-projected after the pause was cleared. */
    frame: GameFrameSchema,
  })
  .strict();
export type FrameRethinkResult = z.infer<typeof FrameRethinkResultSchema>;

/** What the decision route's ledger stores: a committed turn or a rethink. */
export const FrameDecisionResultSchema = z.union([FrameTurnResultSchema, FrameRethinkResultSchema]);
export type FrameDecisionResult = z.infer<typeof FrameDecisionResultSchema>;

/** worldState.turnBeats: turn number (as a JSON key) → that turn's beats. */
export type StoredTurnBeats = Record<string, GameFrame[]>;

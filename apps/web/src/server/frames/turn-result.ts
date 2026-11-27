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

/** worldState.turnBeats: turn number (as a JSON key) → that turn's beats. */
export type StoredTurnBeats = Record<string, GameFrame[]>;

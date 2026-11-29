/**
 * turn-log — the chat-log play screen's view model (#1291 M0b).
 *
 * `toLogBlocks` flattens the committed beats of the session's turns into
 * typed log blocks the chat log renders one row each: the player's line, the
 * turn's beats (prose, outcome, consequence, image — in BeatReel's order), the leads
 * it revealed, its scene cards (dialogue, shop, rest — after the prose), its
 * combat band, and the decision it ended on.
 *
 * View code, not a wire contract: it lives in apps/web, never in
 * packages/types. The input frames were already validated at the boundary,
 * so nothing here parses at runtime; `TurnLogBlockSchema` exists for tests
 * and for renderers that want the inferred types.
 *
 * Each `GameFrame` is one beat (as BeatReel takes them); consecutive frames
 * sharing a `turn` are one turn. A turn's beats are spreads of its frame, so
 * the end-of-turn data — bands — is read from the turn's last beat, and
 * leads are collected across its beats once per lead id.
 */

import { z } from "zod";
import {
  FrameAwaitingSchema,
  FrameClockTickSchema,
  FrameCombatSchema,
  FrameDialogueSchema,
  FrameLeadRevealSchema,
  FramePictureSchema,
  FrameResolutionSchema,
  FrameRestSchema,
  FrameShopSchema,
  type GameFrame,
} from "@mythxengine/types";

const base = {
  turn: z.number().int(),
  /** Stable row key: `${turn}:${kind}:${index}`. */
  key: z.string(),
};

export const TurnLogBlockSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("player"), ...base, text: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("prose"), ...base, beatId: z.string(), text: z.string() }).strict(),
  z.object({ kind: z.literal("outcome"), ...base, resolution: FrameResolutionSchema }).strict(),
  /**
   * What an outcome's roll cost — the data BeatReel's ConsequenceLines draw:
   * the push line (with any trauma, priced by the push offer's dice), then
   * one line per clock it ticked.
   */
  z
    .object({
      kind: z.literal("consequence"),
      ...base,
      beatId: z.string(),
      pushed: FrameResolutionSchema.shape.pushed,
      /** The push offer's dice count, for the push line's `+Nd6`. */
      pushBonusDice: z.number().int().nonnegative().optional(),
      clocksTicked: z.array(FrameClockTickSchema),
    })
    .strict(),
  z.object({ kind: z.literal("lead"), ...base, lead: FrameLeadRevealSchema }).strict(),
  /** An image beat's picture (#1291 M3.3), in beat order; its slot may still be pending. */
  z
    .object({ kind: z.literal("image"), ...base, beatId: z.string(), picture: FramePictureSchema })
    .strict(),
  z
    .object({
      kind: z.literal("decision"),
      ...base,
      awaiting: FrameAwaitingSchema,
      /** Only the newest open decision is live; every earlier one is settled. */
      live: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal("dialogue"), ...base, dialogue: FrameDialogueSchema }).strict(),
  z.object({ kind: z.literal("shop"), ...base, shop: FrameShopSchema }).strict(),
  z.object({ kind: z.literal("rest"), ...base, rest: FrameRestSchema }).strict(),
  z.object({ kind: z.literal("combat"), ...base, combat: FrameCombatSchema }).strict(),
]);
export type TurnLogBlock = z.infer<typeof TurnLogBlockSchema>;
export type TurnLogBlockKind = TurnLogBlock["kind"];

/** A block before its key is stamped. */
type Unkeyed<B> = B extends TurnLogBlock ? Omit<B, "key" | "turn"> : never;

export interface ToLogBlocksOptions {
  /** The line the player submitted whose frame has not come back yet. */
  pendingPlayerLine?: string | null;
}

/** Consecutive frames sharing a `turn`, in order. */
function groupTurns(frames: readonly GameFrame[]): GameFrame[][] {
  const turns: GameFrame[][] = [];
  for (const frame of frames) {
    const current = turns.at(-1);
    if (current && current[0]?.turn === frame.turn) current.push(frame);
    else turns.push([frame]);
  }
  return turns;
}

/** The dice count of the push offer at or before `index` — the one a push answered. */
function pushOfferDice(beats: readonly GameFrame[], index: number): number | undefined {
  for (let i = index; i >= 0; i--) {
    const awaiting = beats[i]?.awaiting;
    if (awaiting?.kind === "push") return awaiting.bonusDice;
  }
  return undefined;
}

/** The blocks one beat draws, in BeatReel's order. */
function beatBlocks(
  beat: GameFrame,
  beats: readonly GameFrame[],
  index: number
): Unkeyed<TurnLogBlock>[] {
  switch (beat.beatKind) {
    case "stakes":
      // The attempt and stakes ride on the beat's stakes_confirm decision.
      return [];
    case "outcome": {
      const resolution = beat.resolution;
      if (!resolution) return [];
      const blocks: Unkeyed<TurnLogBlock>[] = [{ kind: "outcome", resolution }];
      if (resolution.pushed || resolution.clocksTicked.length > 0) {
        blocks.push({
          kind: "consequence",
          beatId: beat.id,
          pushed: resolution.pushed,
          pushBonusDice: resolution.pushed ? pushOfferDice(beats, index) : undefined,
          clocksTicked: resolution.clocksTicked,
        });
      }
      return blocks;
    }
    case "image": {
      // The picture, then any line the GM set under it.
      const blocks: Unkeyed<TurnLogBlock>[] = beat.picture
        ? [{ kind: "image", beatId: beat.id, picture: beat.picture }]
        : [];
      if (beat.narration) blocks.push({ kind: "prose", beatId: beat.id, text: beat.narration });
      return blocks;
    }
    default:
      return beat.narration ? [{ kind: "prose", beatId: beat.id, text: beat.narration }] : [];
  }
}

/** The blocks one turn draws: player, beats, leads, bands, decision. */
function turnBlocks(beats: readonly GameFrame[], isLastTurn: boolean): Unkeyed<TurnLogBlock>[] {
  const blocks: Unkeyed<TurnLogBlock>[] = [];
  const last = beats.at(-1);
  if (!last) return blocks;

  const playerLine = beats.map((b) => b.playerInput?.trim()).find((t) => !!t);
  if (playerLine) blocks.push({ kind: "player", text: playerLine });

  beats.forEach((beat, i) => {
    blocks.push(...beatBlocks(beat, beats, i));
    // A decision the turn moved past stays under its beat, as BeatReel's
    // collapsed decision line does; the turn's closing decision ends the turn.
    if (beat.awaiting && beat !== last) {
      blocks.push({ kind: "decision", awaiting: beat.awaiting, live: false });
    }
  });

  const seenLeads = new Set<string>();
  for (const beat of beats) {
    for (const lead of beat.leadsRevealed) {
      if (seenLeads.has(lead.id)) continue;
      seenLeads.add(lead.id);
      blocks.push({ kind: "lead", lead });
    }
  }

  // The scene cards, as the frame's bands drew them: the scene's own payload.
  if (last.sceneType === "dialogue" && last.dialogue) {
    blocks.push({ kind: "dialogue", dialogue: last.dialogue });
  }
  if (last.sceneType === "shop" && last.shop) blocks.push({ kind: "shop", shop: last.shop });
  if (last.sceneType === "rest" && last.rest) blocks.push({ kind: "rest", rest: last.rest });
  if (last.combat) blocks.push({ kind: "combat", combat: last.combat });

  if (last.awaiting) blocks.push({ kind: "decision", awaiting: last.awaiting, live: isLastTurn });
  return blocks;
}

/**
 * The chat log's blocks for `frames` (beats in commit order), with keys that
 * are identical across calls on the same input. Pure.
 */
export function toLogBlocks(
  frames: readonly GameFrame[],
  opts: ToLogBlocksOptions = {}
): TurnLogBlock[] {
  const out: TurnLogBlock[] = [];
  const counters = new Map<string, number>();
  const stamp = (turn: number, block: Unkeyed<TurnLogBlock>) => {
    const slot = `${turn}:${block.kind}`;
    const index = counters.get(slot) ?? 0;
    counters.set(slot, index + 1);
    out.push({ ...block, turn, key: `${slot}:${index}` } as TurnLogBlock);
  };

  const turns = groupTurns(frames);
  turns.forEach((beats, t) => {
    const turn = beats[0]?.turn ?? 0;
    for (const block of turnBlocks(beats, t === turns.length - 1)) stamp(turn, block);
  });

  const pending = opts.pendingPlayerLine?.trim();
  if (pending) {
    const lastTurn = frames.at(-1)?.turn;
    stamp(lastTurn === undefined ? 0 : lastTurn + 1, { kind: "player", text: pending });
  }
  return out;
}

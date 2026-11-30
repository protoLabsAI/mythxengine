/**
 * turn-log — the chat-log play screen's view model (#1291 M0b).
 *
 * `toLogBlocks` flattens the committed beats of the session's turns into
 * typed log blocks the chat log renders one row each: the player's line, the
 * turn's beats (prose, outcome, consequence, image — in BeatReel's order), the leads
 * it revealed, its scene cards (dialogue, shop, rest — after the prose), its
 * combat card, and the decision it ended on.
 *
 * View code, not a wire contract: it lives in apps/web, never in
 * packages/types. The input frames were already validated at the boundary,
 * so nothing here parses at runtime; `TurnLogBlockSchema` exists for tests
 * and for renderers that want the inferred types.
 *
 * Each `GameFrame` is one beat (as BeatReel takes them); consecutive frames
 * sharing a `turn` are one turn. A turn's beats are spreads of its frame, so
 * the end-of-turn data — scene and combat cards — is read from the turn's last beat, and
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
  type FrameCombat,
  type GameFrame,
} from "@mythxengine/types";

const base = {
  turn: z.number().int(),
  /** Stable row key: `${turn}:${kind}:${index}`. */
  key: z.string(),
};

export const TurnLogBlockSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("player"),
      ...base,
      text: z.string().min(1),
      /** The character who spoke the line (the frame's `playerCharacterId`), when known. */
      actorId: z.string().optional(),
    })
    .strict(),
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
      /** The world's push-bonus expression, for the push line's `+<expression>`. */
      pushBonusDice: z.string().min(1).optional(),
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
  /**
   * The turn's combat state (#1291 M2.3). `hpChanges` is each enemy's HP
   * change since the previous combat card, keyed by enemy id; an enemy with
   * no earlier card, or whose HP held, has no entry.
   */
  z
    .object({
      kind: z.literal("combat"),
      ...base,
      combat: FrameCombatSchema,
      hpChanges: z.record(z.string(), z.number().int()),
    })
    .strict(),
]);
export type TurnLogBlock = z.infer<typeof TurnLogBlockSchema>;
export type TurnLogBlockKind = TurnLogBlock["kind"];

/** A block before its key is stamped. */
type Unkeyed<B> = B extends TurnLogBlock ? Omit<B, "key" | "turn"> : never;

export interface ToLogBlocksOptions {
  /** The line the player submitted whose frame has not come back yet. */
  pendingPlayerLine?: string | null;
  /** The local player's character, for the pending line's speaker. */
  pendingPlayerActorId?: string;
}

/**
 * The character the local player plays, from the newest frame that records
 * it — the pending line's speaker. `undefined` when no frame does.
 */
export function localPlayerCharacterId(frames: readonly GameFrame[]): string | undefined {
  for (let i = frames.length - 1; i >= 0; i--) {
    const id = frames[i]?.playerCharacterId;
    if (id) return id;
  }
  return undefined;
}

/** A player block, with `actorId` only when it is known. */
function playerBlock(text: string, actorId: string | undefined): Unkeyed<TurnLogBlock> {
  return actorId ? { kind: "player", text, actorId } : { kind: "player", text };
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

/**
 * The world's push-bonus expression for the push the beat at `index`
 * answered: read from the push offer at or before it, else from the beat's
 * own stress costs. `undefined` when neither carries stress costs — the push
 * line then shows the bonus rolled.
 */
export function pushBonusLabel(beats: readonly GameFrame[], index: number): string | undefined {
  for (let i = index; i >= 0; i--) {
    const beat = beats[i];
    if (beat?.awaiting?.kind === "push" && beat.stressCosts) {
      return beat.stressCosts.pushBonus.expression;
    }
  }
  return beats[index]?.stressCosts?.pushBonus.expression;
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
          pushBonusDice: resolution.pushed ? pushBonusLabel(beats, index) : undefined,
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

/** Each enemy's HP change from `prev` to `next`, by id; unchanged and new enemies are left out. */
function hpChangesSince(prev: FrameCombat | undefined, next: FrameCombat): Record<string, number> {
  const changes: Record<string, number> = {};
  if (!prev) return changes;
  const before = new Map(prev.enemies.map((e) => [e.id, e.hp]));
  for (const enemy of next.enemies) {
    const hp = before.get(enemy.id);
    if (hp !== undefined && hp !== enemy.hp) changes[enemy.id] = enemy.hp - hp;
  }
  return changes;
}

/** The blocks one turn draws: player, beats, leads, cards, decision. */
function turnBlocks(
  beats: readonly GameFrame[],
  isLastTurn: boolean,
  prevCombat: FrameCombat | undefined
): Unkeyed<TurnLogBlock>[] {
  const blocks: Unkeyed<TurnLogBlock>[] = [];
  const last = beats.at(-1);
  if (!last) return blocks;

  const spoken = beats.find((b) => !!b.playerInput?.trim());
  const playerLine = spoken?.playerInput?.trim();
  if (spoken && playerLine) {
    const actorId =
      spoken.playerCharacterId ?? beats.find((b) => b.playerCharacterId)?.playerCharacterId;
    blocks.push(playerBlock(playerLine, actorId));
  }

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
  if (last.combat) {
    blocks.push({
      kind: "combat",
      combat: last.combat,
      hpChanges: hpChangesSince(prevCombat, last.combat),
    });
  }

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
  // The previous combat card's state, for each card's HP changes. A turn
  // without combat ends the fight: the next fight's first card has no deltas.
  let prevCombat: FrameCombat | undefined;
  turns.forEach((beats, t) => {
    const turn = beats[0]?.turn ?? 0;
    for (const block of turnBlocks(beats, t === turns.length - 1, prevCombat)) stamp(turn, block);
    prevCombat = beats.at(-1)?.combat;
  });

  const pending = opts.pendingPlayerLine?.trim();
  if (pending) {
    const lastTurn = frames.at(-1)?.turn;
    stamp(
      lastTurn === undefined ? 0 : lastTurn + 1,
      playerBlock(pending, opts.pendingPlayerActorId)
    );
  }
  return out;
}

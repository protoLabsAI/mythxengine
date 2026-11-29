import { withoutPendingArt } from "@/lib/frame-art";
/**
 * Frame push interrupt — the deterministic half of the FitD push.
 *
 * When a turn's resolution lands with `pushAvailable: true`, the play
 * surface offers the push overlay. Choosing PUSH calls this — no LLM
 * in the loop: it runs the `push_roll` shared tool directly against
 * the persisted resolution's roll, upgrades the stored frame's
 * resolution (tier, total, margin, summary), records what the push
 * cost, and returns the updated frame. The next GM turn sees the
 * upgraded resolution via frame-history memory replay.
 *
 * One push per roll: `pushed` set (or `pushAvailable` false) → 409.
 */

import { getFitd, type RulesContext } from "@mythxengine/engine";
import {
  pushRollTool,
  PushRollInputSchema,
  runToolHandler,
  type PushRollEnvelope,
} from "@mythxengine/tools";
import type { GameFrame, ToolContext } from "@mythxengine/types";
import { createSqliteToolContext } from "../../lib/sqlite-tool-context";
import type { StoredTurnBeats } from "./turn-result";
import { frameRollTotal } from "./roll-total";

/** Error with the HTTP status the route should surface. */
export class FramePushError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "FramePushError";
  }
}

/**
 * Apply a push to the session's last played frame.
 *
 * @param sessionId - Session whose lastFrame resolution is pushed
 * @param expectedFrameId - The frame displayed when the player chose to push
 * @param ctxOverride - Test seam; production uses the sqlite context
 */
export async function runFramePush(
  sessionId: string,
  expectedFrameId: string,
  ctxOverride?: ToolContext,
  options: { onExecutionStart?: () => void } = {}
): Promise<GameFrame> {
  const ctx = ctxOverride ?? { ...createSqliteToolContext(), sessionId };

  const session = await ctx.sessions.get(sessionId);
  if (!session) {
    throw new FramePushError(`Session not found: ${sessionId}`, 404);
  }

  const worldState = (session.worldState ?? {}) as Record<string, unknown>;
  const lastFrame = worldState.lastFrame as GameFrame | undefined;
  const resolution = lastFrame?.resolution;

  if (!lastFrame || !resolution) {
    throw new FramePushError("No resolution on the current frame to push", 409);
  }
  if (lastFrame.id !== expectedFrameId) {
    throw new FramePushError("The current frame has changed. Reload before pushing.", 409);
  }
  if (resolution.pushed) {
    throw new FramePushError("This roll was already pushed", 409);
  }
  if (!resolution.pushAvailable) {
    throw new FramePushError("This resolution cannot be pushed", 409);
  }
  if (!resolution.actorId) {
    throw new FramePushError("Resolution has no actor to push for", 409);
  }
  if (typeof resolution.roll.margin !== "number") {
    throw new FramePushError("Resolution carries no margin to push against", 409);
  }

  // A world without stress spends (mechanics.fitd) refuses the push. Check
  // here, before execution starts, so the refusal is a plain 409 rather
  // than a recovery hold; push_roll reuses these rules.
  const rules = await ctx.getRules(session);
  if (!getFitd(rules as RulesContext).stressSpends) {
    throw new FramePushError("This world doesn't spend stress, so rolls can't be pushed", 409);
  }

  // From this point onward a failure may follow stress/RNG persistence.
  // The route turns that ambiguity into a durable recovery hold.
  options.onExecutionStart?.();
  const pushInput = PushRollInputSchema.parse({
    sessionId,
    characterId: resolution.actorId,
    originalRoll: resolution.roll.total,
    originalMargin: resolution.roll.margin,
    // The natural roll classifies the push under the world's crit rules,
    // and keeps a roll inside the always-fail band from being offered one
    originalNatural: resolution.roll.natural,
  });
  const pushCtx: ToolContext = { ...ctx, getRules: async () => rules };
  const envelope = (await runToolHandler(
    () => pushRollTool.handler(pushInput, pushCtx),
    pushInput,
    pushCtx
  )) as PushRollEnvelope;

  // push_roll mutated and saved the session (stress, RNG, trauma).
  // Retry only the frame update, never the tool's mechanical effects. Use
  // the latest frame so art that landed during the tool call is preserved.
  const committed = await ctx.sessions.mutate(sessionId, (fresh) => {
    const freshWorld = (fresh.worldState ?? {}) as Record<string, unknown>;
    const current = freshWorld.lastFrame as GameFrame | undefined;
    const currentResolution = current?.resolution;
    if (
      current?.id !== expectedFrameId ||
      !currentResolution ||
      currentResolution.pushed ||
      currentResolution.actorId !== resolution.actorId ||
      currentResolution.roll.total !== resolution.roll.total ||
      currentResolution.roll.margin !== resolution.roll.margin
    ) {
      throw new FramePushError("The current frame has changed. Reload before pushing.", 409);
    }

    const upgradedTier = envelope.result.newOutcome;
    const upgraded: GameFrame = {
      ...current,
      resolution: {
        ...currentResolution,
        tier: upgradedTier,
        summary: envelope.summary,
        roll: {
          ...currentResolution.roll,
          total: frameRollTotal(envelope.result.newTotal),
          margin: envelope.result.newMargin,
        },
        // The partial/failure GM moves no longer apply once the push
        // clears the roll into success.
        gmMoves:
          upgradedTier === "success" || upgradedTier === "critical_success"
            ? []
            : currentResolution.gmMoves,
        pushAvailable: false,
        pushed: {
          bonus: envelope.result.bonus,
          stressCost: envelope.state_delta.stress.cost,
          traumaGained: envelope.state_delta.trauma_gained?.name,
        },
      },
      // The party HUD must show the spent stress (and any trauma) now,
      // not on the next projection.
      party: current.party.map((member) => {
        if (member.id !== resolution.actorId) return member;
        const actor = fresh.characters[resolution.actorId!];
        if (!actor) return member;
        return {
          ...member,
          stress: actor.stress
            ? { current: actor.stress.current, max: actor.stress.max }
            : member.stress,
          trauma: actor.trauma ?? member.trauma,
        };
      }),
    };

    const history = Array.isArray(freshWorld.frameHistory)
      ? (freshWorld.frameHistory as GameFrame[])
      : [];
    // Replace the stored copy of this frame (it is always the newest
    // history entry — pushes only apply to the live frame).
    const frameHistory = history.map((f) => (f.id === upgraded.id ? upgraded : f));
    // And in the turn's stored beats: the narration beat is this frame, and
    // the pushed roll is the turn's last outcome beat (the narration frame
    // carries the last resolution), so both take the upgraded resolution.
    const storedBeats = freshWorld.turnBeats as StoredTurnBeats | undefined;
    const turnKey = String(upgraded.turn);
    const turnBeats = storedBeats?.[turnKey]
      ? { ...storedBeats, [turnKey]: withPushedBeats(storedBeats[turnKey], upgraded) }
      : storedBeats;
    fresh.worldState = {
      ...freshWorld,
      lastFrame: upgraded,
      frameHistory,
      ...(turnBeats ? { turnBeats } : {}),
    };
  });
  if (!committed) {
    throw new FramePushError(`Session disappeared during push: ${sessionId}`, 404);
  }
  // This may be a stored pending slot from before a restart. Sanitize only
  // the response; live generation can still settle the persisted pending slot.
  return withoutPendingArt(
    (committed.worldState as Record<string, unknown>).lastFrame as GameFrame
  );
}

/**
 * Apply a push to one turn's stored beats: swap in the upgraded narration
 * frame, and give the last outcome beat (the pushed roll) the upgraded
 * resolution. Earlier outcome beats are untouched.
 */
function withPushedBeats(beats: GameFrame[], upgraded: GameFrame): GameFrame[] {
  let lastOutcome = -1;
  beats.forEach((beat, index) => {
    if (beat.beatKind === "outcome") lastOutcome = index;
  });
  return beats.map((beat, index) => {
    if (beat.id === upgraded.id) return upgraded;
    if (index === lastOutcome && upgraded.resolution) {
      return { ...beat, resolution: upgraded.resolution, party: upgraded.party };
    }
    return beat;
  });
}

/**
 * DECIDE answered (#863 Phase 1, S3b): the player's push, resist or accept
 * on a turn paused as `worldState.pendingTurn`, and the resume that
 * narrates and commits it.
 *
 * A push runs `push_roll` and a resist runs `resist_consequence` as host
 * tool calls — guarded dispatch over the session's seeded RNG, through the
 * caller's tool executor (the request ledger in the route), so a retried
 * request reuses the call's result rather than spending stress twice. An
 * accept runs no tool. The answered offer leaves the paused outcome beat
 * (a push also upgrades its resolution, as the old push interrupt did),
 * then `resumePendingTurn` narrates over the turn's results plus the
 * decision's and commits the turn, clearing pendingTurn.
 *
 * The answer (choice + tool output) is written to pendingTurn before NARRATE
 * runs. If narration fails, the turn stays paused but answered: a later
 * request for the same decision — any requestId — resumes over the stored
 * output and runs no tool, and a different choice is refused (409). An
 * accept runs no tool, so a recorded accept keeps the paused beats as they
 * were (offer intact) and may still be replaced by a push or resist.
 *
 * A "roll" answers a STAKES pause (#577 S4): the held roll_test/attack runs
 * through the same executor (toolCallId `stakes-<decisionId>`), the answer
 * and the roll's result are recorded on pendingTurn, and `continuePendingTurn`
 * runs the continued RESOLVE, NARRATE and the commit (or a DECIDE pause). A
 * continuation that fails leaves the recorded roll in place, so a retry
 * continues over it and never rolls again.
 *
 * A "rethink" also answers a STAKES pause (#577 S4): no tool runs, the held
 * roll never runs and nothing is spent. One revision-checked write under the
 * decision's fence drops pendingTurn (the pause never advanced frameTurn,
 * nor wrote frameHistory or turnBeats), and the result is the session
 * re-projected as it stood before the turn. Once a roll is recorded the dice
 * are spent and admission refuses a rethink.
 */
import { getFitd, type RulesContext } from "@mythxengine/engine";
import {
  attackTool,
  pushRollTool,
  resistConsequenceTool,
  rollTestTool,
  type PushRollEnvelope,
  type ResistConsequenceInput,
} from "@mythxengine/tools";
import type {
  FrameResolution,
  GameFrame,
  PendingTurn,
  PendingTurnStakes,
  PendingTurnToolResult,
  SessionState,
  ToolContext,
} from "@mythxengine/types";
import { createSqliteToolContext } from "../../lib/sqlite-tool-context";
import { dispatchSharedTool, type DispatchableSharedTool } from "../../lib/guarded-tool-dispatch";
import type { HostGMTurnToolExecutor } from "../gm-turn/host-turn";
import { assertFrameDecision, FrameRequestError, type FrameDecisionChoice } from "./admission";
import { continuePendingTurn, resumePendingTurn, type ResumePendingTurnOptions } from "./executor";
import { projectGameFrame } from "./project";
import { HELD_TOOL_SKILLS } from "./stakes";
import type { FrameRethinkResult, FrameTurnResult } from "./turn-result";

export interface FrameDecisionInput {
  decisionId: string;
  choice: FrameDecisionChoice;
}

export interface FrameDecisionOptions extends ResumePendingTurnOptions {
  /**
   * Durable dispatch wrapper — the route's request ledger. Runs the
   * decision's tool, and the resumed turn's BOOKKEEP tools after it.
   */
  executeTool?: HostGMTurnToolExecutor;
  /** Called once the decision's tool is about to run, or the resume starts. */
  onExecutionStart?: () => void;
}

/** The consequence severity a resist pays for, read from the roll's position. */
function severityOf(resolution: FrameResolution): ResistConsequenceInput["severity"] {
  switch (resolution.position) {
    case "controlled":
      return "minor";
    case "desperate":
      return "severe";
    default:
      return "moderate";
  }
}

/** The resist roll's ability: the actor's best score among the world's abilities. */
function resistAbilityOf(session: SessionState, actorId: string, rules: RulesContext): string {
  const ids = rules.rules.abilities.map((a) => a.id);
  const scores = session.characters[actorId]?.abilities ?? {};
  let best = ids[0];
  for (const id of ids) {
    if ((scores[id] ?? -Infinity) > (scores[best] ?? -Infinity)) best = id;
  }
  if (!best) throw new Error("This world defines no abilities to resist with");
  return best;
}

function isDenied(output: unknown): output is { status: "denied"; reason?: string } {
  return (
    typeof output === "object" &&
    output !== null &&
    (output as { status?: unknown }).status === "denied"
  );
}

/** The actor's party slot, refreshed from the session the decision left. */
function withActorRefreshed(beat: GameFrame, session: SessionState, actorId: string): GameFrame {
  const actor = session.characters[actorId];
  if (!actor) return beat;
  return {
    ...beat,
    party: beat.party.map((member) =>
      member.id !== actorId
        ? member
        : {
            ...member,
            hp: actor.hp.current,
            maxHp: actor.hp.max,
            stress: actor.stress
              ? { current: actor.stress.current, max: actor.stress.max }
              : member.stress,
            trauma: actor.trauma ?? member.trauma,
            conditions: actor.conditions.map((condition) => condition.name),
          }
    ),
  };
}

/**
 * `turn` with each image beat's picture taken from `stored` (by beat id)
 * wherever the stored one has settled and `turn`'s still waits — a settled
 * picture is never reverted to `pending`.
 */
export function withSettledPictures<T extends PendingTurn>(
  turn: T,
  stored: readonly GameFrame[]
): T {
  const settled = new Map(
    stored.flatMap((b) =>
      b.picture && b.picture.image.status !== "pending" ? [[b.id, b.picture] as const] : []
    )
  );
  if (!settled.size) return turn;
  let changed = false;
  const beats = turn.beats.map((beat) => {
    const picture = beat.picture?.image.status === "pending" ? settled.get(beat.id) : undefined;
    if (!picture) return beat;
    changed = true;
    return { ...beat, picture: { ...picture, image: { ...picture.image } } };
  });
  return changed ? { ...turn, beats } : turn;
}

/**
 * The paused turn with its decision answered: the last outcome beat no
 * longer offers what the player answered, and a push's upgraded roll is the
 * beat's resolution.
 */
function answeredPendingTurn(
  pending: PendingTurn,
  choice: FrameDecisionChoice,
  session: SessionState,
  output: unknown
): PendingTurn {
  const beats = [...pending.beats];
  const lastIndex = beats.length - 1;
  const last = beats[lastIndex];
  const resolution = last.resolution;
  if (!resolution) return pending;

  const { resistable: _answered, ...offerless } = resolution;
  let answered: FrameResolution = { ...offerless, pushAvailable: false };
  if (choice === "push") {
    const envelope = output as PushRollEnvelope;
    const tier = envelope.result.newOutcome;
    answered = {
      ...answered,
      tier,
      summary: envelope.summary,
      roll: {
        ...resolution.roll,
        total: envelope.result.newTotal,
        margin: envelope.result.newMargin,
      },
      // The partial/failure GM moves no longer apply once the push clears
      // the roll into success.
      gmMoves: tier === "success" || tier === "critical_success" ? [] : resolution.gmMoves,
      pushed: {
        bonus: envelope.result.bonus,
        stressCost: envelope.state_delta.stress.cost,
        traumaGained: envelope.state_delta.trauma_gained?.name,
      },
    };
  }
  const beat = { ...last, resolution: answered };
  beats[lastIndex] =
    choice === "accept" ? beat : withActorRefreshed(beat, session, pending.awaiting.actorId);
  return { ...pending, beats };
}

/** The held call's input, copied so dispatch's sessionId stamp leaves the pause untouched. */
function heldInputOf(pending: PendingTurnStakes): unknown {
  const { input } = pending.held;
  return typeof input === "object" && input !== null ? structuredClone(input) : input;
}

/**
 * Roll on a STAKES pause: run the held call (once — a recorded roll is
 * reused), record the answer, then continue the turn.
 */
async function rollHeldCall(
  sessionId: string,
  pending: PendingTurnStakes,
  decisionId: string,
  ctx: ToolContext,
  options: FrameDecisionOptions
): Promise<FrameTurnResult> {
  options.onExecutionStart?.();
  // Rolled before, but the continuation never committed: continue over the
  // recorded result rather than rolling (and spending the RNG) again.
  let rollResult = pending.answer?.choice === "roll" ? pending.answer.toolResult : undefined;
  // The stored beats the pause holds, for the pictures settled into them.
  let settledBeats: readonly GameFrame[] | undefined;
  if (!rollResult) {
    const tool: DispatchableSharedTool =
      pending.held.toolName === "attack" ? attackTool : rollTestTool;
    const toolInput = heldInputOf(pending);
    // One call per decision: a retried request reuses its recorded result.
    const toolCallId = `stakes-${decisionId}`;
    // The turn held this call only once its gate passed, skill included;
    // admit that skill here, for this one dispatch.
    const rollCtx: ToolContext = {
      ...ctx,
      loadedSkills: new Set([
        ...(ctx.loadedSkills ?? []),
        ...HELD_TOOL_SKILLS[pending.held.toolName],
      ]),
    };
    const execute = () => dispatchSharedTool(tool, toolInput, rollCtx);
    const output = options.executeTool
      ? await options.executeTool({ toolCallId, tool, input: toolInput, execute })
      : await execute();
    if (isDenied(output)) {
      throw new FrameRequestError(
        output.reason ?? `The ${tool.name} call was refused.`,
        409,
        "FRAME_DECISION_REFUSED"
      );
    }
    rollResult = { toolCallId, toolName: pending.held.toolName, output };
    const record: PendingTurnStakes = {
      ...pending,
      answer: { choice: "roll", toolResult: rollResult },
    };
    // Record the roll before the continuation runs, in a revision-checked
    // write under the decision's fence, as a push records its answer. The
    // turn's picture (#1291) can settle into the stored pendingTurn while the
    // pause waited or the roll ran: keep what settled rather than writing
    // back the `pending` this request read, and continue over the same.
    await ctx.sessions.mutate(sessionId, (current) => {
      const stored = current.worldState?.pendingTurn;
      if (
        stored?.phase !== "stakes" ||
        stored.requestId !== pending.requestId ||
        stored.awaiting.decisionId !== decisionId ||
        stored.answer !== undefined
      ) {
        throw new FrameRequestError(
          "That decision is no longer waiting on this session. Reload before acting.",
          409,
          "FRAME_DECISION_STALE"
        );
      }
      current.worldState = {
        ...(current.worldState ?? {}),
        pendingTurn: withSettledPictures(record, stored.beats),
      };
      settledBeats = stored.beats;
    });
  }

  // Continue from the state the roll left.
  const fresh = await ctx.sessions.get(sessionId);
  if (!fresh) throw new Error(`Session disappeared during decision: ${sessionId}`);
  // On the reuse path no mutate ran: take what settled from the stored
  // pending turn as this read finds it.
  if (!settledBeats) settledBeats = fresh.worldState?.pendingTurn?.beats;
  const answered: PendingTurnStakes = {
    ...pending,
    answer: { choice: "roll", toolResult: rollResult },
  };
  const continued = settledBeats ? withSettledPictures(answered, settledBeats) : answered;
  return continuePendingTurn(fresh, continued, rollResult, {
    turnPort: options.turnPort,
    signal: options.signal,
    writeFence: options.writeFence,
    requestId: options.requestId,
    executeTool: options.executeTool,
  });
}

/**
 * Rethink on a STAKES pause: drop the pause and hand back the pre-turn
 * frame. Runs no tool and spends nothing; frameTurn, frameHistory and
 * turnBeats are left as they are.
 */
async function rethinkHeldCall(
  sessionId: string,
  pending: PendingTurnStakes,
  decisionId: string,
  ctx: ToolContext,
  options: FrameDecisionOptions
): Promise<FrameRethinkResult> {
  // The same guard the resume's commit makes: the stored pause must still be
  // this request's, waiting on this decision, with no roll recorded since.
  await ctx.sessions.mutate(sessionId, (current) => {
    const stored = current.worldState?.pendingTurn;
    if (
      stored?.phase !== "stakes" ||
      stored.requestId !== pending.requestId ||
      stored.awaiting.decisionId !== decisionId ||
      stored.answer !== undefined
    ) {
      throw new FrameRequestError(
        "That decision is no longer waiting on this session. Reload before acting.",
        409,
        "FRAME_DECISION_STALE"
      );
    }
    const { pendingTurn: _dropped, ...rest } = current.worldState ?? {};
    current.worldState = rest;
  });
  // The pause is gone: anything failing after this point happened after the
  // decision changed the session.
  options.onExecutionStart?.();
  const frame = await projectGameFrame(sessionId);
  if (!frame) throw new Error(`Session disappeared during decision: ${sessionId}`);
  return { rethink: true, frame };
}

/**
 * Answer the session's paused turn and commit it — or, on a rethink, drop
 * it. Throws FrameRequestError (409) when the decision does not match the
 * paused turn or its tool refuses — in both cases before anything is written.
 */
export async function runFrameDecision(
  sessionId: string,
  input: FrameDecisionInput,
  options: FrameDecisionOptions = {}
): Promise<FrameTurnResult | FrameRethinkResult> {
  const ctx: ToolContext = {
    ...createSqliteToolContext({ writeFence: options.writeFence }),
    sessionId,
    abortSignal: options.signal,
    loadedSkills: new Set<string>(),
  };
  const session = await ctx.sessions.get(sessionId);
  const pending = assertFrameDecision(session, input.decisionId, input.choice);
  // admission lets only "roll" and "rethink" through on a STAKES pause.
  if (pending.phase === "stakes") {
    return input.choice === "rethink"
      ? rethinkHeldCall(sessionId, pending, input.decisionId, ctx, options)
      : rollHeldCall(sessionId, pending, input.decisionId, ctx, options);
  }
  // admission refuses a rethink on a DECIDE pause; narrow for the answer.
  const choice = input.choice;
  if (choice === "rethink") {
    throw new FrameRequestError(
      `The turn is waiting on a ${pending.awaiting.kind} decision; "rethink" does not answer it.`,
      409,
      "FRAME_DECISION_MISMATCH"
    );
  }
  const resolution = pending.beats.at(-1)?.resolution;
  const actorId = pending.awaiting.actorId;

  // Answered before, but NARRATE never committed: the tool already ran and
  // its result is stored with the answer. Resume over it rather than
  // spending (or refunding) a second time. A stored accept ran no tool, so a
  // push or resist replacing it falls through and runs its tool.
  if (pending.answer && (pending.answer.choice !== "accept" || choice === "accept")) {
    options.onExecutionStart?.();
    const toolResult = pending.answer.toolResult;
    // A stored accept keeps the paused beats as they were; answer them now.
    const resumed =
      pending.answer.choice === "accept"
        ? { ...answeredPendingTurn(pending, "accept", session!, undefined), answer: pending.answer }
        : pending;
    return resumePendingTurn(session!, resumed, toolResult ? [toolResult] : [], {
      turnPort: options.turnPort,
      signal: options.signal,
      writeFence: options.writeFence,
      requestId: options.requestId,
      executeTool: options.executeTool,
    });
  }

  const extra: PendingTurnToolResult[] = [];
  if (choice !== "accept") {
    if (!resolution) {
      throw new FrameRequestError(
        "The paused roll is missing; it cannot be answered.",
        409,
        "FRAME_DECISION_MISMATCH"
      );
    }
    const rules = (await ctx.getRules(session!)) as RulesContext;
    if (!getFitd(rules).stressSpends) {
      throw new FrameRequestError(
        "This world doesn't spend stress, so the roll can only be accepted.",
        409,
        "FRAME_DECISION_REFUSED"
      );
    }

    let tool: DispatchableSharedTool;
    let toolInput: Record<string, unknown>;
    if (choice === "push") {
      if (typeof resolution.roll.margin !== "number") {
        throw new FrameRequestError(
          "The paused roll carries no margin to push against.",
          409,
          "FRAME_DECISION_REFUSED"
        );
      }
      tool = pushRollTool;
      toolInput = {
        sessionId,
        characterId: actorId,
        originalRoll: resolution.roll.total,
        originalMargin: resolution.roll.margin,
        originalNatural: resolution.roll.natural,
      };
    } else {
      const damage = resolution.resistable?.damage;
      tool = resistConsequenceTool;
      toolInput = {
        sessionId,
        characterId: actorId,
        severity: severityOf(resolution),
        resistAbility: resistAbilityOf(session!, actorId, rules),
        consequence: resolution.resistable?.severity ?? resolution.summary,
        // The harm already landed on the actor in RESOLVE: resisting refunds it.
        ...(typeof damage === "number" && damage >= 1
          ? { damage: { amount: Math.round(damage), alreadyApplied: true } }
          : {}),
      };
    }

    options.onExecutionStart?.();
    // One call per decision: a retried request reuses its recorded result.
    const toolCallId = `decision-${input.decisionId}`;
    const execute = () => dispatchSharedTool(tool, toolInput, ctx);
    const output = options.executeTool
      ? await options.executeTool({ toolCallId, tool, input: toolInput, execute })
      : await execute();
    if (isDenied(output)) {
      throw new FrameRequestError(
        output.reason ?? `The ${tool.name} call was refused.`,
        409,
        "FRAME_DECISION_REFUSED"
      );
    }
    extra.push({ toolCallId, toolName: tool.name, output });
  } else {
    options.onExecutionStart?.();
  }

  // Resume from the state the decision left (stress spent, HP refunded).
  const fresh = await ctx.sessions.get(sessionId);
  if (!fresh) throw new Error(`Session disappeared during decision: ${sessionId}`);
  const answered: PendingTurn = {
    ...answeredPendingTurn(pending, choice, fresh, extra[0]?.output),
    answer: { choice, ...(extra[0] ? { toolResult: extra[0] } : {}) },
  };
  // Record the answer before NARRATE runs, in a revision-checked write under
  // the decision's fence: if narration fails the turn stays paused but
  // answered, and a later request resumes it without re-running the tool.
  // An accept is recorded over the beats as they were, offer intact, so a
  // push or resist can still replace it (it ran no tool).
  const record: PendingTurn =
    choice === "accept" ? { ...pending, answer: { choice: "accept" } } : answered;
  // The turn's picture (#1291) can settle into the stored pendingTurn while
  // the decision's tool runs: keep what settled rather than writing back the
  // `pending` this request read, and resume over the same.
  let resumed = answered;
  await ctx.sessions.mutate(sessionId, (current) => {
    const stored = current.worldState?.pendingTurn;
    if (
      stored?.requestId !== pending.requestId ||
      stored.awaiting.decisionId !== input.decisionId ||
      stored.answer?.choice !== pending.answer?.choice
    ) {
      throw new FrameRequestError(
        "That decision is no longer waiting on this session. Reload before acting.",
        409,
        "FRAME_DECISION_STALE"
      );
    }
    current.worldState = {
      ...(current.worldState ?? {}),
      pendingTurn: withSettledPictures(record, stored.beats),
    };
    resumed = withSettledPictures(answered, stored.beats);
  });
  return resumePendingTurn(fresh, resumed, extra, {
    turnPort: options.turnPort,
    signal: options.signal,
    writeFence: options.writeFence,
    requestId: options.requestId,
    executeTool: options.executeTool,
  });
}

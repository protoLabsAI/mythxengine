/**
 * Push Roll Tool (Shared)
 *
 * Spend stress for a bonus die after a failed or partial roll.
 *
 * Returns the v2 structured envelope. Mirrors `roll_test` / `attack`:
 * agent reads `outcome` + `summary` first, drills into `result` /
 * `state_delta` for mechanical detail. See
 * docs/context-compaction-architecture.md.
 */

import { z } from "zod";
import { defineSharedTool, type OutcomeType, type Trauma } from "@mythxengine/types";
import {
  createRNG,
  determineOutcome,
  pushRoll as enginePushRoll,
  ensureStressTracker,
  requireStressSpends,
  isRollUnder,
  type RulesContext,
  determineOutcomeFromConfig,
  inRanges,
} from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitStressChanged, emitTraumaGained } from "../events/emitters.js";

/**
 * Input schema for push_roll
 */
export const PushRollInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character spending stress to push"),
  originalRoll: z
    .number()
    .describe(
      "The original roll's total from roll_test (in a roll-under world, the die it rolled)"
    ),
  originalMargin: z
    .number()
    .describe("The original roll's margin from roll_test; positive = succeeded by that much"),
  originalNatural: z
    .number()
    .optional()
    .describe(
      "The original die, before modifiers. With it, a roll the world's always-fail band failed is refused (a push can't rescue it), and the outcomes use the world's critical rules."
    ),
});

export type PushRollInput = z.infer<typeof PushRollInputSchema>;

/** Categorical outcome — drives narration tone. */
export type PushRollOutcome = "pushed" | "trauma_gained";

/**
 * Mechanical detail block — the inner `result` of the envelope.
 */
export interface PushRollResult {
  characterId: string;
  characterName: string;
  bonus: number;
  bonusRoll: {
    expression: string;
    total: number;
    rolls: number[];
  };
  /**
   * The pushed total: the bonus adds to a roll-over total, and comes off a
   * roll-under die (it moves toward the target either way, like the margin).
   */
  newTotal: number;
  newMargin: number;
  /**
   * Outcome tier the original margin sat in (margin-only — criticals
   * were decided on the original natural die and a push can't create
   * or undo them).
   */
  previousOutcome: OutcomeType;
  /** Outcome tier the pushed margin lands in. The player-facing answer. */
  newOutcome: OutcomeType;
  /** Did the push change the tier? */
  outcomeImproved: boolean;
}

/**
 * State changes the push caused — RNG advances, stress goes up, may
 * cross the trauma threshold.
 */
export interface PushRollStateDelta {
  rng_advanced: true;
  stress: {
    previous: number;
    current: number;
    max: number;
    cost: number;
  };
  trauma_gained?: { name: string };
}

export interface PushRollSuggestedNext {
  consequence_guidance?: string;
}

export interface PushRollEnvelope {
  status: "ok";
  outcome: PushRollOutcome;
  summary: string;
  result: PushRollResult;
  state_delta: PushRollStateDelta;
  suggested_next: PushRollSuggestedNext;
}

/** @deprecated Use PushRollEnvelope. Kept as alias to ease migration. */
export type PushRollOutput = PushRollEnvelope;

/**
 * Diegetic one-liner. Examples:
 *   "Tester pushed past their limit — trauma 'Pushed Too Far'"
 *   "Tester pushed harder"
 *
 * Pronoun is gender-neutral ("their"). Per-character pronouns aren't
 * threaded through Character today; if/when they are, this can use
 * the character's configured pronoun.
 */
function buildSummary(
  characterName: string,
  traumaName: string | undefined,
  previousOutcome: OutcomeType,
  newOutcome: OutcomeType
): string {
  const shift =
    previousOutcome === newOutcome
      ? `still ${newOutcome}`
      : `${previousOutcome} upgraded to ${newOutcome}`;
  return traumaName
    ? `${characterName} pushed past their limit — trauma '${traumaName}' — ${shift}`
    : `${characterName} pushed harder — ${shift}`;
}

export const pushRollTool = defineSharedTool({
  name: "push_roll",
  description:
    "Spend stress to add a bonus die to a failed or partial roll (default: 2 stress for +1d6; the world's stressConfig can change both). Can trigger trauma if stress exceeds max. Returns an envelope with `outcome` ('pushed' or 'trauma_gained') and a one-line `summary` as the headline; mechanical detail is in `result` (including `previousOutcome` → `newOutcome`, the re-derived outcome tier for the pushed margin), stress/trauma changes in `state_delta`. Not available in worlds that don't spend stress (mechanics.fitd.stressSpends).",
  inputSchema: PushRollInputSchema,
  emits: [EventTypes.STRESS_CHANGED, EventTypes.TRAUMA_GAINED],

  handler: async (input, ctx): Promise<PushRollEnvelope> => {
    const readSession = async () => {
      const found = await ctx.sessions.get(input.sessionId);
      if (!found) {
        throw new Error(`Session not found: ${input.sessionId}`);
      }
      return found;
    };

    // The world's stressConfig sets the push's cost and bonus. Resolve it
    // before reading the session this tool writes back: a frame push can
    // land concurrent scene art while it awaits, and saves are
    // revision-checked, so the read-modify-write must not straddle it.
    const rules = (await ctx.getRules(await readSession())) as RulesContext;
    requireStressSpends(rules, "Pushing a roll");
    const stressConfig = rules.rules.mechanics.stressConfig;
    const { criticals, outcomeThresholds } = rules.rules.mechanics;
    // A roll the always-fail band failed can't be pushed into a success;
    // refused before any stress is spent
    if (
      input.originalNatural !== undefined &&
      inRanges(input.originalNatural, criticals.alwaysFail)
    ) {
      throw new Error(
        `A natural ${input.originalNatural} always fails in this world, so pushing can't change the outcome.`
      );
    }

    const session = await readSession();
    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    const stress = ensureStressTracker(character, stressConfig);
    const previousStress = stress.current;

    const rng = createRNG(session.rng);

    const result = enginePushRoll({
      rng,
      currentStress: stress.current,
      maxStress: stress.max,
      config: stressConfig,
    });

    // Keep the ensured tracker so the world's configured minimum survives
    // on a character without one.
    if (!character.stress) {
      character.stress = stress;
    }
    character.stress.current = result.newStress;

    let traumaName: string | undefined;
    if (result.traumaTriggered) {
      traumaName = "Pushed Too Far";
      if (!character.trauma) {
        character.trauma = [];
      }
      const newTrauma: Trauma = {
        id: `trauma-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        name: traumaName,
        description: `Trauma from pushing too hard: ${traumaName}`,
        acquiredAt: new Date().toISOString(),
      };
      character.trauma.push(newTrauma);
    }

    session.rng = rng.getState();
    await ctx.sessions.save(session);

    // Re-derive the outcome tier so the player gets "failure upgraded
    // to partial", not a bare margin to map themselves. With the original
    // die the world's critical rules apply (the die itself doesn't change);
    // without it, margin only.
    const noCrits = { success: [], failure: [] };
    const newMargin = input.originalMargin + result.bonus;
    const tierOf = (margin: number) =>
      input.originalNatural === undefined
        ? determineOutcome(margin, 0, outcomeThresholds, noCrits)
        : determineOutcomeFromConfig(margin, input.originalNatural, outcomeThresholds, criticals);
    const previousOutcome = tierOf(input.originalMargin);
    const newOutcome = tierOf(newMargin);

    emitStressChanged(
      ctx.eventBus,
      input.sessionId,
      {
        characterId: input.characterId,
        characterName: character.name,
        previousStress,
        newStress: result.newStress,
        maxStress: stress.max,
        reason: "push",
        cost: result.stressCost,
      },
      "push_roll",
      ctx.currentTurnId
    );

    if (result.traumaTriggered && traumaName) {
      emitTraumaGained(
        ctx.eventBus,
        input.sessionId,
        {
          characterId: input.characterId,
          characterName: character.name,
          trauma: traumaName,
          totalTraumas: character.trauma?.length ?? 1,
          triggerReason: "push",
        },
        "push_roll"
      );
    }

    const stateDelta: PushRollStateDelta = {
      rng_advanced: true,
      stress: {
        previous: previousStress,
        current: result.newStress,
        max: stress.max,
        cost: result.stressCost,
      },
    };
    if (traumaName) stateDelta.trauma_gained = { name: traumaName };

    // Why hardcoded guidance instead of getGMMoves / buildConsequenceGuidance:
    // those helpers are keyed on the 5-tier outcome + position model used by
    // resolution tools (roll_test, attack) — partial/failure/critical_failure ×
    // controlled/risky/desperate. push_roll has its own categorical outcome
    // enum ('pushed' / 'trauma_gained') that doesn't map onto that grid.
    // Trauma in particular is a scene-warping beat, not a categorical GM
    // move — narrative guidance fits where a move suggestion wouldn't.
    // resist_consequence handles the same situation identically; if you
    // change one, change both.
    const suggestedNext: PushRollSuggestedNext = {};
    if (traumaName) {
      suggestedNext.consequence_guidance =
        "Trauma is a scene-warping event — narrate the breakdown, then leave the trauma's flavor visible in subsequent beats.";
    }

    return {
      status: "ok",
      outcome: traumaName ? "trauma_gained" : "pushed",
      summary: buildSummary(character.name, traumaName, previousOutcome, newOutcome),
      result: {
        characterId: input.characterId,
        characterName: character.name,
        bonus: result.bonus,
        bonusRoll: result.bonusRoll,
        newTotal: isRollUnder(rules)
          ? input.originalRoll - result.bonus
          : input.originalRoll + result.bonus,
        newMargin,
        previousOutcome,
        newOutcome,
        outcomeImproved: newOutcome !== previousOutcome,
      },
      state_delta: stateDelta,
      suggested_next: suggestedNext,
    };
  },
});

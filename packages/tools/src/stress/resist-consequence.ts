/**
 * Resist Consequence Tool (Shared)
 *
 * Spend stress to reduce or avoid a consequence.
 *
 * Returns the v2 structured envelope. Mirrors `roll_test` / `attack` /
 * `push_roll`: agent reads `outcome` + `summary` first, drills into
 * `result` / `state_delta` for mechanical detail.
 */

import { z } from "zod";
import { defineSharedTool, type Trauma } from "@mythxengine/types";
import {
  createRNG,
  requireKnownAbility,
  resistConsequence as engineResist,
  ensureStressTracker,
  requireStressSpends,
  type RulesContext,
} from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitStressChanged, emitTraumaGained } from "../events/emitters.js";
import { emitCharacterUpdatedFor } from "../events/character-state.js";
import {
  describeDamage,
  isDownFromWounds,
  sufferDamage,
  type DamageReport,
} from "../health/suffer-damage.js";

/**
 * Input schema for resist_consequence
 */
export const ResistConsequenceInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character resisting the consequence"),
  severity: z
    .enum(["minor", "moderate", "severe"])
    .describe("Severity of consequence to resist (affects stress cost)"),
  resistAbility: z
    .string()
    .min(1)
    .describe(
      "Ability id to roll for potential cost reduction, from the session's world (the default world: STR, AGI, WIT, CON)"
    ),
  consequence: z.string().optional().describe("Description of the consequence being resisted"),
  damage: z
    .object({
      amount: z.coerce
        .number()
        .int()
        .min(1)
        .describe("HP damage of the consequence being resisted"),
      alreadyApplied: z
        .boolean()
        .default(false)
        .describe(
          "True when the damage already hit the character's HP (e.g. a preceding attack envelope applied it) — the tool then refunds the reduction instead of applying the remainder. In worlds with Health and Wounds a Wound can't be refunded: resist before the damage lands."
        ),
      damageType: z
        .string()
        .optional()
        .describe("Kind of damage, for the wound table in worlds with Health and Wounds"),
    })
    .optional()
    .describe(
      "Mechanical damage consequence. When provided the tool applies the resist result to HP itself: a successful resist halves the damage (rounded down — 1 becomes 0), a failed resist lets it land in full. Without this, the resist is stress-only and any mechanical effect is the GM's to apply."
    ),
});

export type ResistConsequenceInput = z.infer<typeof ResistConsequenceInputSchema>;

/** Categorical outcome — drives narration tone. */
export type ResistConsequenceOutcome = "reduced" | "absorbed" | "trauma_gained";

/**
 * Mechanical detail block — the inner `result` of the envelope.
 */
export interface ResistConsequenceResult {
  character: string;
  consequence?: string;
  resistAbility: string;
  abilityMod: number;
  resistRoll: number;
  reduced: boolean;
  severity: "minor" | "moderate" | "severe";
}

export interface ResistConsequenceStateDelta {
  rng_advanced: true;
  stress: {
    previous: number;
    current: number;
    max: number;
    cost: number;
  };
  trauma_gained?: { name: string };
  /** Present when the input carried a mechanical `damage` consequence. */
  consequence_damage?: {
    /** Damage the consequence threatened. */
    original: number;
    /** Damage that actually stands after the resist. */
    final: number;
    /** HP refunded (alreadyApplied) or subtracted (not yet applied) by this call. */
    hp_delta: number;
  };
  hp?: {
    previous: number;
    current: number;
    max: number;
  };
  /** Wounds the damage dealt, with their table rolls (worlds with Health and Wounds) */
  wounds?: DamageReport["wounds"];
  wounds_taken?: DamageReport["woundsTaken"];
  /** A death save is due */
  death_save_required?: true;
}

export interface ResistConsequenceSuggestedNext {
  consequence_guidance?: string;
}

export interface ResistConsequenceEnvelope {
  status: "ok";
  outcome: ResistConsequenceOutcome;
  summary: string;
  result: ResistConsequenceResult;
  state_delta: ResistConsequenceStateDelta;
  suggested_next: ResistConsequenceSuggestedNext;
}

/** @deprecated Use ResistConsequenceEnvelope. Kept as alias to ease migration. */
export type ResistConsequenceOutput = ResistConsequenceEnvelope;

/**
 * Diegetic one-liner. Examples:
 *   "Tester pushed past their limit — trauma 'Breaking Point'"
 *   "Tester shrugged off the moderate hit"
 *   "Tester absorbed the moderate consequence"
 *
 * Pronoun is gender-neutral ("their"). Per-character pronouns aren't
 * threaded through Character today; if/when they are, this can use
 * the character's configured pronoun.
 */
function buildSummary(
  characterName: string,
  severity: "minor" | "moderate" | "severe",
  reduced: boolean,
  traumaName: string | undefined,
  damageNote: string | undefined
): string {
  const note = damageNote ? ` — ${damageNote}` : "";
  if (traumaName) {
    return `${characterName} pushed past their limit — trauma '${traumaName}'${note}`;
  }
  return reduced
    ? `${characterName} shrugged off the ${severity} hit${note}`
    : `${characterName} absorbed the ${severity} consequence${note}`;
}

export const resistConsequenceTool = defineSharedTool({
  name: "resist_consequence",
  description:
    "Spend stress to reduce a consequence. Roll ability to potentially reduce cost. Base cost by severity defaults to Minor=1, Moderate=2, Severe=3 (the world's stressConfig can change them). Pass `damage` when the consequence is HP damage — the tool then applies the mechanical effect itself (successful resist halves it, failed resist lands in full; set `alreadyApplied` if the damage already hit HP so it refunds the reduction). Returns an envelope with `outcome` ('reduced', 'absorbed', or 'trauma_gained') and a one-line `summary` as the headline; stress/trauma/HP changes in `state_delta`. Not available in worlds that don't spend stress (mechanics.fitd.stressSpends).",
  inputSchema: ResistConsequenceInputSchema,
  emits: [EventTypes.STRESS_CHANGED, EventTypes.TRAUMA_GAINED, EventTypes.CHARACTER_UPDATED],

  handler: async (input, ctx): Promise<ResistConsequenceEnvelope> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    // The resist ability must be one this world defines, and the world's
    // stressConfig sets the resist costs and threshold.
    const rules = (await ctx.getRules(session)) as RulesContext;
    requireStressSpends(rules, "Resisting a consequence");
    const resistAbility = requireKnownAbility(rules, input.resistAbility);
    const stressConfig = rules.rules.mechanics.stressConfig;

    // With Wounds, damage that already landed can be refunded only when it
    // provably dealt no Wound: Health plus the damage still fits under the
    // max, and the character isn't down. Checked before anything changes.
    if (
      input.damage?.alreadyApplied &&
      rules.rules.mechanics.health.model === "health_wounds" &&
      (isDownFromWounds(character, rules) ||
        character.hp.current + input.damage.amount > character.hp.max)
    ) {
      throw new Error(
        "That damage may already have dealt a Wound, which can't be refunded. In a world with Health and Wounds, resist before the damage lands (without alreadyApplied)."
      );
    }

    // Assign the ensured tracker before the engine runs: engineResist reads
    // character.stress, so a character without one must start from the
    // world's configured minimum, not 0.
    const stress = ensureStressTracker(character, stressConfig);
    if (!character.stress) {
      character.stress = stress;
    }
    const previousStress = stress.current;

    const rng = createRNG(session.rng);

    const result = engineResist({
      character,
      resistAbility,
      severity: input.severity,
      rng,
      config: stressConfig,
    });

    character.stress.current = result.newStress;

    let traumaName: string | undefined;
    if (result.traumaTriggered) {
      traumaName = "Breaking Point";
      if (!character.trauma) {
        character.trauma = [];
      }
      const newTrauma: Trauma = {
        id: `trauma-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        name: traumaName,
        description: `Trauma from resisting consequences: ${traumaName}`,
        acquiredAt: new Date().toISOString(),
      };
      character.trauma.push(newTrauma);
    }

    // Apply the mechanical consequence when one was given (feel-report
    // gap #4: a resist's effect must not be invisible GM bookkeeping).
    // Reduction follows result.reduced — trauma can land on the same
    // call without changing whether the resist itself worked.
    let consequenceDamage: ResistConsequenceStateDelta["consequence_damage"];
    let hpAfter: ResistConsequenceStateDelta["hp"];
    let damageNote: string | undefined;
    let harm: DamageReport | undefined;
    if (input.damage) {
      const original = input.damage.amount;
      const final = result.reduced ? Math.floor(original / 2) : original;
      const previousHp = character.hp.current;
      let hpDelta: number;
      if (input.damage.alreadyApplied) {
        // Damage already hit HP — refund the part the resist negated.
        character.hp.current = Math.min(character.hp.max, previousHp + (original - final));
        hpDelta = character.hp.current - previousHp;
      } else {
        // By the world's health model: with Wounds, Health can reset, so the
        // delta is the damage that landed, not the change in Health
        harm = sufferDamage(character, final, rules, rng, {
          damageType: input.damage.damageType,
        });
        hpDelta = harm.damageTaken > 0 ? -harm.damageTaken : 0;
      }
      consequenceDamage = {
        original,
        final,
        hp_delta: hpDelta,
      };
      hpAfter = { previous: previousHp, current: character.hp.current, max: character.hp.max };
      damageNote = result.reduced
        ? final === 0
          ? `${original} damage negated entirely`
          : `${original} damage reduced to ${final}`
        : `${original} damage lands in full`;
      const woundNote = harm && describeDamage(harm);
      if (woundNote) damageNote += ` (${woundNote})`;
    }

    session.rng = rng.getState();
    await ctx.sessions.save(session);

    if (consequenceDamage && (consequenceDamage.hp_delta !== 0 || harm?.woundsTaken?.length)) {
      emitCharacterUpdatedFor(
        ctx.eventBus,
        input.sessionId,
        character,
        session,
        {
          hpDelta: consequenceDamage.hp_delta,
          reason: input.consequence ?? "resisted consequence",
          ...(harm?.woundsTaken?.length ? { woundsGained: harm.woundsTaken.length } : {}),
        },
        "resist_consequence"
      );
    }

    emitStressChanged(
      ctx.eventBus,
      input.sessionId,
      {
        characterId: input.characterId,
        characterName: character.name,
        previousStress,
        newStress: result.newStress,
        maxStress: stress.max,
        reason: "resist",
        cost: result.stressCost,
      },
      "resist_consequence",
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
          triggerReason: "resist",
        },
        "resist_consequence"
      );
    }

    const outcome: ResistConsequenceOutcome = traumaName
      ? "trauma_gained"
      : result.reduced
        ? "reduced"
        : "absorbed";

    const stateDelta: ResistConsequenceStateDelta = {
      rng_advanced: true,
      stress: {
        previous: previousStress,
        current: result.newStress,
        max: stress.max,
        cost: result.stressCost,
      },
    };
    if (traumaName) stateDelta.trauma_gained = { name: traumaName };
    if (consequenceDamage) {
      stateDelta.consequence_damage = consequenceDamage;
      stateDelta.hp = hpAfter;
    }
    if (harm?.wounds) {
      stateDelta.wounds = harm.wounds;
      if (harm.woundsTaken?.length) stateDelta.wounds_taken = harm.woundsTaken;
      if (harm.deathSaveRequired) stateDelta.death_save_required = true;
    }

    // Why hardcoded guidance instead of getGMMoves / buildConsequenceGuidance:
    // those helpers are keyed on the 5-tier outcome + position model used by
    // resolution tools (roll_test, attack) — partial/failure/critical_failure ×
    // controlled/risky/desperate. resist_consequence has its own categorical
    // outcome enum ('reduced' / 'absorbed' / 'trauma_gained') that doesn't
    // map onto that grid. Trauma in particular is a scene-warping beat, not
    // a categorical GM move — narrative guidance fits where a move suggestion
    // wouldn't. push_roll handles the same situation identically; if you
    // change one, change both.
    const suggestedNext: ResistConsequenceSuggestedNext = {};
    if (traumaName) {
      suggestedNext.consequence_guidance =
        "Trauma is a scene-warping event — narrate the breakdown, then leave the trauma's flavor visible in subsequent beats.";
    }

    return {
      status: "ok",
      outcome,
      summary: buildSummary(character.name, input.severity, result.reduced, traumaName, damageNote),
      result: {
        character: character.name,
        consequence: input.consequence,
        resistAbility,
        abilityMod: result.resistRoll?.abilityMod ?? 0,
        resistRoll: result.resistRoll?.total ?? 0,
        reduced: result.reduced,
        severity: input.severity,
      },
      state_delta: stateDelta,
      suggested_next: suggestedNext,
    };
  },
});

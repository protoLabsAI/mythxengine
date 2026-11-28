/**
 * Apply Damage Tool (Shared)
 *
 * Apply damage directly to a combatant (bypassing attack roll).
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { createRNG, type RulesContext } from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitCombatEvent } from "../events/emitters.js";
import { emitCharacterUpdatedFor, isPlayerCharacter } from "../events/character-state.js";
import { getCombatant } from "./helpers.js";
import { sufferDamage, type WoundTaken } from "../health/suffer-damage.js";

/**
 * Input schema for apply_damage
 */
export const ApplyDamageInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  targetId: z.string().describe("Target combatant ID"),
  amount: z.coerce.number().int().nonnegative().describe("Damage amount (must be >= 0)"),
  wounds: z.coerce
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Wounds dealt directly, skipping Health (worlds with Health and Wounds)"),
  damageType: z
    .string()
    .optional()
    .describe(
      "Kind of damage: picks the wound table in worlds with Health and Wounds (the world's default otherwise)"
    ),
});

export type ApplyDamageInput = z.infer<typeof ApplyDamageInputSchema>;

/**
 * Output type for apply_damage
 */
export interface ApplyDamageOutput {
  target: string;
  /**
   * The damage that landed: the HP lost. Less than the amount asked for
   * when the target had less HP left, or when armor absorbed part of it,
   * as `damage_character` reports it.
   */
  damage: number;
  hp: {
    previous: number;
    current: number;
    max: number;
  };
  /** Wounds before and after (worlds with Health and Wounds) */
  wounds?: { previous: number; current: number; max: number };
  /** Each Wound taken and its wound-table roll */
  woundsTaken?: WoundTaken[];
  /** A death save is due */
  deathSaveRequired?: boolean;
  /** The world's death-save custom test (roll it with roll_custom_test) */
  deathSaveTestId?: string;
  defeated: boolean;
}

/**
 * Apply damage tool definition
 */
export const applyDamageTool = defineSharedTool({
  name: "apply_damage",
  description:
    "Apply damage directly to a combatant (bypassing attack roll). In worlds with Health and Wounds, damage that reaches 0 Health deals a Wound (rolled on the wound table), and `wounds` deals Wounds directly.",
  inputSchema: ApplyDamageInputSchema,
  emits: [EventTypes.DAMAGE_TAKEN, EventTypes.CHARACTER_UPDATED],

  // Gate: combat must be active and target must be in turnOrder.
  // Mirrors `attack`'s gate (cc-2.18 pattern #1) so the LLM can't
  // mutate combatant HP outside an active encounter — same RPG
  // invariant, same denial shape so the model can self-correct.
  gate: async (input, ctx) => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      return { allow: false, reason: `Session not found: ${input.sessionId}.` };
    }
    if (!session.combat || !session.combat.active) {
      return {
        allow: false,
        reason:
          "No active combat. apply_damage only mutates combatants in a running encounter — call `start_combat` first if combat just began.",
      };
    }
    if (!new Set(session.combat.turnOrder).has(input.targetId)) {
      return {
        allow: false,
        reason: `Target "${input.targetId}" is not in the active combat's turn order.`,
      };
    }
    return { allow: true };
  },

  handler: async (input, ctx): Promise<ApplyDamageOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const target = getCombatant(session, input.targetId);
    if (!target) {
      throw new Error(`Target not found: ${input.targetId}`);
    }

    const rules = (await ctx.getRules(session)) as RulesContext;
    const rng = createRNG(session.rng);
    const previousHp = target.hp.current;
    const harm = sufferDamage(target, input.amount, rules, rng, {
      damageType: input.damageType,
      wounds: input.wounds,
    });
    session.rng = rng.getState();
    await ctx.sessions.save(session);

    // Emit damage taken event
    emitCombatEvent(
      ctx.eventBus,
      input.sessionId,
      EventTypes.DAMAGE_TAKEN,
      {
        targetId: input.targetId,
        targetName: target.name,
        damage: harm.damageTaken,
        previousHp,
        currentHp: target.hp.current,
        defeated: harm.defeated,
      },
      "apply_damage",
      ctx.currentTurnId
    );

    // Also emit CHARACTER_UPDATED with the full snapshot so the web
    // sync hook can update the party sidebar — DAMAGE_TAKEN alone
    // only updates `state.combat`. Skip for enemies (sidebar only
    // shows player party). See docs/audits/chat-flow-audit.md §2.1.
    if (isPlayerCharacter(session, input.targetId)) {
      emitCharacterUpdatedFor(
        ctx.eventBus,
        input.sessionId,
        target,
        session,
        {
          // What the target actually lost, not what was asked for: an
          // overkill hit costs it only the HP it had, and armor can absorb
          // part of a hit. `attack` reports the same way (#844).
          hpDelta: -harm.damageTaken,
          ...(harm.woundsTaken?.length ? { woundsGained: harm.woundsTaken.length } : {}),
        },
        "apply_damage",
        ctx.currentTurnId
      );
    }

    return {
      target: target.name,
      damage: harm.damageTaken,
      hp: {
        previous: previousHp,
        current: target.hp.current,
        max: target.hp.max,
      },
      ...(harm.wounds ? { wounds: harm.wounds } : {}),
      ...(harm.woundsTaken?.length ? { woundsTaken: harm.woundsTaken } : {}),
      ...(harm.deathSaveRequired ? { deathSaveRequired: true } : {}),
      ...(harm.deathSaveTestId ? { deathSaveTestId: harm.deathSaveTestId } : {}),
      defeated: harm.defeated,
    };
  },
});

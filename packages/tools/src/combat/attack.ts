/**
 * Attack Tool (Shared)
 *
 * Perform an attack against a target.
 */

import { z } from "zod";
import {
  defineSharedTool,
  type Character,
  type Enemy,
  type OutcomeType,
  type GMMove,
  type Position,
  getGMMoves,
} from "@mythxengine/types";
import { createRNG, resolveAttack, parseWeapons, type RulesContext } from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitCombatEvent } from "../events/emitters.js";
import { emitCharacterUpdatedFor, isPlayerCharacter } from "../events/character-state.js";
import { autoTickClocks, type ClockTickResult } from "../clocks/index.js";

/**
 * Input schema for attack
 */
export const AttackInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  attackerId: z.string().describe("Attacking combatant ID"),
  defenderId: z.string().describe("Defending combatant ID"),
  weaponIndex: z.coerce
    .number()
    .optional()
    .default(0)
    .describe("Index of weapon to use (default 0)"),
  advantageSources: z
    .array(z.string())
    .optional()
    .describe("Sources granting advantage (e.g., 'flanking', 'high ground')"),
  disadvantageSources: z
    .array(z.string())
    .optional()
    .describe("Sources granting disadvantage (e.g., 'darkness', 'cover')"),
  damageType: z
    .string()
    .optional()
    .default("physical")
    .describe("Damage type for resistance/vulnerability calculation"),
  position: z
    .enum(["controlled", "risky", "desperate"])
    .optional()
    .default("risky")
    .describe("Position (risk level): controlled, risky (default), desperate"),
  autoTickClockIds: z
    .array(z.string())
    .optional()
    .describe("Clock IDs to automatically tick on partial/failure outcomes"),
});

export type AttackInput = z.infer<typeof AttackInputSchema>;

/**
 * Output type for attack
 */
export interface AttackOutput {
  attacker: string;
  defender: string;
  weapon: string;
  /** @deprecated Use outcome instead */
  hit: boolean;
  /** Five-tier outcome */
  outcome: OutcomeType;
  advantageState: "advantage" | "disadvantage" | "normal";
  roll: {
    natural: number;
    total: number;
    advantage?: {
      bothRolls: [number, number];
      selected: "higher" | "lower";
    };
  };
  critical?: "hit" | "miss";
  /** Full damage on success/critical_success */
  damage?: number;
  /** Graze damage on partial (50% of full) */
  grazeDamage?: number;
  damageModification?: {
    reason: "resistance" | "vulnerability";
    originalDamage: number;
    finalDamage: number;
  };
  defenderHp: {
    current: number;
    max: number;
  };
  defeated: boolean;
  /** Position used for this attack */
  position: Position;
  /** Suggested GM moves on partial/failure */
  suggestedMoves?: GMMove[];
  /** Human-readable consequence guidance */
  consequenceGuidance?: string;
  /** Clocks that were auto-ticked due to partial/failure outcome */
  clocksTicked?: ClockTickResult[];
}

/**
 * Helper to get a combatant by ID
 */
function getCombatant(
  session: {
    characters: Record<string, Character>;
    enemies: Record<string, Enemy>;
  },
  id: string
): Character | Enemy | null {
  return session.characters[id] || session.enemies[id] || null;
}

/**
 * Attack tool definition
 */
export const attackTool = defineSharedTool({
  name: "attack",
  description:
    "Perform an attack against a target. Supports advantage/disadvantage and damage type for resistance/vulnerability.",
  inputSchema: AttackInputSchema,
  emits: [EventTypes.DAMAGE_DEALT, EventTypes.CHARACTER_UPDATED],

  handler: async (input, ctx): Promise<AttackOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const attacker = getCombatant(session, input.attackerId);
    if (!attacker) {
      throw new Error(`Attacker not found: ${input.attackerId}`);
    }

    const defender = getCombatant(session, input.defenderId);
    if (!defender) {
      throw new Error(`Defender not found: ${input.defenderId}`);
    }

    // Get weapon
    const weapons = "attacks" in attacker ? attacker.attacks : [];
    const weaponFromEquipment =
      "equipment" in attacker ? parseWeapons(attacker.equipment.weapons) : [];

    const allWeapons = [...weapons, ...weaponFromEquipment];
    const weapon = allWeapons[input.weaponIndex];

    if (!weapon) {
      if (allWeapons.length === 0) {
        throw new Error(
          `${attacker.name} has no weapons. Pass weapons at character creation, ` +
            `or use the inventory tools (add_item / equip_item) to arm them.`
        );
      }
      const available = allWeapons.map((w, i) => `[${i}] ${w.name}`).join(", ");
      throw new Error(
        `No weapon at index ${input.weaponIndex} for ${attacker.name}. Available: ${available}.`
      );
    }

    // Load rules context
    const rules = (await ctx.getRules(session)) as RulesContext;

    const rng = createRNG(session.rng);
    const result = resolveAttack({
      attacker,
      defender,
      weapon,
      rng,
      advantageSources: input.advantageSources,
      disadvantageSources: input.disadvantageSources,
      damageType: input.damageType,
      rules,
      position: input.position,
    });

    // Apply damage based on outcome
    // Full damage on success/critical_success
    if (result.hit && result.damage !== undefined) {
      defender.hp.current = Math.max(0, defender.hp.current - result.damage);
    }
    // Graze damage on partial
    if (result.outcome === "partial" && result.grazeDamage !== undefined) {
      defender.hp.current = Math.max(0, defender.hp.current - result.grazeDamage);
    }

    // Update RNG state
    session.rng = rng.getState();
    await ctx.sessions.save(session);

    // Emit damage event if damage was dealt (full hit or graze)
    const damageDealt = result.damage ?? result.grazeDamage;
    if (damageDealt !== undefined && damageDealt > 0) {
      emitCombatEvent(
        ctx.eventBus,
        input.sessionId,
        EventTypes.DAMAGE_DEALT,
        {
          attackerId: input.attackerId,
          attackerName: attacker.name,
          defenderId: input.defenderId,
          defenderName: defender.name,
          damage: damageDealt,
          weapon: weapon.name,
          critical: result.critical,
          outcome: result.outcome,
          isGraze: result.outcome === "partial",
          defeated: defender.hp.current <= 0,
        },
        "attack",
        ctx.currentTurnId
      );

      // Sync the defender's HP into the party sidebar — but only when
      // the defender is a party character. DAMAGE_DEALT alone updates
      // `state.combat`; the sidebar reads from `state.characters`.
      // See docs/audits/chat-flow-audit.md §2.1.
      if (isPlayerCharacter(session, input.defenderId)) {
        emitCharacterUpdatedFor(
          ctx.eventBus,
          input.sessionId,
          defender as Character,
          session,
          { hpDelta: -damageDealt },
          "attack"
        );
      }
    }

    // Build roll info with advantage details
    const rollInfo: AttackOutput["roll"] = {
      natural: result.roll.natural,
      total: result.roll.total,
    };
    if (result.roll.advantage) {
      rollInfo.advantage = {
        bothRolls: result.roll.advantage.bothRolls,
        selected: result.roll.advantage.selected,
      };
    }

    // Determine suggested GM moves for partial/failure outcomes
    const position = input.position ?? "risky";
    const suggestedMoves =
      result.outcome === "partial" ||
      result.outcome === "failure" ||
      result.outcome === "critical_failure"
        ? getGMMoves(result.outcome, position)
        : undefined;

    // Generate human-readable consequence guidance
    let consequenceGuidance: string | undefined;
    if (suggestedMoves && suggestedMoves.length > 0) {
      const positionDesc =
        position === "controlled" ? "minor" : position === "risky" ? "moderate" : "severe";
      const outcomeDesc =
        result.outcome === "partial"
          ? "Partial hit (graze)"
          : result.outcome === "critical_failure"
            ? "Critical miss"
            : "Miss";
      consequenceGuidance = `${outcomeDesc} at ${position} position. Apply a ${positionDesc} consequence: ${suggestedMoves.slice(0, 2).join(" or ")}.`;
    }

    // Build response
    const response: AttackOutput = {
      attacker: attacker.name,
      defender: defender.name,
      weapon: weapon.name,
      hit: result.hit,
      outcome: result.outcome,
      advantageState: result.advantageState,
      roll: rollInfo,
      critical: result.critical,
      damage: result.damage,
      grazeDamage: result.grazeDamage,
      defenderHp: {
        current: defender.hp.current,
        max: defender.hp.max,
      },
      defeated: defender.hp.current <= 0,
      position,
      suggestedMoves,
      consequenceGuidance,
    };

    // Include damage modification info if resistance/vulnerability applied
    if (result.damageModification) {
      response.damageModification = result.damageModification;
    }

    // Auto-tick clocks on partial/failure if specified
    const clocksTicked = autoTickClocks(
      session,
      result.outcome,
      input.autoTickClockIds,
      ctx.eventBus,
      input.sessionId,
      "attack",
      ctx.currentTurnId
    );

    if (clocksTicked) {
      await ctx.sessions.save(session);
      response.clocksTicked = clocksTicked;
    }

    return response;
  },
});

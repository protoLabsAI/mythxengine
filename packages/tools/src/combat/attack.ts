/**
 * Attack Tool (Shared)
 *
 * Perform an attack against a target.
 *
 * Returns the v2 structured envelope: agent reads `outcome` + `summary`
 * as headline, drills into `result` / `state_delta` / `suggested_next`
 * for mechanical detail. Mirrors `roll_test`. See
 * docs/context-compaction-architecture.md.
 */

import { z } from "zod";
import {
  defineSharedTool,
  type Character,
  type Enemy,
  type Weapon,
  type OutcomeType,
  type GMMove,
  type Position,
  type EffectLevel,
  getGMMoves,
  buildConsequenceGuidance,
} from "@mythxengine/types";
import {
  createRNG,
  getFitd,
  resolveAttack,
  parseWeapons,
  getWeaponParseOptions,
  type RulesContext,
} from "@mythxengine/engine";
import { equippedArmorValue, getEquippedItems } from "@mythxengine/types";
import { describeStressGain, gainStress, type StressGain } from "../stress/penalty.js";
import { EventTypes } from "../events/channels.js";
import { emitCombatEvent } from "../events/emitters.js";
import { emitCharacterUpdatedFor, isPlayerCharacter } from "../events/character-state.js";
import { autoTickClocks, clocksToTickByHand, type ClockTickResult } from "../clocks/index.js";
import { requireSkill } from "../skills/load-skill.js";
import {
  describeDamage,
  sufferDamage,
  weaponDamageType,
  type WoundTaken,
} from "../health/suffer-damage.js";
import {
  describeTriggeredTests,
  emitTriggeredTests,
  fireTriggeredTests,
  type TriggeredTest,
} from "../custom-tests/triggers.js";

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
    .describe(
      "Damage type (defaults to the weapon's, then 'physical'): picks resistance/vulnerability and, in worlds with Health and Wounds, the wound table"
    ),
  position: z
    .enum(["controlled", "risky", "desperate"])
    .optional()
    .default("risky")
    .describe(
      "Position (risk level): controlled, risky (default), desperate. Ignored in worlds without position and effect (mechanics.fitd.positionEffect)."
    ),
  effectLevel: z
    .enum(["limited", "standard", "great"])
    .optional()
    .default("standard")
    .describe(
      "Effect level (impact). limited=0.5× damage, standard=1× (default), great=1.5×. Applies to graze damage on partial hits too. Ignored in worlds without position and effect (mechanics.fitd.positionEffect)."
    ),
  autoTickClockIds: z
    .array(z.string())
    .optional()
    .describe(
      "Clock IDs to automatically tick on partial/failure outcomes. In worlds that turn clock auto-tick off (mechanics.fitd.clockAutoTick) they are not ticked; they come back as suggested_next.tick_clocks instead."
    ),
});

export type AttackInput = z.infer<typeof AttackInputSchema>;

/**
 * Mechanical detail block — the inner `result` of the envelope.
 */
export interface AttackResult {
  attacker: string;
  defender: string;
  weapon: string;
  hit: boolean;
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
  damage?: number;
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
  /** The defender's Wounds after the attack (worlds with Health and Wounds) */
  defenderWounds?: { current: number; max: number };
  /** Wounds this attack dealt, with their wound-table rolls */
  woundsTaken?: WoundTaken[];
  /** A death save is due for the defender */
  deathSaveRequired?: boolean;
  /** The world's death-save custom test (roll it with roll_custom_test) */
  deathSaveTestId?: string;
  /** The hit destroyed the defender's armor (worlds with damage.armorBreaks) */
  armorDestroyed?: boolean;
  /**
   * What the attack was measured against, where attacks are checks
   * (mechanics.combat.attack: "check"): the roll-under target, or the
   * difficulty in a roll-over world.
   */
  target?: number;
  /** How far the attack came in under (or over) its target. */
  margin?: number;
  /** The defender's own roll, in a world whose defense is opposed. */
  defense?: {
    ability: string;
    roll: { natural: number; total: number };
    target: number;
    margin: number;
    success: boolean;
  };
  /** Present only in worlds that frame rolls by position and effect */
  position?: Position;
  /** Effect level used for this attack (mechanical multiplier on damage); present only in worlds that frame rolls by position and effect */
  effectLevel?: EffectLevel;
}

/**
 * State changes the resolution caused — RNG always advances; clocks
 * may tick on partial/failure; HP delta tells consumers the actual
 * damage applied (graze or full).
 */
export interface AttackStateDelta {
  rng_advanced: true;
  hp_delta: number;
  defender_defeated: boolean;
  /** Stress the attacker gained from a failed attack check (penalty worlds) */
  stress_gained?: StressGain;
  /** Wounds the defender took (worlds with Health and Wounds) */
  wounds_gained?: number;
  /** A death save is due for the defender */
  death_save_required?: true;
  /** The hit destroyed the defender's armor */
  armor_destroyed?: true;
  clocks_ticked?: ClockTickResult[];
  /** Custom tests the attacker's critical failure set off, with what they did */
  triggered_tests?: TriggeredTest[];
}

/**
 * GM-facing follow-up suggestions — only populated on partial/failure.
 */
export interface AttackSuggestedNext {
  gm_moves?: GMMove[];
  consequence_guidance?: string;
  /**
   * Clock ids passed as autoTickClockIds that this world doesn't tick on a
   * roll (mechanics.fitd.clockAutoTick off): tick them with tick_clock if
   * the outcome should advance them.
   */
  tick_clocks?: string[];
}

/**
 * Structured envelope returned by attack. Headline fields
 * (`status`, `outcome`, `summary`) are sufficient for the agent to
 * narrate; deeper consumers read `result` / `state_delta` /
 * `suggested_next` when they need mechanical detail.
 */
export interface AttackEnvelope {
  status: "ok";
  outcome: OutcomeType;
  summary: string;
  result: AttackResult;
  state_delta: AttackStateDelta;
  suggested_next: AttackSuggestedNext;
}

/** @deprecated Use AttackEnvelope. Kept as alias to ease migration of any external readers. */
export type AttackOutput = AttackEnvelope;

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
 * One-line headline.
 *
 * Deliberately diegetic / outcome-tier driven — no damage number, raw
 * d20, or HP. The agent has the full mechanical block in `result`
 * (and `state_delta.hp_delta` / `defender_defeated` for combat
 * decisioning); pulling numbers into `summary` only trains the model
 * toward stat-blocky narration. Format examples:
 *   "Hero critically hit Goblin with Sword (target down)"
 *   "Hero hit Goblin with Sword"
 *   "Hero grazed Goblin with Sword"
 *   "Hero missed Goblin with Sword"
 *   "Hero critically missed Goblin with Sword"
 */
function buildSummary(
  attackerName: string,
  defenderName: string,
  weaponName: string,
  outcome: OutcomeType,
  defenderDefeated: boolean
): string {
  const verb =
    outcome === "critical_success"
      ? "critically hit"
      : outcome === "success"
        ? "hit"
        : outcome === "partial"
          ? "grazed"
          : outcome === "critical_failure"
            ? "critically missed"
            : "missed";
  const tag = defenderDefeated ? " (target down)" : "";
  return `${attackerName} ${verb} ${defenderName} with ${weaponName}${tag}`;
}

/**
 * Zero every armor value combat can read (an explicit `armor` number, the
 * equipment's `armorValue`, or the "+N" in the armor name), and mark worn
 * armor as destroyed so the sheet says so.
 */
function breakArmor(defender: Character | Enemy): void {
  // Armor the character wears is marked broken rather than zeroed, so it
  // keeps its identity and can be repaired or replaced (#824). The legacy
  // fields are still zeroed for a character without itemized armor.
  const inventory = "inventory" in defender ? defender.inventory : undefined;
  const worn = equippedArmorValue(inventory);
  if (worn !== undefined) {
    for (const item of getEquippedItems(inventory!)) {
      if (item.type === "armor") (item as { broken?: boolean }).broken = true;
    }
    return;
  }

  const equipment = "equipment" in defender ? defender.equipment : undefined;
  if (typeof defender.armor === "number") {
    defender.armor = 0;
  }
  if (equipment && (equipment.armorValue !== undefined || typeof defender.armor !== "number")) {
    equipment.armorValue = 0;
  }
  if (equipment?.armor && !equipment.armor.endsWith("(destroyed)")) {
    equipment.armor = `${equipment.armor} (destroyed)`;
  }
}

/**
 * Attack tool definition
 */

export const attackTool = defineSharedTool({
  name: "attack",
  description:
    "Perform an attack against a target. Supports advantage/disadvantage and damage type for resistance/vulnerability. Returns an envelope with `outcome` (five-tier) and a one-line `summary` as the headline; mechanical detail is in `result`, follow-up moves in `suggested_next`.",
  inputSchema: AttackInputSchema,
  emits: [EventTypes.DAMAGE_DEALT, EventTypes.CHARACTER_UPDATED, EventTypes.CUSTOM_TEST_RESOLVED],

  // Gate: composed — combat-runner skill prerequisite first, then the
  // mechanical invariants (active combat + both combatants in turn
  // order). Order matters: the skill body documents the
  // start_combat → roll_initiative → attack sequence and position/
  // effect calibration, so the model gets that context BEFORE being
  // told about the situational rule. cc-2.18 pattern: make skill
  // loading load-bearing; let the existing situational gate enforce
  // game-mechanic invariants.
  gate: async (input, ctx) => {
    const skillCheck = requireSkill("combat-runner")(input, ctx);
    if (!skillCheck.allow) return skillCheck;

    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      return { allow: false, reason: `Session not found: ${input.sessionId}.` };
    }
    if (!session.combat || !session.combat.active) {
      return {
        allow: false,
        reason:
          "No active combat. Call `start_combat` with the participating combatants first, then attack.",
      };
    }
    const inTurnOrder = new Set(session.combat.turnOrder);
    if (!inTurnOrder.has(input.attackerId)) {
      return {
        allow: false,
        reason: `Attacker "${input.attackerId}" is not in the active combat's turn order.`,
      };
    }
    if (!inTurnOrder.has(input.defenderId)) {
      return {
        allow: false,
        reason: `Defender "${input.defenderId}" is not in the active combat's turn order.`,
      };
    }
    return { allow: true };
  },

  handler: async (input, ctx): Promise<AttackEnvelope> => {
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

    // Resolve rules early — used both for weapon parsing (so worlds can
    // override the equipment-parser keyword sets) and for resolveAttack.
    const rules = (await ctx.getRules(session)) as RulesContext;
    const parseOpts = getWeaponParseOptions(rules);

    // Get weapon
    const weapons = "attacks" in attacker ? attacker.attacks : [];
    const weaponFromEquipment =
      "equipment" in attacker ? parseWeapons(attacker.equipment.weapons, parseOpts) : [];

    // Weapons equipped through the inventory tools count too (#812)
    const inventory = "inventory" in attacker ? attacker.inventory : undefined;
    const weaponFromInventory: Weapon[] =
      inventory?.mode === "itemized"
        ? getEquippedItems(inventory).flatMap((item) => {
            if (item.type !== "weapon") return [];
            // The parser picks the ability the world gives a melee or ranged
            // weapon. It only sees a placeholder: an item's name is not a
            // weapon string, and "Dagger (silver)" would be read as a name
            // plus a property list.
            const [parsed] = parseWeapons(
              [item.range === "ranged" ? "weapon (ranged)" : "weapon"],
              parseOpts
            );
            return [
              { ...parsed, name: item.name, damage: item.damage, damageType: item.damageType },
            ];
          })
        : [];

    const allWeapons = [...weapons, ...weaponFromEquipment, ...weaponFromInventory];
    const weapon = allWeapons[input.weaponIndex];

    if (!weapon) {
      if (allWeapons.length === 0) {
        throw new Error(
          `${attacker.name} has no weapons. Pass weapons at character creation, ` +
            `or equip one with the inventory tools if available (upgrade_inventory, then add_item and equip_item); ` +
            `otherwise resolve the blow with roll_test and damage_character.`
        );
      }
      const available = allWeapons.map((w, i) => `[${i}] ${w.name}`).join(", ");
      throw new Error(
        `No weapon at index ${input.weaponIndex} for ${attacker.name}. Available: ${available}.`
      );
    }

    const rng = createRNG(session.rng);
    const damageType = input.damageType ?? weaponDamageType(weapon, rules);
    const result = resolveAttack({
      attacker,
      defender,
      weapon,
      rng,
      advantageSources: input.advantageSources,
      disadvantageSources: input.disadvantageSources,
      damageType: damageType ?? "physical",
      rules,
      position: input.position,
      effectLevel: input.effectLevel,
    });

    // Apply damage based on outcome. `appliedDamage` is what the
    // defender actually lost — the rolled `result.damage` clamped at
    // the defender's current HP. This is the load-bearing value for
    // both DAMAGE_DEALT events and the envelope's state_delta:
    // consumers expect "how much HP did the defender lose" (and would
    // over-deduct when overkill happens if we leaked the rolled damage
    // through). The rolled value still lives on `result.damage` /
    // `result.grazeDamage` for narration if anyone wants it.
    // The world's health model decides what it does: plain HP, or Health
    // and Wounds with wound-table rolls on this attack's RNG.
    const rolled =
      result.hit && result.damage !== undefined
        ? result.damage
        : result.outcome === "partial"
          ? (result.grazeDamage ?? 0)
          : 0;
    const harm =
      rolled > 0 ? sufferDamage(defender, rolled, rules, rng, { damageType }) : undefined;
    const appliedDamage = harm?.damageTaken ?? 0;

    // A hit that broke the defender's armor leaves them without it
    // (worlds with damage.armorBreaks)
    if (result.armorDestroyed) {
      breakArmor(defender);
    }

    // Where the attack is a check, it is a check in every way a penalty
    // world cares about: a failed one adds stress exactly as roll_test's
    // does (#784), and it is saved with the RNG in the same write.
    const attackingCharacter = session.characters?.[input.attackerId];
    const stressConfig = rules.rules.mechanics.stressConfig;
    const attackFailed = result.outcome === "failure" || result.outcome === "critical_failure";
    const stressGained =
      rules.rules.mechanics.combat.attack === "check" &&
      attackingCharacter &&
      stressConfig.model === "penalty" &&
      attackFailed &&
      stressConfig.gainOnFailure > 0
        ? gainStress(
            attackingCharacter,
            stressConfig.gainOnFailure,
            rules,
            weapon.ability ?? rules.rules.mechanics.equipmentParsing.defaultMeleeAbility
          )
        : undefined;

    // A character's critical failure sets off the world's critical_failure
    // custom tests for them (a panic check, say), on the same RNG
    const triggeredTests =
      result.outcome === "critical_failure" && attackingCharacter
        ? fireTriggeredTests("critical_failure", attackingCharacter, rules, rng, session.gameTime)
        : [];

    // Update RNG state
    session.rng = rng.getState();
    await ctx.sessions.save(session);

    if (attackingCharacter) {
      emitTriggeredTests(
        ctx.eventBus,
        input.sessionId,
        attackingCharacter,
        session,
        triggeredTests,
        "attack",
        ctx.currentTurnId
      );
    }

    // Emit damage event if damage was applied (full hit or graze)
    const damageDealt = appliedDamage > 0 ? appliedDamage : 0;
    if (damageDealt > 0) {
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
          defeated: harm?.defeated ?? defender.hp.current <= 0,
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
          {
            hpDelta: -damageDealt,
            ...(harm?.woundsTaken?.length ? { woundsGained: harm.woundsTaken.length } : {}),
            ...(result.armorDestroyed ? { armorDestroyed: true } : {}),
          },
          "attack"
        );
      }
    } else if (result.armorDestroyed && isPlayerCharacter(session, input.defenderId)) {
      // A hit that only broke the armor still changes the sheet
      emitCharacterUpdatedFor(
        ctx.eventBus,
        input.sessionId,
        defender as Character,
        session,
        { armorDestroyed: true },
        "attack"
      );
    }

    // Build roll info with advantage details
    const rollInfo: AttackResult["roll"] = {
      natural: result.roll.natural,
      total: result.roll.total,
    };
    if (result.roll.advantage) {
      rollInfo.advantage = {
        bothRolls: result.roll.advantage.bothRolls,
        selected: result.roll.advantage.selected,
      };
    }

    // The world decides which parts of the FitD layer apply (mechanics.fitd).
    const fitd = getFitd(rules);

    // GM moves + consequence-guidance composition lives in @mythxengine/types
    // (single source of truth — the gate is inside getGMMoves itself).
    // Position and effect come back only in worlds that frame rolls by them.
    const position = result.position;
    const suggestedMoves = fitd.gmMoves
      ? getGMMoves(result.outcome, position ?? "risky")
      : undefined;
    const outcomeLabel =
      result.outcome === "partial"
        ? "Partial hit (graze)"
        : result.outcome === "critical_failure"
          ? "Critical miss"
          : "Miss";
    const consequenceGuidance = fitd.gmMoves
      ? buildConsequenceGuidance(result.outcome, position, outcomeLabel)
      : undefined;

    // Auto-tick clocks on partial/failure if specified, in worlds that auto-tick
    const clocksTicked = fitd.clockAutoTick
      ? autoTickClocks(
          session,
          result.outcome,
          input.autoTickClockIds,
          ctx.eventBus,
          input.sessionId,
          "attack",
          ctx.currentTurnId
        )
      : undefined;

    if (clocksTicked) {
      await ctx.sessions.save(session);
    }

    const defeated = harm ? harm.defeated : defender.hp.current <= 0;

    const innerResult: AttackResult = {
      attacker: attacker.name,
      defender: defender.name,
      weapon: weapon.name,
      hit: result.hit,
      advantageState: result.advantageState,
      roll: rollInfo,
      critical: result.critical,
      damage: result.damage,
      grazeDamage: result.grazeDamage,
      defenderHp: {
        current: defender.hp.current,
        max: defender.hp.max,
      },
      defeated,
      ...(defender.wounds
        ? { defenderWounds: { current: defender.wounds.current, max: defender.wounds.max } }
        : {}),
      ...(harm?.woundsTaken?.length ? { woundsTaken: harm.woundsTaken } : {}),
      ...(harm?.deathSaveRequired ? { deathSaveRequired: true } : {}),
      ...(harm?.deathSaveTestId ? { deathSaveTestId: harm.deathSaveTestId } : {}),
      ...(result.armorDestroyed ? { armorDestroyed: true } : {}),
      ...(result.target !== undefined ? { target: result.target } : {}),
      ...(result.margin !== undefined ? { margin: result.margin } : {}),
      ...(result.defense
        ? {
            defense: {
              ability: result.defense.ability,
              roll: {
                natural: result.defense.roll.natural,
                total: result.defense.roll.total,
              },
              target: result.defense.target,
              margin: result.defense.margin,
              success: result.defense.success,
            },
          }
        : {}),
      ...(position ? { position, effectLevel: result.effectLevel ?? "standard" } : {}),
    };

    if (result.damageModification) {
      innerResult.damageModification = result.damageModification;
    }

    const stateDelta: AttackStateDelta = {
      rng_advanced: true,
      hp_delta: damageDealt > 0 ? -damageDealt : 0,
      defender_defeated: defeated,
      ...(harm?.woundsTaken?.length ? { wounds_gained: harm.woundsTaken.length } : {}),
      ...(harm?.deathSaveRequired ? { death_save_required: true as const } : {}),
      ...(result.armorDestroyed ? { armor_destroyed: true as const } : {}),
    };
    if (clocksTicked) {
      stateDelta.clocks_ticked = clocksTicked;
    }
    if (stressGained) {
      stateDelta.stress_gained = stressGained;
    }

    if (triggeredTests.length > 0) {
      stateDelta.triggered_tests = triggeredTests;
    }

    const suggestedNext: AttackSuggestedNext = {};
    if (suggestedMoves) {
      suggestedNext.gm_moves = suggestedMoves;
    }
    if (consequenceGuidance) {
      suggestedNext.consequence_guidance = consequenceGuidance;
    }
    const tickByHand = fitd.clockAutoTick
      ? undefined
      : clocksToTickByHand(result.outcome, input.autoTickClockIds);
    if (tickByHand) {
      suggestedNext.tick_clocks = tickByHand;
    }

    return {
      status: "ok",
      outcome: result.outcome,
      summary:
        buildSummary(attacker.name, defender.name, weapon.name, result.outcome, defeated) +
        (result.armorDestroyed ? " (armor destroyed)" : "") +
        (harm && describeDamage(harm) ? ` (${describeDamage(harm)})` : "") +
        (stressGained ? ` (${describeStressGain(stressGained)})` : "") +
        (triggeredTests.length > 0 ? ` (${describeTriggeredTests(triggeredTests)})` : ""),
      result: innerResult,
      state_delta: stateDelta,
      suggested_next: suggestedNext,
    };
  },
});

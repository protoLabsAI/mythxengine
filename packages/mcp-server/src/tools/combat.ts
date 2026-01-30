/**
 * Combat tools - combat tracker and resolution
 */

import { z } from "zod";
import type { MCPToolEntry, Character, Enemy, Condition } from "@rpg-mcp/types";
import { createRNG, rollInitiativeDetailed, resolveAttack } from "@rpg-mcp/engine";
import { advanceGameTime, createInitialGameTime } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";
import { getRulesForSession } from "../state/rules.js";

// Input schemas
const StartCombatInput = z.object({
  sessionId: z.string(),
  characterIds: z.array(z.string()),
  enemyIds: z.array(z.string()),
});

const RollInitiativeInput = z.object({
  sessionId: z.string(),
});

const AttackInput = z.object({
  sessionId: z.string(),
  attackerId: z.string(),
  defenderId: z.string(),
  weaponIndex: z.number().optional().default(0),
  advantageSources: z.array(z.string()).optional().describe("Sources granting advantage (e.g., 'flanking', 'high ground')"),
  disadvantageSources: z.array(z.string()).optional().describe("Sources granting disadvantage (e.g., 'darkness', 'cover')"),
  damageType: z.string().optional().default("physical").describe("Damage type for resistance/vulnerability calculation"),
});

const ApplyDamageInput = z.object({
  sessionId: z.string(),
  targetId: z.string(),
  amount: z.number(),
});

// Effect schema for conditions
const EffectSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("MODIFY_ABILITY"), ability: z.enum(["STR", "AGI", "WIT", "CON"]), amount: z.number() }),
  z.object({ type: z.literal("MODIFY_SKILL"), skillId: z.string(), amount: z.number() }),
  z.object({ type: z.literal("MODIFY_HP"), amount: z.number() }),
  z.object({ type: z.literal("MODIFY_DEFENSE"), amount: z.number() }),
  z.object({ type: z.literal("GRANT_ADVANTAGE"), scope: z.enum(["attacks", "defense", "skill_tests", "all"]), skills: z.array(z.string()).optional() }),
  z.object({ type: z.literal("GRANT_DISADVANTAGE"), scope: z.enum(["attacks", "defense", "skill_tests", "all"]), skills: z.array(z.string()).optional() }),
  z.object({ type: z.literal("RESISTANCE"), damageType: z.string(), multiplier: z.number().optional() }),
  z.object({ type: z.literal("VULNERABILITY"), damageType: z.string(), multiplier: z.number().optional() }),
]);

const AddConditionInput = z.object({
  sessionId: z.string(),
  targetId: z.string(),
  condition: z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    duration: z.union([z.number(), z.literal("permanent"), z.literal("until_rest")]),
    /** Optional: duration in game minutes (will set expiresAtGameTime) */
    durationMinutes: z.number().min(1).optional(),
    /** Optional: effects for the condition */
    effects: z.array(EffectSchema).optional(),
  }),
});

const NextTurnInput = z.object({
  sessionId: z.string(),
});

const EndCombatInput = z.object({
  sessionId: z.string(),
  outcome: z.enum(["victory", "defeat", "fled"]),
});

const GetCombatStateInput = z.object({
  sessionId: z.string(),
});

/**
 * Helper to get a combatant by ID
 */
function getCombatant(
  session: { characters: Record<string, Character>; enemies: Record<string, Enemy> },
  id: string
): Character | Enemy | null {
  return session.characters[id] || session.enemies[id] || null;
}

/**
 * start_combat tool
 */
export const startCombatTool: MCPToolEntry = {
  name: "start_combat",
  description: "Initialize combat with characters and enemies",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      characterIds: { type: "array", items: { type: "string" }, description: "Character IDs in combat" },
      enemyIds: { type: "array", items: { type: "string" }, description: "Enemy IDs in combat" },
    },
    required: ["sessionId", "characterIds", "enemyIds"],
  },
  handler: async (args: unknown) => {
    const input = StartCombatInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (session.combat?.active) {
      throw new Error("Combat is already active. End current combat first.");
    }

    // Validate all combatants exist
    const allIds = [...input.characterIds, ...input.enemyIds];
    for (const id of allIds) {
      if (!getCombatant(session, id)) {
        throw new Error(`Combatant not found: ${id}`);
      }
    }

    // Initialize combat state
    session.combat = {
      active: true,
      round: 0,
      turnOrder: allIds, // Will be set properly when initiative is rolled
      currentTurnId: "",
      turnIndex: -1,
    };

    await sessionManager.save(session);

    return {
      message: "Combat started",
      combatants: {
        characters: input.characterIds,
        enemies: input.enemyIds,
      },
      hint: "Use roll_initiative to determine turn order",
    };
  },
};

/**
 * roll_initiative tool
 */
export const rollInitiativeTool: MCPToolEntry = {
  name: "roll_initiative",
  description: "Roll initiative for all combatants and set turn order",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = RollInitiativeInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.combat?.active) {
      throw new Error("No active combat. Use start_combat first.");
    }

    // Get all combatants
    const combatants = session.combat.turnOrder
      .map((id) => getCombatant(session, id))
      .filter((c): c is Character | Enemy => c !== null);

    const rng = createRNG(session.rng);
    const results = rollInitiativeDetailed(combatants, rng);

    // Update turn order
    session.combat.turnOrder = results.map((r) => r.characterId);
    session.combat.round = 1;
    session.combat.turnIndex = 0;
    session.combat.currentTurnId = session.combat.turnOrder[0];

    // Update RNG state
    session.rng = rng.getState();
    await sessionManager.save(session);

    return {
      message: "Initiative rolled",
      round: 1,
      turnOrder: results.map((r) => {
        const combatant = getCombatant(session, r.characterId);
        return {
          id: r.characterId,
          name: combatant?.name ?? r.characterId,
          roll: r.roll.natural,
          modifier: combatant?.abilities.AGI ?? 0,
          total: r.total,
        };
      }),
      currentTurn: session.combat.currentTurnId,
    };
  },
};

/**
 * attack tool
 */
export const attackTool: MCPToolEntry = {
  name: "attack",
  description: "Perform an attack against a target. Supports advantage/disadvantage and damage type for resistance/vulnerability.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      attackerId: { type: "string", description: "Attacking combatant ID" },
      defenderId: { type: "string", description: "Defending combatant ID" },
      weaponIndex: { type: "number", description: "Index of weapon to use (default 0)" },
      advantageSources: {
        type: "array",
        items: { type: "string" },
        description: "Sources granting advantage (e.g., 'flanking', 'high ground')",
      },
      disadvantageSources: {
        type: "array",
        items: { type: "string" },
        description: "Sources granting disadvantage (e.g., 'darkness', 'cover')",
      },
      damageType: {
        type: "string",
        description: "Damage type for resistance/vulnerability calculation (default: 'physical')",
      },
    },
    required: ["sessionId", "attackerId", "defenderId"],
  },
  handler: async (args: unknown) => {
    const input = AttackInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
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
      "equipment" in attacker
        ? attacker.equipment.weapons.map((w) => {
            // Parse weapon string like "Sword (d8)"
            const match = w.match(/(.+?)\s*\(([^)]+)\)/);
            return {
              name: match ? match[1].trim() : w,
              damage: match ? match[2] : "d4",
              ability: "STR" as const,
            };
          })
        : [];

    const allWeapons = [...weapons, ...weaponFromEquipment];
    const weapon = allWeapons[input.weaponIndex];

    if (!weapon) {
      throw new Error(`No weapon at index ${input.weaponIndex}`);
    }

    // Load rules context for the session (from world pack if set)
    const rules = await getRulesForSession(session);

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
    });

    // Apply damage if hit
    if (result.hit && result.damage !== undefined) {
      defender.hp.current = Math.max(0, defender.hp.current - result.damage);
    }

    // Update RNG state
    session.rng = rng.getState();
    await sessionManager.save(session);

    // Build roll info with advantage details
    const rollInfo: Record<string, unknown> = {
      natural: result.roll.natural,
      total: result.roll.total,
    };
    if (result.roll.advantage) {
      rollInfo.advantage = {
        bothRolls: result.roll.advantage.bothRolls,
        selected: result.roll.advantage.selected,
      };
    }

    // Build response
    const response: Record<string, unknown> = {
      attacker: attacker.name,
      defender: defender.name,
      weapon: weapon.name,
      hit: result.hit,
      advantageState: result.advantageState,
      roll: rollInfo,
      critical: result.critical,
      damage: result.damage,
      defenderHp: {
        current: defender.hp.current,
        max: defender.hp.max,
      },
      defeated: defender.hp.current <= 0,
    };

    // Include damage modification info if resistance/vulnerability applied
    if (result.damageModification) {
      response.damageModification = result.damageModification;
    }

    return response;
  },
};

/**
 * apply_damage tool
 */
export const applyDamageTool: MCPToolEntry = {
  name: "apply_damage",
  description: "Apply damage directly to a combatant (bypassing attack roll)",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      targetId: { type: "string", description: "Target combatant ID" },
      amount: { type: "number", description: "Damage amount" },
    },
    required: ["sessionId", "targetId", "amount"],
  },
  handler: async (args: unknown) => {
    const input = ApplyDamageInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const target = getCombatant(session, input.targetId);
    if (!target) {
      throw new Error(`Target not found: ${input.targetId}`);
    }

    const previousHp = target.hp.current;
    target.hp.current = Math.max(0, target.hp.current - input.amount);
    await sessionManager.save(session);

    return {
      target: target.name,
      damage: input.amount,
      hp: {
        previous: previousHp,
        current: target.hp.current,
        max: target.hp.max,
      },
      defeated: target.hp.current <= 0,
    };
  },
};

/**
 * add_combat_condition tool
 */
export const addCombatConditionTool: MCPToolEntry = {
  name: "add_combat_condition",
  description: "Add a condition to a combatant. Supports advantage/disadvantage and resistance/vulnerability effects.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      targetId: { type: "string", description: "Target combatant ID" },
      condition: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          description: { type: "string" },
          duration: { oneOf: [{ type: "number" }, { type: "string", enum: ["permanent", "until_rest"] }] },
          durationMinutes: { type: "number", minimum: 1, description: "Duration in game minutes (sets time-based expiration)" },
          effects: {
            type: "array",
            description: "Effects of the condition",
            items: {
              type: "object",
              properties: {
                type: {
                  type: "string",
                  enum: ["MODIFY_ABILITY", "MODIFY_SKILL", "MODIFY_HP", "MODIFY_DEFENSE", "GRANT_ADVANTAGE", "GRANT_DISADVANTAGE", "RESISTANCE", "VULNERABILITY"],
                },
                ability: { type: "string", enum: ["STR", "AGI", "WIT", "CON"] },
                skillId: { type: "string" },
                amount: { type: "number" },
                scope: { type: "string", enum: ["attacks", "defense", "skill_tests", "all"] },
                skills: { type: "array", items: { type: "string" } },
                damageType: { type: "string" },
                multiplier: { type: "number" },
              },
              required: ["type"],
            },
          },
        },
        required: ["id", "name", "description", "duration"],
      },
    },
    required: ["sessionId", "targetId", "condition"],
  },
  handler: async (args: unknown) => {
    const input = AddConditionInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const target = getCombatant(session, input.targetId);
    if (!target) {
      throw new Error(`Target not found: ${input.targetId}`);
    }

    // Handle sessions created before gameTime was added
    if (!session.gameTime) {
      session.gameTime = createInitialGameTime();
    }

    const condition: Condition = {
      id: input.condition.id,
      name: input.condition.name,
      description: input.condition.description,
      duration: input.condition.duration,
      effects: input.condition.effects ?? [],
      stackable: false,
    };

    // If durationMinutes specified, calculate expiration time
    if (input.condition.durationMinutes) {
      condition.expiresAtGameTime = advanceGameTime(
        session.gameTime,
        input.condition.durationMinutes
      );
    }

    target.conditions.push(condition);
    await sessionManager.save(session);

    const result: Record<string, unknown> = {
      target: target.name,
      condition: condition.name,
      message: `${condition.name} applied to ${target.name}`,
    };

    if (condition.expiresAtGameTime) {
      const hour12 = condition.expiresAtGameTime.hour % 12 || 12;
      const ampm = condition.expiresAtGameTime.hour < 12 ? "AM" : "PM";
      const min = condition.expiresAtGameTime.minute.toString().padStart(2, "0");
      result.expiresAt = `Day ${condition.expiresAtGameTime.day}, ${hour12}:${min} ${ampm}`;
      result.durationMinutes = input.condition.durationMinutes;
    }

    return result;
  },
};

/**
 * next_turn tool
 */
export const nextTurnTool: MCPToolEntry = {
  name: "next_turn",
  description: "Advance to the next turn in combat",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = NextTurnInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.combat?.active) {
      throw new Error("No active combat");
    }

    // Advance turn
    session.combat.turnIndex++;

    // Check for new round
    if (session.combat.turnIndex >= session.combat.turnOrder.length) {
      session.combat.turnIndex = 0;
      session.combat.round++;

      // Decrement condition durations
      for (const id of session.combat.turnOrder) {
        const combatant = getCombatant(session, id);
        if (combatant) {
          combatant.conditions = combatant.conditions.filter((c) => {
            if (typeof c.duration === "number") {
              c.duration--;
              return c.duration > 0;
            }
            return true;
          });
        }
      }
    }

    session.combat.currentTurnId = session.combat.turnOrder[session.combat.turnIndex];
    await sessionManager.save(session);

    const currentCombatant = getCombatant(session, session.combat.currentTurnId);

    return {
      round: session.combat.round,
      turnIndex: session.combat.turnIndex,
      currentTurn: {
        id: session.combat.currentTurnId,
        name: currentCombatant?.name ?? session.combat.currentTurnId,
      },
      turnOrder: session.combat.turnOrder.map((id, idx) => {
        const c = getCombatant(session, id);
        return {
          id,
          name: c?.name ?? id,
          current: idx === session.combat!.turnIndex,
          hp: c?.hp,
        };
      }),
    };
  },
};

/**
 * end_combat tool
 */
export const endCombatTool: MCPToolEntry = {
  name: "end_combat",
  description: "End the current combat",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      outcome: { type: "string", enum: ["victory", "defeat", "fled"], description: "Combat outcome" },
    },
    required: ["sessionId", "outcome"],
  },
  handler: async (args: unknown) => {
    const input = EndCombatInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.combat?.active) {
      throw new Error("No active combat to end");
    }

    const summary = {
      rounds: session.combat.round,
      outcome: input.outcome,
      survivors: session.combat.turnOrder
        .map((id) => getCombatant(session, id))
        .filter((c): c is Character | Enemy => c !== null && c.hp.current > 0)
        .map((c) => ({ id: c.id, name: c.name, hp: c.hp })),
    };

    session.combat = null;
    await sessionManager.save(session);

    return {
      message: `Combat ended: ${input.outcome}`,
      ...summary,
    };
  },
};

/**
 * get_combat_state tool
 */
export const getCombatStateTool: MCPToolEntry = {
  name: "get_combat_state",
  description: "Get the current combat state",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetCombatStateInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.combat) {
      return { active: false, message: "No combat in progress" };
    }

    return {
      active: session.combat.active,
      round: session.combat.round,
      turnIndex: session.combat.turnIndex,
      currentTurn: session.combat.currentTurnId,
      combatants: session.combat.turnOrder.map((id, idx) => {
        const c = getCombatant(session, id);
        return {
          id,
          name: c?.name ?? id,
          hp: c?.hp,
          conditions: c?.conditions.map((cond) => cond.name) ?? [],
          current: idx === session.combat!.turnIndex,
        };
      }),
    };
  },
};

export const combatTools = [
  startCombatTool,
  rollInitiativeTool,
  attackTool,
  applyDamageTool,
  addCombatConditionTool,
  nextTurnTool,
  endCombatTool,
  getCombatStateTool,
];

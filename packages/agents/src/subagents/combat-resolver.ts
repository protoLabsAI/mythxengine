/**
 * Combat Resolver CompiledSubAgent
 *
 * Deterministic StateGraph for resolving combat actions.
 * Uses the pure engine functions for game mechanics and
 * interrupt() for human-in-the-loop death choices.
 *
 * Flow:
 * 1. Validate combatants exist
 * 2. Roll attack (with advantage/disadvantage)
 * 3. If hit, roll and apply damage
 * 4. If target HP <= 0, interrupt for death choice
 * 5. Return structured result
 */

import { Annotation, StateGraph, END, interrupt } from "@langchain/langgraph";
import { z } from "zod";
import { createRNG, resolveAttack } from "@rpg-mcp/engine";
import type { RNG } from "@rpg-mcp/engine";
import type {
  SessionState,
  Character,
  AttackResult,
  Weapon,
} from "@rpg-mcp/types";

// ============================================================================
// Input/Output Schemas
// ============================================================================

export const CombatResolverInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  attackerId: z.string().describe("Attacking combatant ID"),
  defenderId: z.string().describe("Defending combatant ID"),
  weaponIndex: z.number().default(0).describe("Index of weapon to use"),
  advantageSources: z.array(z.string()).optional().describe("Advantage sources"),
  disadvantageSources: z.array(z.string()).optional().describe("Disadvantage sources"),
  damageType: z.string().default("physical").describe("Damage type"),
});

export type CombatResolverInput = z.infer<typeof CombatResolverInputSchema>;

export interface CombatResolverOutput {
  success: boolean;
  hit: boolean;
  attackRoll: {
    natural: number;
    total: number;
    critical?: "hit" | "miss";
  };
  damage?: number;
  defenderHpBefore: number;
  defenderHpAfter: number;
  isDead: boolean;
  deathChoice?: "STABILIZE" | "DIE" | "SPEND_OMEN";
  error?: string;
}

// ============================================================================
// State Annotation
// ============================================================================

interface CombatStateFields {
  // Input
  sessionId: string;
  attackerId: string;
  defenderId: string;
  weaponIndex: number;
  advantageSources: string[];
  disadvantageSources: string[];
  damageType: string;

  // Session data (loaded)
  session: SessionState | null;
  attacker: Character | null;
  defender: Character | null;
  weapon: Weapon | null;
  rng: RNG | null;

  // Combat resolution
  attackResult: AttackResult | null;
  defenderHpBefore: number;
  defenderHpAfter: number;
  isDead: boolean;
  deathChoice: "STABILIZE" | "DIE" | "SPEND_OMEN" | null;

  // Output
  error: string | null;
}

const CombatState = Annotation.Root({
  sessionId: Annotation<string>,
  attackerId: Annotation<string>,
  defenderId: Annotation<string>,
  weaponIndex: Annotation<number>,
  advantageSources: Annotation<string[]>,
  disadvantageSources: Annotation<string[]>,
  damageType: Annotation<string>,
  session: Annotation<SessionState | null>,
  attacker: Annotation<Character | null>,
  defender: Annotation<Character | null>,
  weapon: Annotation<Weapon | null>,
  rng: Annotation<RNG | null>,
  attackResult: Annotation<AttackResult | null>,
  defenderHpBefore: Annotation<number>,
  defenderHpAfter: Annotation<number>,
  isDead: Annotation<boolean>,
  deathChoice: Annotation<"STABILIZE" | "DIE" | "SPEND_OMEN" | null>,
  error: Annotation<string | null>,
});

type CombatStateType = typeof CombatState.State;

// ============================================================================
// Node Functions
// ============================================================================

/**
 * Load session and combatant data
 */
async function loadCombatantsNode(
  state: CombatStateType,
  config: { configurable?: { sessionLoader?: (id: string) => Promise<SessionState | null> } }
): Promise<Partial<CombatStateType>> {
  const sessionLoader = config.configurable?.sessionLoader;
  if (!sessionLoader) {
    return { error: "No session loader configured" };
  }

  const session = await sessionLoader(state.sessionId);
  if (!session) {
    return { error: `Session not found: ${state.sessionId}` };
  }

  // Find attacker in characters record
  const attacker = session.characters[state.attackerId] ?? null;
  if (!attacker) {
    return { error: `Attacker not found: ${state.attackerId}` };
  }

  // Find defender in characters record
  const defender = session.characters[state.defenderId] ?? null;
  if (!defender) {
    return { error: `Defender not found: ${state.defenderId}` };
  }

  // Get weapon from attacker's equipment
  const weapons = attacker.equipment?.weapons ?? [];
  const weaponStr = weapons[state.weaponIndex];
  if (!weaponStr) {
    return {
      error: `Weapon at index ${state.weaponIndex} not found for attacker`,
    };
  }

  // Parse weapon string to Weapon object
  // Format expected: "Sword (d8)" or "Longbow (d8, ranged)"
  const weaponMatch = weaponStr.match(/^(.+?)\s*\(([^)]+)\)/);
  const weapon: Weapon = weaponMatch
    ? {
        name: weaponMatch[1].trim(),
        damage: weaponMatch[2].split(",")[0].trim(),
        ability: "STR",
      }
    : {
        name: weaponStr,
        damage: "d6",
        ability: "STR",
      };

  // Create RNG from session state
  const rng = createRNG(session.rng);

  return {
    session,
    attacker,
    defender,
    weapon,
    rng,
    defenderHpBefore: defender.hp.current,
    error: null,
  };
}

/**
 * Resolve the attack roll and damage
 */
async function resolveAttackNode(
  state: CombatStateType
): Promise<Partial<CombatStateType>> {
  if (state.error || !state.attacker || !state.defender || !state.weapon || !state.rng) {
    return {};
  }

  const attackResult = resolveAttack({
    attacker: state.attacker,
    defender: state.defender,
    weapon: state.weapon,
    rng: state.rng,
    advantageSources: state.advantageSources,
    disadvantageSources: state.disadvantageSources,
    damageType: state.damageType,
  });

  return { attackResult };
}

/**
 * Apply damage to defender
 */
async function applyDamageNode(
  state: CombatStateType
): Promise<Partial<CombatStateType>> {
  if (state.error || !state.attackResult || !state.defender) {
    return {};
  }

  if (!state.attackResult.hit) {
    return {
      defenderHpAfter: state.defenderHpBefore,
      isDead: false,
    };
  }

  const damage = state.attackResult.damage ?? 0;
  const newHp = Math.max(0, state.defender.hp.current - damage);
  const isDead = newHp <= 0;

  return {
    defenderHpAfter: newHp,
    isDead,
  };
}

/**
 * Handle death choice via interrupt
 */
async function deathChoiceNode(
  state: CombatStateType
): Promise<Partial<CombatStateType>> {
  if (state.error || !state.isDead) {
    return {};
  }

  // Human-in-the-loop: player chooses their fate
  // Note: interrupt() returns the value passed when resuming
  const choice = interrupt({
    action: "DEATH_CHOICE",
    defenderId: state.defenderId,
    defenderName: state.defender?.name ?? state.defenderId,
    damage: state.attackResult?.damage ?? 0,
    options: ["STABILIZE", "DIE", "SPEND_OMEN"],
    message: `${state.defender?.name ?? "Character"} has fallen! Choose their fate.`,
  });

  return { deathChoice: choice as "STABILIZE" | "DIE" | "SPEND_OMEN" };
}

/**
 * Finalize state updates and prepare output
 *
 * IMPORTANT: This node returns immutable state updates.
 * Never mutate state directly - always return partial updates.
 */
async function finalizeNode(
  state: CombatStateType,
  config: { configurable?: { sessionSaver?: (session: SessionState) => Promise<void> } }
): Promise<Partial<CombatStateType>> {
  if (state.error || !state.session || !state.rng) {
    return {};
  }

  // Build updated characters map (immutable)
  const updatedCharacters = { ...state.session.characters };
  if (state.defender && state.attackResult?.hit) {
    const defenderChar = state.session.characters[state.defenderId];
    if (defenderChar) {
      // Create new character object with updated HP (immutable)
      updatedCharacters[state.defenderId] = {
        ...defenderChar,
        hp: {
          ...defenderChar.hp,
          current: state.defenderHpAfter,
        },
      };
    }
  }

  // Create updated session (immutable)
  const updatedSession: SessionState = {
    ...state.session,
    rng: state.rng.getState(),
    characters: updatedCharacters,
  };

  // Save session if saver provided
  const sessionSaver = config.configurable?.sessionSaver;
  if (sessionSaver) {
    await sessionSaver(updatedSession);
  }

  // Return immutable state update
  return { session: updatedSession };
}

// ============================================================================
// Conditional Routing
// ============================================================================

function routeAfterLoad(state: CombatStateType): string {
  if (state.error) return "end";
  return "resolve_attack";
}

function routeAfterDamage(state: CombatStateType): string {
  if (state.error) return "end";
  if (state.isDead) return "death_choice";
  return "finalize";
}

// ============================================================================
// Graph Definition
// ============================================================================

const combatGraph = new StateGraph(CombatState)
  .addNode("load_combatants", loadCombatantsNode)
  .addNode("resolve_attack", resolveAttackNode)
  .addNode("apply_damage", applyDamageNode)
  .addNode("death_choice", deathChoiceNode)
  .addNode("finalize", finalizeNode)

  .addEdge("__start__", "load_combatants")
  .addConditionalEdges("load_combatants", routeAfterLoad, {
    resolve_attack: "resolve_attack",
    end: END,
  })
  .addEdge("resolve_attack", "apply_damage")
  .addConditionalEdges("apply_damage", routeAfterDamage, {
    death_choice: "death_choice",
    finalize: "finalize",
    end: END,
  })
  .addEdge("death_choice", "finalize")
  .addEdge("finalize", END);

/**
 * Compiled combat resolver graph
 */
export const combatResolverGraph = combatGraph.compile();

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Transform state to output format
 */
export function stateToOutput(state: CombatStateFields): CombatResolverOutput {
  if (state.error) {
    return {
      success: false,
      hit: false,
      attackRoll: { natural: 0, total: 0 },
      defenderHpBefore: 0,
      defenderHpAfter: 0,
      isDead: false,
      error: state.error,
    };
  }

  const attackResult = state.attackResult;

  return {
    success: true,
    hit: attackResult?.hit ?? false,
    attackRoll: {
      natural: attackResult?.roll.natural ?? 0,
      total: attackResult?.roll.total ?? 0,
      critical: attackResult?.critical,
    },
    damage: attackResult?.damage,
    defenderHpBefore: state.defenderHpBefore,
    defenderHpAfter: state.defenderHpAfter,
    isDead: state.isDead,
    deathChoice: state.deathChoice ?? undefined,
  };
}

/**
 * Execute combat resolution
 *
 * @param input - Combat input parameters
 * @param sessionLoader - Function to load session by ID
 * @param sessionSaver - Optional function to save session after combat
 * @returns Combat result
 */
export async function resolveCombat(
  input: CombatResolverInput,
  sessionLoader: (id: string) => Promise<SessionState | null>,
  sessionSaver?: (session: SessionState) => Promise<void>
): Promise<CombatResolverOutput> {
  const initialState: CombatStateFields = {
    sessionId: input.sessionId,
    attackerId: input.attackerId,
    defenderId: input.defenderId,
    weaponIndex: input.weaponIndex ?? 0,
    advantageSources: input.advantageSources ?? [],
    disadvantageSources: input.disadvantageSources ?? [],
    damageType: input.damageType ?? "physical",
    session: null,
    attacker: null,
    defender: null,
    weapon: null,
    rng: null,
    attackResult: null,
    defenderHpBefore: 0,
    defenderHpAfter: 0,
    isDead: false,
    deathChoice: null,
    error: null,
  };

  const result = await combatResolverGraph.invoke(initialState, {
    configurable: {
      sessionLoader,
      sessionSaver,
    },
  });

  return stateToOutput(result as CombatStateFields);
}

/**
 * STAKES (#577 S4): the gate that pauses a turn for "Roll or Rethink?"
 * before an unstaked roll goes ahead.
 *
 * There is no separate INTENT model call. RESOLVE runs as usual, and the
 * port offers every tool call to the host before it executes
 * (`holdToolCall`); the executor asks `stakesGateOf` whether the call is the
 * roll to hold. A held call never runs: the turn pauses at STAKES with the
 * call saved verbatim, and the player confirms (the roll runs as framed) or
 * rethinks (nothing is spent).
 *
 * Pure: no I/O, no clock, no randomness except the fresh decisionId.
 */
import { randomUUID } from "crypto";
import { z } from "zod";
import {
  DIFFICULTY,
  type ActionStakes,
  type CharacterSnapshot,
  type DifficultyLevel,
  type FrameAwaiting,
} from "@mythxengine/types";

/**
 * When an unstaked roll pauses for a confirm. "desperate" holds a roll
 * framed desperate; "always" holds any roll; "off" never holds. A staked
 * input (a suggested action whose chip showed the stakes) never pauses.
 */
export type StakesConfirmPolicy = "always" | "desperate" | "off";

/** The awaiting a stakes pause carries. */
export type AwaitingStakesConfirm = Extract<FrameAwaiting, { kind: "stakes_confirm" }>;

/** The two tools a stakes pause can hold. */
export type HoldableRollTool = "roll_test" | "attack";

const ROLL_TOOLS: ReadonlySet<string> = new Set<HoldableRollTool>(["roll_test", "attack"]);

/**
 * The skills each holdable tool's gate requires. The turn only holds a call
 * its gate allows (api-sdk-turn), so these were loaded when it was held;
 * loaded skills live in the turn's memory, not the pause, and Roll admits
 * them again to run the held call.
 */
export const HELD_TOOL_SKILLS: Readonly<Record<HoldableRollTool, readonly string[]>> = {
  roll_test: [],
  attack: ["combat-runner"],
};

/**
 * Tools that only read state. A roll preceded by anything else may follow a
 * change the player already saw happen (time passed, a clock ticked, an
 * item moved), and Rethink cannot take that back — so such a roll is not
 * held. `load_skill` is here because it only admits the skill into the
 * turn's in-memory context (attack requires the combat-runner skill).
 * `show_picture` changes no game state: its picture is a beat the turn adds
 * at commit, and a held roll's pause abandons it (#1291), so Rethink still
 * takes back everything the player saw.
 */
export const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  "quick_research",
  "batch_lookup",
  "lookup_rule",
  "load_skill",
  "show_picture",
  "load_world_summary",
  "get_character",
  "list_characters",
  "list_inventory",
  "get_stress",
  "get_time",
  "get_combat_state",
  "get_location",
  "get_npc",
  "get_monster",
  "get_item",
  "get_encounter",
  "get_condition",
  "get_situation",
  "get_arc",
  "get_faction",
  "get_archetype",
  "get_active_clocks",
  "get_available_leads",
  "get_discovered_leads",
  "search_leads",
  "get_relationship",
  "list_relationships",
  "get_npc_disposition",
  "get_gm_guidance",
  "search_notes",
  "get_investigation_status",
  "get_unrevealed_clues",
]);

const PositionSchema = z.enum(["controlled", "risky", "desperate"]);
const EffectSchema = z.enum(["limited", "standard", "great"]);

/**
 * The fields of a roll_test / attack call the gate and the stakes card read.
 * Lenient on purpose: the tool's own schema validates the call when it runs;
 * here an unparseable field just falls back to the tool's default.
 */
const RollCallSchema = z.object({
  characterId: z.string().optional(),
  attackerId: z.string().optional(),
  defenderId: z.string().optional(),
  ability: z.string().optional(),
  skill: z.string().optional(),
  difficulty: z.string().optional(),
  position: PositionSchema.optional().catch(undefined),
  effectLevel: EffectSchema.optional().catch(undefined),
});
type RollCall = z.infer<typeof RollCallSchema>;

function rollCallOf(input: unknown): RollCall {
  const parsed = RollCallSchema.safeParse(input);
  return parsed.success ? parsed.data : {};
}

function isDifficultyLevel(key: string): key is DifficultyLevel {
  return key in DIFFICULTY;
}

/**
 * roll_test's lowercase difficulty level as its DC, from the canonical
 * `DIFFICULTY` table; undefined for a level that isn't one of them.
 */
function difficultyDcOf(difficulty: string): number | undefined {
  const key = difficulty.toUpperCase();
  return isDifficultyLevel(key) ? DIFFICULTY[key] : undefined;
}

export interface StakesGateInput {
  toolName: string;
  input: unknown;
  /** Tools already executed this turn, in order. */
  priorToolNames: readonly string[];
  policy: StakesConfirmPolicy;
  /** The player's input came with stakes (a suggested action's chip). */
  staked: boolean;
  /** The world frames rolls with position and effect (`fitd.positionEffect`). */
  positionEffect: boolean;
}

/**
 * What the gate does with a call:
 * - "hold": pause for a confirm before it runs;
 * - "skipped": it would be held, but a state-changing tool already ran this
 *   turn, so it goes ahead (the turn span records `frame.stakes_skipped`);
 * - "pass": not a roll the gate holds.
 */
export type StakesGate = "hold" | "skipped" | "pass";

/** The position a roll call is framed at: its `position`, else the tools' default. */
export function rollPositionOf(input: unknown): z.infer<typeof PositionSchema> {
  return rollCallOf(input).position ?? "risky";
}

export function stakesGateOf(gate: StakesGateInput): StakesGate {
  const { toolName, input, priorToolNames, policy, staked, positionEffect } = gate;
  if (!ROLL_TOOLS.has(toolName)) return "pass";
  if (!positionEffect || staked || policy === "off") return "pass";
  // Only the turn's first roll: a later one follows a result the player saw.
  if (priorToolNames.some((name) => ROLL_TOOLS.has(name))) return "pass";
  if (policy === "desperate" && rollPositionOf(input) !== "desperate") return "pass";
  return priorToolNames.every((name) => READ_ONLY_TOOLS.has(name)) ? "hold" : "skipped";
}

/** Whether RESOLVE should hold this call for a stakes confirm. */
export function shouldHoldRoll(gate: StakesGateInput): boolean {
  return stakesGateOf(gate) === "hold";
}

/** The id of the character making the roll: the tester, or the attacker. */
export function rollActorIdOf(toolName: string, input: unknown): string | undefined {
  const call = rollCallOf(input);
  return toolName === "attack" ? call.attackerId : call.characterId;
}

/**
 * The party member making the roll, matched by id or (case-insensitively)
 * by name — the tools accept either. Undefined when the roller is not in
 * the party (an enemy's attack is never the player's to confirm).
 */
export function rollActorOf(
  toolName: string,
  input: unknown,
  party: readonly CharacterSnapshot[]
): CharacterSnapshot | undefined {
  const ref = rollActorIdOf(toolName, input);
  if (!ref) return undefined;
  const lower = ref.toLowerCase();
  return party.find((c) => c.id === ref) ?? party.find((c) => c.name.toLowerCase() === lower);
}

/** The held call, as the stakes card reads it. */
export interface HeldRollCall {
  toolName: string;
  input: unknown;
}

/**
 * The `awaiting` a stakes pause carries, with a fresh `decisionId`.
 * `attempt` is the player's own words; the stakes come from the held call's
 * position/effect (the tools' defaults when absent); the test line is
 * "ABILITY · DC n" for a test, and absent for an attack, which has neither.
 * `traumaCertain` when the actor's stress is already at max, so any stress
 * a bad outcome brings tips them into trauma.
 */
export function buildStakesAwaiting(
  held: HeldRollCall,
  actor: CharacterSnapshot | undefined,
  playerText: string
): AwaitingStakesConfirm {
  const call = rollCallOf(held.input);
  const actorId = actor?.id ?? rollActorIdOf(held.toolName, held.input) ?? "";
  const stakes: ActionStakes = {
    position: call.position ?? "risky",
    effect: call.effectLevel ?? "standard",
  };
  let testLabel: string | undefined;
  if (held.toolName === "roll_test") {
    const difficulty = call.difficulty ?? "standard";
    const dc = difficultyDcOf(difficulty);
    if (call.ability) stakes.ability = call.ability;
    if (call.skill) stakes.skill = call.skill;
    stakes.difficulty = dc !== undefined ? `DC ${dc}` : difficulty;
    const parts = [call.ability?.toUpperCase(), stakes.difficulty].filter((part): part is string =>
      Boolean(part)
    );
    testLabel = parts.join(" · ");
  }
  const stress = actor?.stress;
  return {
    kind: "stakes_confirm",
    decisionId: randomUUID(),
    actorId,
    attempt: playerText.trim(),
    stakes,
    ...(testLabel ? { testLabel } : {}),
    traumaCertain: stress !== undefined && stress.max > 0 && stress.current >= stress.max,
  };
}

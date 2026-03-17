/**
 * RPG Agent State Definition
 *
 * Re-exports the state annotation from @rpg-mcp/agents for use by apps/agent.
 */

export {
  RPGAgentStateAnnotation,
  type RPGAgentState,
  type CharacterSnapshot,
  type CombatSnapshot,
  type TimeSnapshot,
  type GameSnapshot,
  /** @deprecated Legacy type from CopilotKit era */
  type CopilotKitContextItem,
} from "@rpg-mcp/agents";

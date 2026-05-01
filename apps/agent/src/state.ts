/**
 * RPG Agent State Definition
 *
 * Re-exports the state annotation from @mythxengine/agents for use by apps/agent.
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
} from "@mythxengine/agents";

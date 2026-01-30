/**
 * Subagent Exports
 *
 * CompiledSubAgents for deterministic game mechanics
 * and LLM subagent configurations.
 */

// Combat resolver (deterministic StateGraph)
export {
  combatResolverGraph,
  type CombatResolverInput,
  type CombatResolverOutput,
} from "./combat-resolver.js";

// World generator (parallel Send() pattern)
export {
  worldGenGraph,
  type WorldGenInput,
  type WorldGenOutput,
} from "./world-gen.js";

// LLM subagent configurations
export {
  gmResearcherConfig,
  playerResearcherConfig,
  deepRoleplayConfig,
  aiPlayerConfig,
  type SubagentConfig,
} from "./llm-subagents.js";

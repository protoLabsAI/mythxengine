/**
 * Subagent Exports
 */

// Combat resolver (deterministic StateGraph)
export {
  combatResolverGraph,
  resolveCombat,
  stateToOutput as combatStateToOutput,
  type CombatResolverInput,
  type CombatResolverOutput,
} from "./combat-resolver.js";

// World generator (parallel Send() pattern)
export {
  worldGenGraph,
  generateWorld,
  stateToOutput as worldGenStateToOutput,
  type WorldGenInput,
  type WorldGenOutput,
} from "./world-gen.js";

// LLM subagent factories
export {
  createGmResearcherSubagent,
  createPlayerResearcherSubagent,
  createDeepRoleplaySubagent,
  createAiPlayerSubagent,
  filterToolsByName,
  GM_RESEARCHER_TOOLS,
  PLAYER_RESEARCHER_TOOLS,
  DEEP_ROLEPLAY_TOOLS,
  AI_PLAYER_TOOLS,
  type RPGSubAgent,
} from "./llm-subagents.js";

// Content generator subagent (for world generation)
export {
  createContentGeneratorSubagent,
  CONTENT_GENERATOR_TOOLS,
} from "./content-generator.js";

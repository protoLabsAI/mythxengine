/**
 * Subagent Exports
 *
 * Only world-generation subagents remain. The RPG chat subagents
 * (combat-resolver + llm-subagents factories with COORDINATOR /
 * PLAYER_RESEARCHER / DEEP_ROLEPLAY / AI_PLAYER tool sets) were
 * removed when chat moved off LangGraph onto the AI SDK streamText
 * path. See docs/dev/langgraph/chat-architecture.md for the current
 * tool composition (apps/web/src/lib/active-tools.ts + the shared
 * tool registry from @mythxengine/tools).
 */

// World generator (parallel Send() pattern)
export {
  worldGenGraph,
  generateWorld,
  stateToOutput as worldGenStateToOutput,
  type WorldGenInput,
  type WorldGenOutput,
} from "./world-gen.js";

// Content generator subagent (for world generation)
export { createContentGeneratorSubagent, CONTENT_GENERATOR_TOOLS } from "./content-generator.js";

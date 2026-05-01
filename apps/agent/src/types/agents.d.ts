/**
 * Ambient module declaration for @mythxengine/agents
 *
 * The agents package uses LangChain types that are too complex
 * for full TypeScript declaration generation (causes OOM).
 * This allows importing the package without full type inference.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare module "@mythxengine/agents" {
  // Re-exported LangChain types
  export const HumanMessage: any;
  export const AIMessage: any;
  export const ToolMessage: any;

  // Config
  export const getModelConfig: any;
  export const ModelConfigSchema: any;
  export type ModelConfig = any;
  export type ModelName = any;

  // Tool adapters
  export const createToolsForGraph: any;
  export const createLangGraphTool: any;
  export type LangGraphToolDef = any;

  // Middleware
  export const withRetry: any;
  export const withLogging: any;
  export const withTimeout: any;

  // Subagents
  export const createResearcherSubagent: any;
  export const createContentGeneratorSubagent: any;
  export const createBookGeneratorSubagent: any;
  export const createDeepRoleplaySubagent: any;
  export const createAIPlayerSubagent: any;
  export type SubagentConfig = any;

  // Graph builder and state
  export const buildRPGGraph: any;
  export const createRPGGraph: any;
  export const RPGAgentStateAnnotation: any;
  export type RPGAgentState = any;
  export type CharacterSnapshot = any;
  export type CombatSnapshot = any;
  export type TimeSnapshot = any;
  export type GameSnapshot = any;
  /** @deprecated Legacy type from CopilotKit era */
  export type CopilotKitContextItem = any;

  // World gen graph
  export const buildWorldGenGraph: any;
  export const createWorldGenWorkflow: any;
  export const WorldGenStateAnnotation: any;
  export type WorldGenState = any;
  export type WorldGenProgress = any;

  // Main agent factory
  export const createRPGDeepAgent: any;
  export const detectGamePhase: any;
  export type GamePhase = any;
  export type RPGDeepAgentConfig = any;
  export type AgentInput = any;
  export type RPGDeepAgent = any;
  export const RPGDeepAgentConfigSchema: any;
  export const AgentInputSchema: any;

  // World generation agent factory
  export const createWorldGenAgent: any;
  export type WorldGenAgentConfig = any;
  export type WorldGenAgentInput = any;
  export type WorldGenAgent = any;
  export const WorldGenAgentConfigSchema: any;
  export const WorldGenAgentInputSchema: any;
  export const WORLD_GEN_COORDINATOR_TOOLS: any;
}

declare module "@mythxengine/agents/config" {
  export const getModelConfig: any;
  export const ModelConfigSchema: any;
  export type ModelConfig = any;
  export type ModelName = any;
}

declare module "@mythxengine/agents/subagents" {
  export const createResearcherSubagent: any;
  export const createContentGeneratorSubagent: any;
  export const createBookGeneratorSubagent: any;
  export const createDeepRoleplaySubagent: any;
  export const createAIPlayerSubagent: any;
  export type SubagentConfig = any;
}

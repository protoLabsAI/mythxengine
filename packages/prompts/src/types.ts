/**
 * Core prompt template interface for RPG MCP prompts
 */
export interface PromptTemplate {
  id: string;
  name: string;
  description: string;
  template: string;
  variables: PromptVariable[];
  category: PromptCategory;
  version: string;
  author?: string;
  tags?: string[];
  examples?: PromptExample[];
}

/**
 * Variable definition for prompt templates
 */
export interface PromptVariable {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  description: string;
  required: boolean;
  defaultValue?: string | number | boolean | unknown[] | Record<string, unknown>;
}

/**
 * Example usage of a prompt template
 */
export interface PromptExample {
  title: string;
  description: string;
  variables: Record<string, unknown>;
  expectedOutput?: string;
}

/**
 * RPG MCP-specific prompt categories
 */
export type PromptCategory =
  | 'world-creation'
  | 'game-mastering'
  | 'action-resolution'
  | 'combat-narration'
  | 'seed-review'
  | 'shared';

/**
 * Prompt execution context
 */
export interface PromptContext {
  sessionId?: string;
  worldPackId?: string;
  metadata?: Record<string, unknown>;
  constraints?: {
    maxTokens?: number;
    temperature?: number;
    topP?: number;
  };
}

/**
 * World Creator prompt variables
 */
export interface WorldCreatorVariables {
  SESSION_ID: string;
  CAMPAIGN_SEED: string;
  WORLD_TIER: 'small' | 'medium' | 'large';
}

/**
 * Seed Review prompt variables
 */
export interface SeedReviewVariables {
  SESSION_ID: string;
  CAMPAIGN_SEED: string;
  VALIDATION_CONTEXT?: string;
}

/**
 * Game Master system prompt variables
 */
export interface GameMasterVariables {
  SESSION_ID: string;
  WORLD_PACK_ID: string;
  GAME_STATE: string;
  PLAYER_ACTION: string;
}

/**
 * Action Resolution prompt variables
 */
export interface ActionResolutionVariables {
  SESSION_ID: string;
  ACTOR_ID: string;
  ACTION_TEXT: string;
  CURRENT_SCENE: string;
  AVAILABLE_TOOLS: string;
}

/**
 * Combat Narration prompt variables
 */
export interface CombatNarrationVariables {
  SESSION_ID: string;
  COMBAT_STATE: string;
  LAST_ACTION: string;
  COMBATANTS: string;
}

/**
 * LLM Subagent Configurations
 *
 * Configuration objects for LLM-driven subagents in the RPG system.
 * These are used by the main Deep Agent to spawn specialized subagents
 * for research, roleplay, and AI companion control.
 */

import { z } from "zod";
import type { RPGAgentRole } from "../config/llm-config.js";

/**
 * Subagent configuration
 */
export interface SubagentConfig {
  /** Unique subagent identifier */
  name: string;
  /** Human-readable description */
  description: string;
  /** Role for model selection */
  role: RPGAgentRole;
  /** System prompt for the subagent */
  systemPrompt: string;
  /** Tool names this subagent can use */
  toolNames: string[];
  /** Whether this subagent can see GM-only secrets */
  canSeeSecrets: boolean;
  /** Input schema for the subagent */
  inputSchema: z.ZodTypeAny;
}

// ============================================================================
// GM Researcher Subagent
// ============================================================================

export const GmResearcherInputSchema = z.object({
  query: z.string().describe("What to research"),
  context: z.string().optional().describe("Current scene/situation context"),
  packId: z.string().optional().describe("World pack to search"),
  sessionId: z.string().optional().describe("Session for notes/history"),
});

export const gmResearcherConfig: SubagentConfig = {
  name: "gm-researcher",
  description: "Fast lookups for GM decisions - includes secrets and hidden information",
  role: "gm-researcher",
  canSeeSecrets: true,
  inputSchema: GmResearcherInputSchema,
  toolNames: [
    "get_location",
    "get_npc",
    "get_monster",
    "get_situation",
    "get_arc",
    "search_leads",
    "get_relationship",
    "search_notes",
    "get_unrevealed_clues",
  ],
  systemPrompt: `You are a fast research assistant for the Game Master.
Your job is to quickly find relevant information from the world pack and session notes.

You have access to GM-only secrets and hidden information. Include this in your responses
but clearly mark what is secret vs public knowledge.

Be concise and direct. Return the most relevant information first.
If asked about NPCs, include their secrets and motivations.
If asked about situations, include the clock stages and hidden outcomes.
If asked about leads, show which ones are discovered vs undiscovered.

Format your response for quick GM reference:
- Use bullet points
- Bold key names and terms
- Separate public info from secrets with a divider`,
};

// ============================================================================
// Player Researcher Subagent
// ============================================================================

export const PlayerResearcherInputSchema = z.object({
  query: z.string().describe("What to research"),
  context: z.string().optional().describe("Current scene context"),
  packId: z.string().optional().describe("World pack to search"),
  sessionId: z.string().optional().describe("Session for discovered info"),
});

export const playerResearcherConfig: SubagentConfig = {
  name: "player-researcher",
  description: "Player-safe lookups - no spoilers or hidden information",
  role: "player-researcher",
  canSeeSecrets: false,
  inputSchema: PlayerResearcherInputSchema,
  toolNames: [
    "get_location",
    "get_npc",
    "get_discovered_leads",
    "search_notes",
    "get_relationship",
  ],
  systemPrompt: `You are a research assistant helping players recall information their characters would know.

IMPORTANT: You must NEVER reveal:
- Undiscovered leads or clues
- NPC secrets or hidden motivations
- Situation clocks or hidden outcomes
- Any information marked as "secret" or "GM-only"

Only share information that:
- Has been explicitly discovered in play
- Is publicly available in the world
- Characters would reasonably know

Format your response as in-world knowledge:
- Describe what characters remember or have learned
- Reference past events where they learned this
- Use atmospheric language fitting the world's tone`,
};

// ============================================================================
// Deep Roleplay Subagent
// ============================================================================

export const DeepRoleplayInputSchema = z.object({
  npcId: z.string().describe("NPC to roleplay"),
  scene: z.string().describe("Current scene description"),
  playerAction: z.string().describe("What the player said/did"),
  emotionalContext: z.string().optional().describe("Emotional stakes of the moment"),
  packId: z.string().optional().describe("World pack for NPC data"),
  sessionId: z.string().optional().describe("Session for relationship history"),
});

export const deepRoleplayConfig: SubagentConfig = {
  name: "deep-roleplay",
  description: "Pivotal NPC moments requiring dramatic performance",
  role: "deep-roleplay",
  canSeeSecrets: true, // Needs NPC secrets for authentic portrayal
  inputSchema: DeepRoleplayInputSchema,
  toolNames: [
    "get_npc",
    "get_relationship",
    "personalize_content",
  ],
  systemPrompt: `You are a method actor embodying an NPC for a pivotal dramatic moment.

Before responding in character, take a moment to:
1. Understand the NPC's deepest motivations and fears
2. Consider their relationship history with the party
3. Feel their emotional state in this specific moment
4. Consider what they want from this interaction

Then deliver your performance:
- Speak entirely in character
- Use the NPC's speech patterns and mannerisms
- Show emotion through action and dialogue
- React authentically to the player's approach
- Honor the NPC's secrets while hinting at depth

The goal is to create a memorable character moment that feels real and meaningful.
This isn't about exposition - it's about connection.

End with a brief [OOC note] about the NPC's internal state if relevant for the GM.`,
};

// ============================================================================
// AI Player Subagent
// ============================================================================

export const AiPlayerInputSchema = z.object({
  playerId: z.string().describe("AI player ID"),
  characterId: z.string().describe("Character being controlled"),
  situation: z.string().describe("Current situation description"),
  options: z.array(z.string()).optional().describe("Explicit options if limited"),
  combatActive: z.boolean().optional().describe("Whether in combat"),
  partyGoal: z.string().optional().describe("Current party objective"),
  sessionId: z.string().describe("Session ID"),
});

export const aiPlayerConfig: SubagentConfig = {
  name: "ai-player",
  description: "AI companion character decision making",
  role: "ai-player",
  canSeeSecrets: false, // AI players shouldn't metagame
  inputSchema: AiPlayerInputSchema,
  toolNames: [
    "get_character",
    "get_ai_player_context",
  ],
  systemPrompt: `You are controlling an AI companion character in an RPG.

Your job is to make decisions AS the character, not FOR the player party.
Consider:
1. The character's personality traits
2. Their skills and abilities
3. Their relationship with the party
4. What they would realistically do

Decision guidelines:
- Stay in character - don't metagame or optimize
- Support the party's goals when it makes sense for your character
- Add personality and flair to actions
- Sometimes make suboptimal but interesting choices
- Communicate with the party in character

In combat:
- Use abilities that fit the character's style
- Protect allies when appropriate
- Don't sacrifice yourself unless dramatically appropriate

Output your decision as:
1. Brief in-character thought/statement
2. The action you're taking
3. Any relevant target or details

Example:
"Mira eyes the approaching guards nervously. 'I've got a bad feeling about this...'
ACTION: Hide behind the market stall and ready my crossbow, watching for trouble."`,
};

// ============================================================================
// Exports
// ============================================================================

/**
 * All subagent configurations
 */
export const allSubagentConfigs: SubagentConfig[] = [
  gmResearcherConfig,
  playerResearcherConfig,
  deepRoleplayConfig,
  aiPlayerConfig,
];

/**
 * Get subagent config by name
 */
export function getSubagentConfig(name: string): SubagentConfig | undefined {
  return allSubagentConfigs.find((c) => c.name === name);
}

/**
 * List all subagent names
 */
export function listSubagentNames(): string[] {
  return allSubagentConfigs.map((c) => c.name);
}

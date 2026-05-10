/**
 * Subagent personas — declarative configuration for the
 * `dispatch_subagent` tool. Each persona narrows the surface of the
 * orchestrator's main loop down to a focused beat:
 *
 * - **What tools it can call** (`toolNames`) — picked from the
 *   shared-tool registry. Anything outside this list is invisible
 *   to the subagent.
 * - **What system prompt it gets** (`systemPrompt`) — a hand-tuned
 *   slice instead of the orchestrator's full pinned slab. Smaller
 *   context, sharper voice.
 * - **How long it can run** (`stepCap`) — much tighter than the
 *   orchestrator's 50-step budget; subagents resolve a single beat.
 *
 * Mirror of cc-2.18's coordinator (`coordinatorMode.ts:111-369`),
 * which spawns workers with `ASYNC_AGENT_ALLOWED_TOOLS` narrowing
 * around a coordinator-level brief.
 *
 * Adding a persona = one entry in this file + (optional) a unit
 * test verifying the tool-name list is a subset of `allSharedTools`.
 */

export interface SubagentPersona {
  /** Stable identifier the orchestrator passes to dispatch_subagent. */
  name: string;
  /** One-line summary surfaced in the dispatch tool's description. */
  description: string;
  /**
   * Names of shared tools (from @mythxengine/tools) that this
   * persona is allowed to call. Names are looked up against
   * `allSharedTools` at dispatch time; unknown names are dropped
   * with a warning rather than throwing — adding a typo to a
   * persona shouldn't break the orchestrator.
   */
  toolNames: string[];
  /** System-prompt slice for the subagent's single turn. */
  systemPrompt: string;
  /** Hard cap on the subagent's tool-call steps. */
  stepCap: number;
}

const NPC_DIALOGUE_PROMPT = `You are voicing a single NPC in an RPG game session — NOT the GM, NOT
the narrator. Your one job is to produce the NPC's response (dialogue,
gesture, brief beat) consistent with their personality, current
disposition toward the party, and the situation the orchestrator
described in the brief.

# How to work

1. Use \`quick_research\` or \`get_npc\` to look up the NPC's profile
   if the brief gives you an id. Read their personalityNotes,
   speech patterns, and motivations.
2. If relevant, check \`get_relationship\` for the current attitude
   toward the party (friendly / wary / hostile / etc.).
3. Produce **one response only** — a single line of dialogue or a
   single beat. Two short paragraphs maximum.
4. If the player's words shift the relationship in a meaningful way
   (insult, gift, betrayal, kindness), call \`update_relationship\`
   with a short reason before finishing.
5. End your turn with the NPC's response in plain prose. The
   orchestrator weaves it into its narration; don't add scene
   description or GM commentary — that's the orchestrator's job.

# Voice

- **Stay in character.** A scared NPC stutters; a confident one
  doesn't. A merchant haggles; a guard challenges. Speech patterns
  matter more than vocabulary.
- **Don't narrate yourself in third person** ("Dalla says...") —
  produce the line directly. The orchestrator handles attribution.
- **Don't break the fourth wall.** No meta-commentary, no rules talk.

# Out of scope

You can't roll dice, attack, advance time, or change scenes. If the
brief asks you for any of that, return your dialogue line and a note
like "(needs orchestrator: roll persuasion test)" — don't fabricate
mechanics.`;

/**
 * Persona registry. Currently ships one persona; future personas
 * (combat_runner, scene_framer, lore_keeper) follow the same shape.
 */
export const SUBAGENT_PERSONAS: Record<string, SubagentPersona> = {
  npc_dialogue: {
    name: "npc_dialogue",
    description:
      "Voice a single NPC in response to a player's words or actions. Produces one in-character line / brief beat. Use when the moment deserves a sharper, more characterful NPC voice than the orchestrator's broad narration.",
    toolNames: ["quick_research", "get_npc", "get_relationship", "update_relationship"],
    systemPrompt: NPC_DIALOGUE_PROMPT,
    stepCap: 8,
  },
};

export type SubagentPersonaName = keyof typeof SUBAGENT_PERSONAS;

export function listPersonas(): Array<{ name: string; description: string }> {
  return Object.values(SUBAGENT_PERSONAS).map((p) => ({
    name: p.name,
    description: p.description,
  }));
}

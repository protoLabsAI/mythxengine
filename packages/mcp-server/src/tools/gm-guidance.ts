/**
 * GM Context & Guidance Tool
 *
 * Provides context-aware GM advice during gameplay.
 * Makes the wisdom from GM prompts operationally accessible.
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Guidance types
const GUIDANCE_TYPES = ["stuck", "resolution", "pacing", "tone", "npc"] as const;

const GetGmGuidanceInput = z.object({
  sessionId: z.string(),
  type: z.enum(GUIDANCE_TYPES),
  context: z.object({
    action: z.string().optional().describe("For resolution: the action being attempted"),
    npcId: z.string().optional().describe("For npc: which NPC to get guidance for"),
    sceneDescription: z.string().optional().describe("For pacing: current scene"),
    locationId: z.string().optional().describe("Current location"),
    currentActivity: z.string().optional().describe("What's happening now"),
  }).optional(),
});

/**
 * Format game time as human-readable string
 */
function formatGameTime(time: GameTime): string {
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? "AM" : "PM";
  const min = time.minute.toString().padStart(2, "0");
  return `Day ${time.day}, ${hour12}:${min} ${ampm}`;
}

/**
 * Interface for situation from generated content
 */
interface Situation {
  id: string;
  name: string;
  description: string;
  status: string;
  stakes: {
    risks: string[];
    opportunities: string[];
    ifIgnored: string;
  };
  gmGuidance: {
    themes: string[];
    toneNotes: string;
    anticipatedApproaches: Array<{ approach: string; response: string }>;
    foreshadowing?: string[];
  };
  outgoingLeads: Array<{
    id: string;
    information: string;
    targetSituationId: string;
    discovery: {
      method: string;
      description: string;
    };
    prominence: string;
  }>;
}

/**
 * Get situations from session
 */
function getSituations(session: { generation?: { generatedContent: { situations: unknown[] } } }): Situation[] {
  if (!session.generation?.generatedContent?.situations) {
    return [];
  }
  return session.generation.generatedContent.situations as Situation[];
}

/**
 * Generate "stuck" guidance
 */
function generateStuckGuidance(session: {
  gameTime: GameTime;
  flags: string[];
  discoveredLeads?: Array<{ leadId: string }>;
  activeClocks?: Array<{ name: string; doom: string; currentStage: number; totalStages: number }>;
  relationships?: Record<string, { npcName: string; attitude: string; owes: string[] }>;
  generation?: { generatedContent: { situations: unknown[] } };
}, _context?: { locationId?: string; currentActivity?: string }): {
  guidance: string;
  principles: string[];
  suggestions: string[];
  tools: string[];
  worldContext?: string;
} {
  const situations = getSituations(session);
  const discoveredIds = (session.discoveredLeads || []).map(d => d.leadId);

  // Find undiscovered leads
  const undiscoveredLeads: Array<{
    situationName: string;
    leadInfo: string;
    method: string;
    description: string;
  }> = [];

  for (const situation of situations) {
    for (const lead of situation.outgoingLeads || []) {
      if (!discoveredIds.includes(lead.id) && lead.prominence !== "obscured") {
        undiscoveredLeads.push({
          situationName: situation.name,
          leadInfo: lead.information,
          method: lead.discovery.method,
          description: lead.discovery.description,
        });
      }
    }
  }

  // Find NPCs who owe favors
  const helpfulNpcs: string[] = [];
  if (session.relationships) {
    for (const rel of Object.values(session.relationships)) {
      if (rel.owes.length > 0 || rel.attitude === "friendly" || rel.attitude === "allied") {
        helpfulNpcs.push(rel.npcName);
      }
    }
  }

  // Check active clocks for urgency
  const urgentClocks = (session.activeClocks || [])
    .filter(c => c.currentStage >= c.totalStages - 2)
    .map(c => `${c.name} (${c.doom})`);

  const suggestions: string[] = [];

  // Three Clue Rule suggestions
  if (undiscoveredLeads.length > 0) {
    const lead = undiscoveredLeads[0];
    suggestions.push(`Reveal a lead via ${lead.method}: "${lead.leadInfo}"`);
  }

  // NPC intervention
  if (helpfulNpcs.length > 0) {
    suggestions.push(`Have ${helpfulNpcs[0]} offer assistance or information`);
  }

  // Environmental clue
  suggestions.push("Add an environmental detail that points toward the goal");

  // Cut the scene
  suggestions.push("If truly stuck, cut to a new scene with a clear hook");

  // Clock pressure
  if (urgentClocks.length > 0) {
    suggestions.push(`Remind players of time pressure: ${urgentClocks[0]}`);
  }

  return {
    guidance: "Players seem stuck. The Three Clue Rule suggests multiple paths should exist. Consider surfacing an undiscovered lead or having the world offer a new angle.",
    principles: [
      "Three Clue Rule: Ensure 3+ ways to reach important conclusions",
      "World offers angles: NPCs, environment, and events can provide hints",
      "Cut empty time: If stuck for too long, jump to the next interesting thing",
    ],
    suggestions,
    tools: ["get_available_leads", "suggest_lead_opportunity", "get_active_clocks"],
    worldContext: undiscoveredLeads.length > 0
      ? `${undiscoveredLeads.length} undiscovered leads available across situations`
      : "Consider adding new leads if none are available",
  };
}

/**
 * Generate "resolution" guidance
 */
function generateResolutionGuidance(
  action?: string
): {
  guidance: string;
  principles: string[];
  suggestions: string[];
  tools: string[];
} {
  const suggestions: string[] = [];

  // Determine resolution type hints
  if (action) {
    const actionLower = action.toLowerCase();

    if (actionLower.includes("search") || actionLower.includes("look") || actionLower.includes("find")) {
      suggestions.push("If obvious, auto-succeed. If hidden, WIT test (STANDARD)");
      suggestions.push("Failure: Find partial info or notice something that complicates things");
    } else if (actionLower.includes("attack") || actionLower.includes("hit") || actionLower.includes("fight")) {
      suggestions.push("Use attack tool for combat, describe impact cinematically");
      suggestions.push("Consider advantage/disadvantage from positioning");
    } else if (actionLower.includes("talk") || actionLower.includes("convince") || actionLower.includes("persuade")) {
      suggestions.push("WIT test if outcome uncertain; difficulty based on NPC disposition");
      suggestions.push("Failure: NPC reveals their concern or makes a counter-demand");
    } else if (actionLower.includes("sneak") || actionLower.includes("hide") || actionLower.includes("stealth")) {
      suggestions.push("AGI test against observer's passive perception");
      suggestions.push("Failure: Spotted but can still act, or makes noise that changes situation");
    } else {
      suggestions.push("Consider: Is outcome uncertain? Are stakes meaningful?");
      suggestions.push("Auto-succeed if trivial; auto-fail if impossible (but fail forward)");
    }
  } else {
    suggestions.push("Auto-succeed: Within capabilities, no opposition, trivially easy");
    suggestions.push("Roll required: Uncertain outcome, meaningful stakes, opposition exists");
    suggestions.push("Auto-fail: Impossible, but still provide useful information");
  }

  return {
    guidance: "Every action resolution should preserve player agency and move the story forward. Failure should never dead-end the narrative.",
    principles: [
      "Player Agency: Their choice should drive resolution",
      "Fail Forward: Failure opens new paths, not dead ends",
      "Multiple Paths: Accept creative solutions",
      "Method Matters: How they do it can bypass or modify checks",
    ],
    suggestions: [
      ...suggestions,
      "On failure: Something still happens, new info emerges, situation changes",
      "Partial success (close roll): Success with complication or partial information",
    ],
    tools: ["roll_test", "roll_dice"],
  };
}

/**
 * Generate "pacing" guidance
 */
function generatePacingGuidance(
  session: {
    gameTime: GameTime;
    activeClocks?: Array<{ name: string; doom: string }>;
  },
  sceneDescription?: string
): {
  guidance: string;
  principles: string[];
  suggestions: string[];
  tools: string[];
} {
  const suggestions: string[] = [];

  // Scene-specific advice
  if (sceneDescription) {
    const sceneLower = sceneDescription.toLowerCase();

    if (sceneLower.includes("combat") || sceneLower.includes("fight")) {
      suggestions.push("Combat should feel dangerous. Describe wounds, not just HP loss");
      suggestions.push("Let players describe killing blows on significant enemies");
    } else if (sceneLower.includes("investigation") || sceneLower.includes("search")) {
      suggestions.push("Cycle clues: obvious -> available -> hidden progression");
      suggestions.push("Time pressure adds urgency; consider a deadline");
    } else if (sceneLower.includes("conversation") || sceneLower.includes("negotiation")) {
      suggestions.push("NPCs have agendas. Let them push back and make demands");
      suggestions.push("If conversation is circling, have NPC make a choice or leave");
    }
  }

  // Clock-based urgency
  if (session.activeClocks && session.activeClocks.length > 0) {
    suggestions.push(`Active clock: ${session.activeClocks[0].name} - use for tension`);
  }

  // General pacing advice
  suggestions.push("Cut to the next meaningful choice - skip travel/waiting if uneventful");
  suggestions.push("If scene drags: escalate, interrupt, or end it");

  return {
    guidance: "Pacing is controlled by how you frame the next meaningful decision point. Cut empty time; don't skip meaningful choices.",
    principles: [
      "Intention -> Obstacle -> Choice: The core scene frame",
      "Cut Empty Time: Skip over gaps with no decisions",
      "Protect Meaning: Don't skip over decisions that matter to players",
      "Vary Rhythm: Alternate tension/relief, action/reflection",
    ],
    suggestions,
    tools: ["advance_time", "get_active_clocks", "check_clock_triggers"],
  };
}

/**
 * Generate "tone" guidance
 */
function generateToneGuidance(session: {
  generation?: {
    worldSeed: unknown;
  };
}): {
  guidance: string;
  principles: string[];
  suggestions: string[];
  tools: string[];
  worldContext?: string;
} {
  const worldSeed = session.generation?.worldSeed as {
    aesthetic?: { tone?: string; themes?: string[] };
  } | null | undefined;

  const tone = worldSeed?.aesthetic?.tone || "unknown";
  const themes = worldSeed?.aesthetic?.themes || [];

  const toneAdvice: Record<string, { description: string; dos: string[]; donts: string[] }> = {
    dark: {
      description: "Oppressive, morally gray, victories are costly",
      dos: ["Emphasize consequence and cost", "NPCs have complex motivations", "Hope is rare and precious"],
      donts: ["Easy wins", "Clear good/evil", "Jokes that undercut drama"],
    },
    gritty: {
      description: "Realistic, dangerous, resources matter",
      dos: ["Track resources carefully", "Wounds have impact", "Show wear and exhaustion"],
      donts: ["Superhero moments", "Brushing off injuries", "Infinite stamina"],
    },
    heroic: {
      description: "Larger than life, triumph possible, epic stakes",
      dos: ["Celebrate successes", "Let heroes be competent", "Epic moments of bravery"],
      donts: ["Petty humiliations", "Constant failure", "Making heroes look foolish"],
    },
    comedic: {
      description: "Fun, absurd, playful stakes",
      dos: ["Play with timing", "Embrace absurdity", "Let failures be funny"],
      donts: ["Taking things too seriously", "Harsh consequences", "Mean-spirited humor"],
    },
    mystery: {
      description: "Shadowy, puzzles matter, revelations are earned",
      dos: ["Breadcrumb information", "Multiple suspects", "Reward investigation"],
      donts: ["Revealing too much", "Making clues too obscure", "Ignoring null results"],
    },
    horror: {
      description: "Creeping dread, wrongness, uncertainty",
      dos: ["Build slowly", "Describe what's wrong", "Let fear linger"],
      donts: ["Showing the monster too early", "Over-explaining", "Breaking tension with action"],
    },
  };

  const advice = toneAdvice[tone.toLowerCase()] || {
    description: `Tone: ${tone}`,
    dos: ["Maintain consistency", "Match player expectations"],
    donts: ["Jarring tonal shifts"],
  };

  return {
    guidance: `Current tone: ${tone}. ${advice.description}. Maintain this throughout scenes.`,
    principles: [
      `Tone consistency: Keep ${tone} feel across all scenes`,
      "Player comfort: Adjust if requested, smoothly and without judgment",
      "Themes reinforce tone: Weave themes into narration",
    ],
    suggestions: [
      ...advice.dos.map(d => `DO: ${d}`),
      ...advice.donts.map(d => `DON'T: ${d}`),
    ],
    tools: [],
    worldContext: themes.length > 0 ? `Active themes: ${themes.join(", ")}` : undefined,
  } as {
    guidance: string;
    principles: string[];
    suggestions: string[];
    tools: string[];
    worldContext?: string;
  };
}

/**
 * Generate "npc" guidance
 */
function generateNpcGuidance(
  session: {
    npcs: Record<string, { name: string; personality?: string; motivation?: string }>;
    relationships?: Record<string, { npcName: string; attitude: string; history: Array<{ interaction: string }> }>;
  },
  npcId?: string
): {
  guidance: string;
  principles: string[];
  suggestions: string[];
  tools: string[];
  worldContext?: string;
} {
  if (!npcId) {
    return {
      guidance: "Provide an NPC ID to get specific portrayal guidance.",
      principles: [
        "Every NPC has ONE defining trait",
        "Every NPC has a WANT (even simple ones)",
        "NPCs have opinions and reactions - they're not quest dispensers",
      ],
      suggestions: [
        "Give them a distinct voice or mannerism",
        "Let them remember past encounters",
        "Let relationships evolve based on treatment",
      ],
      tools: ["get_relationship", "get_npc_disposition"],
    };
  }

  const npc = session.npcs[npcId];
  const relationship = session.relationships?.[npcId];

  if (!npc) {
    return {
      guidance: `NPC ${npcId} not found in session.`,
      principles: [],
      suggestions: ["Create the NPC first with create_character"],
      tools: ["create_character"],
    };
  }

  const suggestions: string[] = [];

  // Personality-based suggestions
  if (npc.personality) {
    suggestions.push(`Core trait: ${npc.personality}`);
  }

  if (npc.motivation) {
    suggestions.push(`Motivation: ${npc.motivation}`);
  }

  // Relationship-based suggestions
  if (relationship) {
    suggestions.push(`Current attitude: ${relationship.attitude}`);

    if (relationship.history.length > 0) {
      const lastInteraction = relationship.history[relationship.history.length - 1];
      suggestions.push(`Last interaction: ${lastInteraction.interaction}`);
    }

    // Attitude-specific behavior hints
    switch (relationship.attitude) {
      case "hostile":
        suggestions.push("Behavior: Confrontational, may refuse to help, could escalate");
        break;
      case "unfriendly":
        suggestions.push("Behavior: Suspicious, minimal help, may withhold info");
        break;
      case "neutral":
        suggestions.push("Behavior: Transactional, fair deals, no special treatment");
        break;
      case "friendly":
        suggestions.push("Behavior: Warm, offers help, shares relevant info freely");
        break;
      case "allied":
        suggestions.push("Behavior: Loyal, goes out of way to help, may take risks for party");
        break;
    }
  }

  return {
    guidance: `Portraying ${npc.name}: Stay consistent with established personality and relationship.`,
    principles: [
      "Remember past interactions - NPCs have memory",
      "Attitude affects helpfulness, not just dialogue tone",
      "NPCs can change their minds based on events",
    ],
    suggestions,
    tools: ["get_relationship", "update_relationship"],
    worldContext: relationship
      ? `${relationship.history.length} previous interactions recorded`
      : "No relationship tracked yet - consider initializing",
  };
}

/**
 * get_gm_guidance tool
 */
export const getGmGuidanceTool: MCPToolEntry = {
  name: "get_gm_guidance",
  description: "Get context-aware GM advice for common situations: stuck players, action resolution, pacing, tone, or NPC portrayal.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      type: {
        type: "string",
        enum: GUIDANCE_TYPES,
        description: "Type of guidance: stuck, resolution, pacing, tone, npc",
      },
      context: {
        type: "object",
        properties: {
          action: { type: "string", description: "For resolution: the action being attempted" },
          npcId: { type: "string", description: "For npc: which NPC to get guidance for" },
          sceneDescription: { type: "string", description: "For pacing: current scene description" },
          locationId: { type: "string", description: "Current location ID" },
          currentActivity: { type: "string", description: "What's happening now" },
        },
        description: "Additional context for guidance",
      },
    },
    required: ["sessionId", "type"],
  },
  handler: async (args: unknown) => {
    const input = GetGmGuidanceInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    let result: {
      guidance: string;
      principles: string[];
      suggestions: string[];
      tools: string[];
      worldContext?: string;
    };

    switch (input.type) {
      case "stuck":
        result = generateStuckGuidance(session, input.context);
        break;
      case "resolution":
        result = generateResolutionGuidance(input.context?.action);
        break;
      case "pacing":
        result = generatePacingGuidance(session, input.context?.sceneDescription);
        break;
      case "tone":
        result = generateToneGuidance(session);
        break;
      case "npc":
        result = generateNpcGuidance(session, input.context?.npcId);
        break;
      default:
        throw new Error(`Unknown guidance type: ${input.type}`);
    }

    return {
      type: input.type,
      currentTime: formatGameTime(session.gameTime),
      ...result,
    };
  },
};

export const gmGuidanceTools = [getGmGuidanceTool];

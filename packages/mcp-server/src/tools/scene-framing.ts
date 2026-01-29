/**
 * Scene Framing Tools
 *
 * Helps with pacing and scene transitions.
 * Based on the Alexandrian principle: "Cut to the next meaningful choice."
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Input schemas
const AnalyzeSceneInput = z.object({
  sessionId: z.string(),
  currentActivity: z.string().describe("What's happening now"),
  playerEnergy: z.enum(["high", "medium", "low"]).describe("GM's read on player engagement"),
  minutesInScene: z.number().min(0).describe("How long the scene has been running"),
});

const SuggestSceneCutInput = z.object({
  sessionId: z.string(),
  currentLocation: z.string().describe("Where the scene is taking place"),
  partyIntention: z.string().describe("What the party is trying to do"),
  includeInterruptions: z.boolean().default(true).describe("Whether to suggest interruptions"),
});

const FrameSceneInput = z.object({
  sessionId: z.string(),
  locationId: z.string().optional().describe("Location ID for the new scene"),
  locationName: z.string().optional().describe("Location name if no ID"),
  timeOfDay: z.string().optional().describe("Time context (morning, evening, etc.)"),
  mood: z.string().optional().describe("Desired mood for the scene"),
  focusOn: z.array(z.string()).optional().describe("Elements to emphasize"),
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
 * Get time of day description
 */
function getTimeOfDay(hour: number): string {
  if (hour >= 5 && hour < 8) return "early morning";
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 14) return "midday";
  if (hour >= 14 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 20) return "evening";
  if (hour >= 20 && hour < 23) return "night";
  return "late night";
}

/**
 * Get location from generated content
 */
function getLocation(session: { generation?: { generatedContent: { locations: unknown[] } } }, locationId: string): {
  id: string;
  name: string;
  description: string;
  atmosphere: string;
  type: string;
  features: string[];
} | null {
  if (!session.generation?.generatedContent?.locations) {
    return null;
  }
  const locations = session.generation.generatedContent.locations as Array<{
    id: string;
    name: string;
    description: string;
    atmosphere: string;
    type: string;
    features: string[];
  }>;
  return locations.find(l => l.id === locationId) || null;
}

/**
 * analyze_scene tool
 */
export const analyzeSceneTool: MCPToolEntry = {
  name: "analyze_scene",
  description: "Evaluate current scene for pacing issues. Helps identify when to cut or change direction.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      currentActivity: { type: "string", description: "What's happening now" },
      playerEnergy: {
        type: "string",
        enum: ["high", "medium", "low"],
        description: "GM's read on player engagement",
      },
      minutesInScene: { type: "number", minimum: 0, description: "Real-time minutes in scene" },
    },
    required: ["sessionId", "currentActivity", "playerEnergy", "minutesInScene"],
  },
  handler: async (args: unknown) => {
    const input = AnalyzeSceneInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const activityLower = input.currentActivity.toLowerCase();

    // Detect scene type
    const isCombat = activityLower.includes("combat") || activityLower.includes("fight") || session.combat !== null;
    const isInvestigation = activityLower.includes("search") || activityLower.includes("investigate") || activityLower.includes("look");
    const isConversation = activityLower.includes("talk") || activityLower.includes("conversation") || activityLower.includes("negotiate");
    const isTravel = activityLower.includes("travel") || activityLower.includes("journey") || activityLower.includes("walk");

    // Pacing thresholds (in real-time minutes)
    const thresholds = {
      combat: { normal: 20, long: 35 },
      investigation: { normal: 15, long: 25 },
      conversation: { normal: 10, long: 20 },
      travel: { normal: 5, long: 10 },
      default: { normal: 15, long: 25 },
    };

    let sceneType = "default";
    if (isCombat) sceneType = "combat";
    else if (isInvestigation) sceneType = "investigation";
    else if (isConversation) sceneType = "conversation";
    else if (isTravel) sceneType = "travel";

    const threshold = thresholds[sceneType as keyof typeof thresholds];

    // Calculate pacing status
    let pacing: "good" | "dragging" | "rushed";
    if (input.minutesInScene < 3) {
      pacing = "rushed";
    } else if (input.minutesInScene > threshold.long || (input.minutesInScene > threshold.normal && input.playerEnergy === "low")) {
      pacing = "dragging";
    } else {
      pacing = "good";
    }

    // Generate suggestions based on analysis
    const suggestions: string[] = [];

    if (pacing === "dragging") {
      if (isConversation) {
        suggestions.push("Have the NPC make a decision, reveal something, or end the conversation");
        suggestions.push("Interrupt with an external event (noise, arrival, urgent message)");
      } else if (isInvestigation) {
        suggestions.push("Provide a definitive clue or confirm there's nothing more here");
        suggestions.push("Introduce a complication (someone notices them, time pressure)");
      } else if (isTravel) {
        suggestions.push("Skip ahead: 'After an uneventful journey, you arrive...'");
        suggestions.push("Interrupt with an encounter only if it advances the story");
      } else if (isCombat) {
        suggestions.push("Have enemies retreat, surrender, or the environment change");
        suggestions.push("Describe a decisive moment that could end things");
      } else {
        suggestions.push("Identify the next meaningful choice and cut to it");
        suggestions.push("Ask 'What are you trying to accomplish?' to refocus");
      }
    } else if (pacing === "rushed") {
      suggestions.push("Let the moment breathe - not everything needs immediate resolution");
      suggestions.push("Add sensory details to ground the scene");
    }

    // Check for clock pressure
    const clockPressure = (session.activeClocks || []).length > 0;
    if (clockPressure && pacing !== "rushed") {
      suggestions.push("Reminder: Active clocks running - consider time pressure");
    }

    // Low energy specific suggestions
    if (input.playerEnergy === "low" && pacing !== "rushed") {
      suggestions.push("Players seem disengaged - consider a dramatic reveal or action beat");
      suggestions.push("Ask players what they want to focus on next");
    }

    return {
      sceneType,
      pacing,
      analysis: {
        minutesInScene: input.minutesInScene,
        playerEnergy: input.playerEnergy,
        thresholdNormal: threshold.normal,
        thresholdLong: threshold.long,
      },
      suggestions,
      recommendation: pacing === "dragging"
        ? "Consider cutting to the next meaningful choice"
        : pacing === "rushed"
          ? "Let the scene develop before moving on"
          : "Pacing is good - continue as needed",
    };
  },
};

/**
 * suggest_scene_cut tool
 */
export const suggestSceneCutTool: MCPToolEntry = {
  name: "suggest_scene_cut",
  description: "Recommend how to transition to the next meaningful moment.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      currentLocation: { type: "string", description: "Where the scene is taking place" },
      partyIntention: { type: "string", description: "What the party is trying to do" },
      includeInterruptions: { type: "boolean", description: "Include interruption suggestions" },
    },
    required: ["sessionId", "currentLocation", "partyIntention"],
  },
  handler: async (args: unknown) => {
    const input = SuggestSceneCutInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const intentionLower = input.partyIntention.toLowerCase();

    // Determine likely destination/outcome
    let cutTo: string;
    let transition: string;
    let meaningfulChoice: string;

    if (intentionLower.includes("travel") || intentionLower.includes("go to") || intentionLower.includes("head to")) {
      // Travel intention - cut to arrival
      const destination = input.partyIntention.replace(/.*(?:travel|go|head) (?:to|toward) /i, "").trim() || "destination";
      cutTo = `Arrival at ${destination}`;
      transition = `After an uneventful journey, you arrive at ${destination}...`;
      meaningfulChoice = "How do you approach? What's the first thing you do?";
    } else if (intentionLower.includes("rest") || intentionLower.includes("sleep") || intentionLower.includes("camp")) {
      // Rest intention - cut to morning or interruption
      cutTo = "End of rest period";
      transition = "The night passes. As dawn breaks...";
      meaningfulChoice = "A new day begins. What's your first priority?";
    } else if (intentionLower.includes("wait") || intentionLower.includes("watch") || intentionLower.includes("stake out")) {
      // Waiting intention - cut to the event or confirm nothing happens
      cutTo = "Result of the watch";
      transition = "Time passes. Eventually...";
      meaningfulChoice = "Something approaches / Nothing happens - what's your next move?";
    } else if (intentionLower.includes("search") || intentionLower.includes("look for") || intentionLower.includes("investigate")) {
      // Search intention - cut to finding or exhausting options
      cutTo = "Search complete";
      transition = "After thorough searching...";
      meaningfulChoice = "You find [X] / You've searched everywhere. What now?";
    } else {
      // Generic intention - identify the obstacle or outcome
      cutTo = "Next obstacle or decision point";
      transition = "Moving forward...";
      meaningfulChoice = "You encounter [obstacle/choice]. How do you proceed?";
    }

    // Generate interruption options if requested
    const interruptions: Array<{ type: string; description: string }> = [];

    if (input.includeInterruptions) {
      // Check for active clocks
      if (session.activeClocks && session.activeClocks.length > 0) {
        const clock = session.activeClocks[0];
        interruptions.push({
          type: "clock_event",
          description: `Clock '${clock.name}' advances - signs of ${clock.doom} become visible`,
        });
      }

      // Generic interruption options
      interruptions.push({
        type: "arrival",
        description: "Someone arrives with urgent news or a demand",
      });
      interruptions.push({
        type: "discovery",
        description: "They notice something unexpected in the environment",
      });
      interruptions.push({
        type: "complication",
        description: "An obstacle or enemy appears",
      });
    }

    // Check discovered leads for potential hooks
    const leadHooks: string[] = [];
    if (session.discoveredLeads && session.discoveredLeads.length > 0) {
      const recentLeads = session.discoveredLeads.slice(-3);
      for (const lead of recentLeads) {
        leadHooks.push(`Follow up on: "${lead.information}"`);
      }
    }

    return {
      currentLocation: input.currentLocation,
      partyIntention: input.partyIntention,
      suggestion: {
        cutTo,
        transition,
        meaningfulChoice,
      },
      interruptions: input.includeInterruptions ? interruptions : undefined,
      availableHooks: leadHooks.length > 0 ? leadHooks : undefined,
      tip: "The best cuts skip empty time while landing on moments where player choice matters.",
    };
  },
};

/**
 * frame_scene tool
 */
export const frameSceneTool: MCPToolEntry = {
  name: "frame_scene",
  description: "Generate an opening description for a new scene. Uses location data and tone.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      locationId: { type: "string", description: "Location ID from world pack" },
      locationName: { type: "string", description: "Location name if no ID" },
      timeOfDay: { type: "string", description: "Time context (optional)" },
      mood: { type: "string", description: "Desired mood (optional)" },
      focusOn: {
        type: "array",
        items: { type: "string" },
        description: "Elements to emphasize (optional)",
      },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = FrameSceneInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Get location details if ID provided
    let location: {
      name: string;
      description: string;
      atmosphere: string;
      type: string;
      features: string[];
    } | null = null;

    if (input.locationId) {
      location = getLocation(session, input.locationId);
    }

    const locationName = location?.name || input.locationName || "the area";
    const timeOfDay = input.timeOfDay || getTimeOfDay(session.gameTime.hour);

    // Build sensory elements
    const sensoryDetails: string[] = [];

    if (location) {
      // Use location atmosphere
      sensoryDetails.push(`Atmosphere: ${location.atmosphere}`);

      // Add features
      if (location.features && location.features.length > 0) {
        sensoryDetails.push(`Features: ${location.features.slice(0, 3).join(", ")}`);
      }
    }

    // Add time-based sensory hints
    const timeDetails: Record<string, string> = {
      "early morning": "The air is cool, dew still clinging to surfaces. Early light casts long shadows.",
      "morning": "Bright daylight illuminates the area. The day's activity is building.",
      "midday": "The sun is high, shadows at their shortest. Heat radiates from exposed surfaces.",
      "afternoon": "Golden afternoon light slants across the scene. The day begins to wind down.",
      "evening": "Sunset colors paint the sky. Shadows lengthen as darkness approaches.",
      "night": "Darkness has fallen. Torchlight or moonlight provides the only illumination.",
      "late night": "Deep night. The world is quiet, sounds carrying far in the stillness.",
    };

    if (timeDetails[timeOfDay]) {
      sensoryDetails.push(`Time: ${timeDetails[timeOfDay]}`);
    }

    // Build the framing components
    const framingElements = {
      location: locationName,
      timeContext: `${formatGameTime(session.gameTime)} - ${timeOfDay}`,
      atmosphere: location?.atmosphere || input.mood || "neutral",
      sensory: sensoryDetails,
    };

    // Generate description structure
    const descriptionTemplate = {
      opening: `You arrive at ${locationName} as ${timeOfDay} settles in.`,
      atmosphere: location?.atmosphere || "The atmosphere is expectant.",
      details: location?.features?.slice(0, 2).join(". ") || "Take in your surroundings.",
      focus: input.focusOn ? `You notice: ${input.focusOn.join(", ")}` : undefined,
    };

    // Generate prompt for players
    const prompts = [
      "What catches your attention first?",
      "How do you approach?",
      "What's your first move?",
    ];

    return {
      framing: framingElements,
      description: descriptionTemplate,
      promptForPlayers: prompts[Math.floor(Math.random() * prompts.length)],
      tip: "Establish the scene quickly, then ask what they do. Don't over-describe before players engage.",
    };
  },
};

export const sceneFramingTools = [
  analyzeSceneTool,
  suggestSceneCutTool,
  frameSceneTool,
];

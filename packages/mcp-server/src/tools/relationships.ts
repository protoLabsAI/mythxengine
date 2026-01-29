/**
 * NPC Relationship Tracking Tools
 *
 * Tools for tracking NPC attitudes and interaction history.
 * Supports the GM Mastery principle: "Track how players treated them."
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime, NPCRelationship } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Attitude levels
const ATTITUDES = ["hostile", "unfriendly", "neutral", "friendly", "allied"] as const;
type Attitude = typeof ATTITUDES[number];

// Impact levels
const IMPACTS = ["very_negative", "negative", "neutral", "positive", "very_positive"] as const;
type Impact = typeof IMPACTS[number];

// Input schemas
const GetRelationshipInput = z.object({
  sessionId: z.string(),
  npcId: z.string(),
});

const UpdateRelationshipInput = z.object({
  sessionId: z.string(),
  npcId: z.string(),
  interaction: z.string().describe("Description of what happened"),
  impact: z.enum(IMPACTS).describe("How this affected the relationship"),
  attitudeChange: z.enum(ATTITUDES).optional().describe("Explicit attitude change"),
  addKnows: z.array(z.string()).optional(),
  addOwes: z.array(z.string()).optional(),
  addFears: z.array(z.string()).optional(),
  addWants: z.array(z.string()).optional(),
  removeKnows: z.array(z.string()).optional(),
  removeOwes: z.array(z.string()).optional(),
  removeFears: z.array(z.string()).optional(),
  removeWants: z.array(z.string()).optional(),
});

const ListRelationshipsInput = z.object({
  sessionId: z.string(),
  attitudeFilter: z.enum(ATTITUDES).optional(),
});

const GetDispositionInput = z.object({
  sessionId: z.string(),
  npcId: z.string(),
});

const InitializeRelationshipInput = z.object({
  sessionId: z.string(),
  npcId: z.string(),
  npcName: z.string(),
  initialAttitude: z.enum(ATTITUDES).default("neutral"),
  knows: z.array(z.string()).optional(),
  wants: z.array(z.string()).optional(),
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
 * Calculate attitude shift from impact
 */
function calculateAttitudeShift(
  currentAttitude: Attitude,
  impact: Impact
): Attitude {
  const attitudeIndex = ATTITUDES.indexOf(currentAttitude);

  let shift = 0;
  switch (impact) {
    case "very_negative":
      shift = -2;
      break;
    case "negative":
      shift = -1;
      break;
    case "neutral":
      shift = 0;
      break;
    case "positive":
      shift = 1;
      break;
    case "very_positive":
      shift = 2;
      break;
  }

  const newIndex = Math.max(0, Math.min(ATTITUDES.length - 1, attitudeIndex + shift));
  return ATTITUDES[newIndex];
}

/**
 * Get relationship summary text
 */
function getAttitudeSummary(attitude: Attitude): string {
  switch (attitude) {
    case "hostile":
      return "Actively antagonistic, may attack or sabotage";
    case "unfriendly":
      return "Distrustful, uncooperative, may withhold help";
    case "neutral":
      return "No strong feelings, will deal fairly";
    case "friendly":
      return "Positive disposition, inclined to help";
    case "allied":
      return "Strong bond, will go out of their way to assist";
  }
}

/**
 * get_relationship tool
 */
export const getRelationshipTool: MCPToolEntry = {
  name: "get_relationship",
  description: "Get an NPC's current attitude and interaction history with the party.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      npcId: { type: "string", description: "NPC ID" },
    },
    required: ["sessionId", "npcId"],
  },
  handler: async (args: unknown) => {
    const input = GetRelationshipInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.relationships || !session.relationships[input.npcId]) {
      return {
        message: `No relationship tracked for NPC: ${input.npcId}`,
        exists: false,
        hint: "Use initialize_relationship or update_relationship to start tracking",
      };
    }

    const rel = session.relationships[input.npcId];

    return {
      npcId: rel.npcId,
      npcName: rel.npcName,
      attitude: rel.attitude,
      attitudeSummary: getAttitudeSummary(rel.attitude),
      history: rel.history.map(h => ({
        timestamp: formatGameTime(h.timestamp),
        interaction: h.interaction,
        impact: h.impact,
      })),
      knows: rel.knows,
      owes: rel.owes,
      fears: rel.fears,
      wants: rel.wants,
      characterAttitudes: rel.characterAttitudes,
    };
  },
};

/**
 * initialize_relationship tool
 */
export const initializeRelationshipTool: MCPToolEntry = {
  name: "initialize_relationship",
  description: "Start tracking a relationship with an NPC.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      npcId: { type: "string", description: "NPC ID" },
      npcName: { type: "string", description: "NPC name for display" },
      initialAttitude: {
        type: "string",
        enum: ATTITUDES,
        description: "Starting attitude (default: neutral)",
      },
      knows: {
        type: "array",
        items: { type: "string" },
        description: "What the NPC knows about the party",
      },
      wants: {
        type: "array",
        items: { type: "string" },
        description: "What the NPC wants from the party",
      },
    },
    required: ["sessionId", "npcId", "npcName"],
  },
  handler: async (args: unknown) => {
    const input = InitializeRelationshipInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Initialize relationships if needed
    if (!session.relationships) {
      session.relationships = {};
    }

    // Check if already exists
    if (session.relationships[input.npcId]) {
      return {
        message: `Relationship already exists for ${input.npcName}`,
        exists: true,
        relationship: session.relationships[input.npcId],
      };
    }

    // Create new relationship
    const relationship: NPCRelationship = {
      npcId: input.npcId,
      npcName: input.npcName,
      attitude: input.initialAttitude,
      history: [],
      knows: input.knows || [],
      owes: [],
      fears: [],
      wants: input.wants || [],
    };

    session.relationships[input.npcId] = relationship;
    await sessionManager.save(session);

    return {
      message: `Relationship initialized for ${input.npcName}`,
      relationship: {
        npcId: relationship.npcId,
        npcName: relationship.npcName,
        attitude: relationship.attitude,
        attitudeSummary: getAttitudeSummary(relationship.attitude),
        knows: relationship.knows,
        wants: relationship.wants,
      },
    };
  },
};

/**
 * update_relationship tool
 */
export const updateRelationshipTool: MCPToolEntry = {
  name: "update_relationship",
  description: "Record an interaction and update NPC relationship. Automatically adjusts attitude based on impact.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      npcId: { type: "string", description: "NPC ID" },
      interaction: { type: "string", description: "What happened" },
      impact: {
        type: "string",
        enum: IMPACTS,
        description: "How this affected the relationship",
      },
      attitudeChange: {
        type: "string",
        enum: ATTITUDES,
        description: "Explicit attitude override (optional)",
      },
      addKnows: { type: "array", items: { type: "string" }, description: "Add to what NPC knows" },
      addOwes: { type: "array", items: { type: "string" }, description: "Add debts/favors" },
      addFears: { type: "array", items: { type: "string" }, description: "Add fears" },
      addWants: { type: "array", items: { type: "string" }, description: "Add wants" },
      removeKnows: { type: "array", items: { type: "string" }, description: "Remove from knows" },
      removeOwes: { type: "array", items: { type: "string" }, description: "Remove debts" },
      removeFears: { type: "array", items: { type: "string" }, description: "Remove fears" },
      removeWants: { type: "array", items: { type: "string" }, description: "Remove wants" },
    },
    required: ["sessionId", "npcId", "interaction", "impact"],
  },
  handler: async (args: unknown) => {
    const input = UpdateRelationshipInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Initialize relationships if needed
    if (!session.relationships) {
      session.relationships = {};
    }

    // Get or create relationship
    let rel = session.relationships[input.npcId];
    let isNew = false;

    if (!rel) {
      // Try to get NPC name from session NPCs
      const npc = session.npcs[input.npcId];
      const npcName = npc?.name || input.npcId;

      rel = {
        npcId: input.npcId,
        npcName: npcName,
        attitude: "neutral",
        history: [],
        knows: [],
        owes: [],
        fears: [],
        wants: [],
      };
      session.relationships[input.npcId] = rel;
      isNew = true;
    }

    const previousAttitude = rel.attitude;

    // Calculate new attitude
    const newAttitude = input.attitudeChange || calculateAttitudeShift(rel.attitude, input.impact);
    rel.attitude = newAttitude;

    // Add history entry
    rel.history.push({
      timestamp: { ...session.gameTime },
      interaction: input.interaction,
      impact: input.impact,
    });

    // Update lists
    if (input.addKnows) {
      rel.knows.push(...input.addKnows.filter(k => !rel.knows.includes(k)));
    }
    if (input.addOwes) {
      rel.owes.push(...input.addOwes.filter(o => !rel.owes.includes(o)));
    }
    if (input.addFears) {
      rel.fears.push(...input.addFears.filter(f => !rel.fears.includes(f)));
    }
    if (input.addWants) {
      rel.wants.push(...input.addWants.filter(w => !rel.wants.includes(w)));
    }
    if (input.removeKnows) {
      rel.knows = rel.knows.filter(k => !input.removeKnows!.includes(k));
    }
    if (input.removeOwes) {
      rel.owes = rel.owes.filter(o => !input.removeOwes!.includes(o));
    }
    if (input.removeFears) {
      rel.fears = rel.fears.filter(f => !input.removeFears!.includes(f));
    }
    if (input.removeWants) {
      rel.wants = rel.wants.filter(w => !input.removeWants!.includes(w));
    }

    await sessionManager.save(session);

    const attitudeChanged = previousAttitude !== newAttitude;

    return {
      message: isNew
        ? `Relationship created and updated for ${rel.npcName}`
        : `Relationship updated for ${rel.npcName}`,
      npcId: rel.npcId,
      npcName: rel.npcName,
      interaction: input.interaction,
      impact: input.impact,
      attitudeChange: attitudeChanged ? {
        from: previousAttitude,
        to: newAttitude,
        summary: getAttitudeSummary(newAttitude),
      } : null,
      currentAttitude: {
        level: rel.attitude,
        summary: getAttitudeSummary(rel.attitude),
      },
      totalInteractions: rel.history.length,
    };
  },
};

/**
 * list_relationships tool
 */
export const listRelationshipsTool: MCPToolEntry = {
  name: "list_relationships",
  description: "List all tracked NPC relationships.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      attitudeFilter: {
        type: "string",
        enum: ATTITUDES,
        description: "Filter by attitude level",
      },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = ListRelationshipsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.relationships || Object.keys(session.relationships).length === 0) {
      return {
        message: "No relationships tracked",
        relationships: [],
      };
    }

    let relationships = Object.values(session.relationships);

    if (input.attitudeFilter) {
      relationships = relationships.filter(r => r.attitude === input.attitudeFilter);
    }

    // Sort by attitude (hostile first, then by interaction count)
    relationships.sort((a, b) => {
      const attitudeOrder = ATTITUDES.indexOf(a.attitude) - ATTITUDES.indexOf(b.attitude);
      if (attitudeOrder !== 0) return attitudeOrder;
      return b.history.length - a.history.length;
    });

    const result = relationships.map(rel => ({
      npcId: rel.npcId,
      npcName: rel.npcName,
      attitude: rel.attitude,
      attitudeSummary: getAttitudeSummary(rel.attitude),
      interactionCount: rel.history.length,
      lastInteraction: rel.history.length > 0
        ? {
          when: formatGameTime(rel.history[rel.history.length - 1].timestamp),
          what: rel.history[rel.history.length - 1].interaction,
          impact: rel.history[rel.history.length - 1].impact,
        }
        : null,
      hasDebts: rel.owes.length > 0,
      hasFears: rel.fears.length > 0,
      hasWants: rel.wants.length > 0,
    }));

    return {
      message: `${result.length} relationship(s) tracked`,
      relationships: result,
    };
  },
};

/**
 * get_npc_disposition tool
 */
export const getNpcDispositionTool: MCPToolEntry = {
  name: "get_npc_disposition",
  description: "Quick check: How does this NPC feel about the party?",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      npcId: { type: "string", description: "NPC ID" },
    },
    required: ["sessionId", "npcId"],
  },
  handler: async (args: unknown) => {
    const input = GetDispositionInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    if (!session.relationships || !session.relationships[input.npcId]) {
      // Check if NPC exists in session
      const npc = session.npcs[input.npcId];
      if (npc) {
        return {
          npcId: input.npcId,
          npcName: npc.name,
          attitude: "unknown",
          summary: "No interactions recorded yet",
          suggestion: "Consider initializing relationship when first meaningful interaction occurs",
        };
      }
      return {
        npcId: input.npcId,
        attitude: "unknown",
        summary: "NPC not found in session",
      };
    }

    const rel = session.relationships[input.npcId];
    const recentHistory = rel.history.slice(-3);

    return {
      npcId: rel.npcId,
      npcName: rel.npcName,
      attitude: rel.attitude,
      summary: getAttitudeSummary(rel.attitude),
      recentInteractions: recentHistory.map(h => ({
        interaction: h.interaction,
        impact: h.impact,
      })),
      keyContext: {
        knows: rel.knows.slice(0, 3),
        owes: rel.owes.slice(0, 2),
        fears: rel.fears.slice(0, 2),
        wants: rel.wants.slice(0, 2),
      },
    };
  },
};

export const relationshipTools = [
  getRelationshipTool,
  initializeRelationshipTool,
  updateRelationshipTool,
  listRelationshipsTool,
  getNpcDispositionTool,
];

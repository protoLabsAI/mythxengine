/**
 * Portable Clues System
 *
 * Flexible revelations that can be delivered anywhere.
 * Based on the Lazy DM pattern of "secrets and clues" abstracted from discovery.
 */

import { z } from "zod";
import type { MCPToolEntry, GameTime } from "@rpg-mcp/types";
import { sessionManager } from "../state/manager.js";

// Clue significance levels
const SIGNIFICANCE_LEVELS = ["minor", "moderate", "major", "critical"] as const;

// Source types
const SOURCE_TYPES = ["npc", "location", "document", "observation", "item"] as const;

/**
 * Portable clue structure
 */
interface PortableClue {
  id: string;
  information: string;
  significance: typeof SIGNIFICANCE_LEVELS[number];

  suggestedSources: Array<{
    type: typeof SOURCE_TYPES[number];
    id?: string;
    description: string;
  }>;

  prerequisites?: {
    requiredFlags?: string[];
    requiredEvidence?: string[];
    notBefore?: { day: number; hour: number };
  };

  revealsLeadTo?: string;
  setsFlags?: string[];

  revealed: boolean;
  revealedAt?: GameTime;
  revealedVia?: string;

  gmNotes?: string;
}

// Input schemas
const CreateClueInput = z.object({
  sessionId: z.string(),
  information: z.string(),
  significance: z.enum(SIGNIFICANCE_LEVELS),
  suggestedSources: z.array(z.object({
    type: z.enum(SOURCE_TYPES),
    id: z.string().optional(),
    description: z.string(),
  })),
  prerequisites: z.object({
    requiredFlags: z.array(z.string()).optional(),
    requiredEvidence: z.array(z.string()).optional(),
    notBefore: z.object({ day: z.number(), hour: z.number() }).optional(),
  }).optional(),
  revealsLeadTo: z.string().optional(),
  setsFlags: z.array(z.string()).optional(),
  gmNotes: z.string().optional(),
});

const GetUnrevealedCluesInput = z.object({
  sessionId: z.string(),
  significance: z.enum(SIGNIFICANCE_LEVELS).optional(),
  locationId: z.string().optional(),
  npcId: z.string().optional(),
});

const RevealClueInput = z.object({
  sessionId: z.string(),
  clueId: z.string(),
  via: z.string(),
});

const SuggestClueDeliveryInput = z.object({
  sessionId: z.string(),
  clueId: z.string(),
  currentLocationId: z.string().optional(),
  presentNpcIds: z.array(z.string()).optional(),
  currentActivity: z.string().optional(),
});

const ImportLeadsInput = z.object({
  sessionId: z.string(),
  situationId: z.string(),
});

/**
 * Format game time
 */
function formatGameTime(time: GameTime): string {
  const hour12 = time.hour % 12 || 12;
  const ampm = time.hour < 12 ? "AM" : "PM";
  const min = time.minute.toString().padStart(2, "0");
  return `Day ${time.day}, ${hour12}:${min} ${ampm}`;
}

/**
 * Get clues from session
 */
function getClues(session: { worldState: Record<string, unknown> }): PortableClue[] {
  return (session.worldState.portableClues as PortableClue[]) || [];
}

/**
 * Save clues to session
 */
function saveClues(session: { worldState: Record<string, unknown> }, clues: PortableClue[]): void {
  session.worldState.portableClues = clues;
}

/**
 * Check if clue prerequisites are met
 */
function checkPrerequisites(
  clue: PortableClue,
  flags: string[],
  gameTime: GameTime,
  investigations: Array<{ evidence: Array<{ id: string }> }>
): { available: boolean; reason?: string } {
  if (!clue.prerequisites) {
    return { available: true };
  }

  // Check required flags
  if (clue.prerequisites.requiredFlags) {
    for (const flag of clue.prerequisites.requiredFlags) {
      if (!flags.includes(flag)) {
        return { available: false, reason: `Missing flag: ${flag}` };
      }
    }
  }

  // Check required evidence
  if (clue.prerequisites.requiredEvidence) {
    const allEvidence = investigations.flatMap(i => i.evidence.map(e => e.id));
    for (const evidenceId of clue.prerequisites.requiredEvidence) {
      if (!allEvidence.includes(evidenceId)) {
        return { available: false, reason: `Missing evidence: ${evidenceId}` };
      }
    }
  }

  // Check time window
  if (clue.prerequisites.notBefore) {
    const { day, hour } = clue.prerequisites.notBefore;
    if (gameTime.day < day || (gameTime.day === day && gameTime.hour < hour)) {
      return { available: false, reason: `Not available until Day ${day}, ${hour}:00` };
    }
  }

  return { available: true };
}

/**
 * create_portable_clue tool
 */
export const createPortableClueTool: MCPToolEntry = {
  name: "create_portable_clue",
  description: "Create a revelation that can be discovered through multiple sources. The ultimate flexible clue.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      information: { type: "string", description: "What the clue reveals" },
      significance: {
        type: "string",
        enum: SIGNIFICANCE_LEVELS,
        description: "How important this clue is",
      },
      suggestedSources: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: SOURCE_TYPES },
            id: { type: "string", description: "NPC/location/item ID" },
            description: { type: "string", description: "How to deliver via this source" },
          },
          required: ["type", "description"],
        },
        description: "Ways this clue can be discovered",
      },
      prerequisites: {
        type: "object",
        properties: {
          requiredFlags: { type: "array", items: { type: "string" } },
          requiredEvidence: { type: "array", items: { type: "string" } },
          notBefore: {
            type: "object",
            properties: {
              day: { type: "number" },
              hour: { type: "number" },
            },
          },
        },
      },
      revealsLeadTo: { type: "string", description: "Situation ID this clue points to" },
      setsFlags: { type: "array", items: { type: "string" }, description: "Flags to set when revealed" },
      gmNotes: { type: "string", description: "GM-only notes" },
    },
    required: ["sessionId", "information", "significance", "suggestedSources"],
  },
  handler: async (args: unknown) => {
    const input = CreateClueInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const clues = getClues(session);

    const id = `clue:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const clue: PortableClue = {
      id,
      information: input.information,
      significance: input.significance,
      suggestedSources: input.suggestedSources,
      prerequisites: input.prerequisites,
      revealsLeadTo: input.revealsLeadTo,
      setsFlags: input.setsFlags,
      revealed: false,
      gmNotes: input.gmNotes,
    };

    clues.push(clue);
    saveClues(session, clues);
    await sessionManager.save(session);

    return {
      message: "Portable clue created",
      clue: {
        id: clue.id,
        information: clue.information,
        significance: clue.significance,
        sourceCount: clue.suggestedSources.length,
        hasPrerequisites: !!clue.prerequisites,
      },
      tip: "This clue can now be revealed through any of its suggested sources, or improvised through other means.",
    };
  },
};

/**
 * get_unrevealed_clues tool
 */
export const getUnrevealedCluesTool: MCPToolEntry = {
  name: "get_unrevealed_clues",
  description: "List clues that haven't been discovered yet. Filter by significance, location, or NPC.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      significance: { type: "string", enum: SIGNIFICANCE_LEVELS, description: "Filter by significance" },
      locationId: { type: "string", description: "Filter by location as suggested source" },
      npcId: { type: "string", description: "Filter by NPC as suggested source" },
    },
    required: ["sessionId"],
  },
  handler: async (args: unknown) => {
    const input = GetUnrevealedCluesInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const clues = getClues(session);
    const investigations = (session.worldState.investigations as Array<{ evidence: Array<{ id: string }> }>) || [];

    // Filter unrevealed clues
    let filtered = clues.filter(c => !c.revealed);

    // Check prerequisites
    filtered = filtered.filter(c => {
      const check = checkPrerequisites(c, session.flags, session.gameTime, investigations);
      return check.available;
    });

    // Apply filters
    if (input.significance) {
      filtered = filtered.filter(c => c.significance === input.significance);
    }

    if (input.locationId) {
      filtered = filtered.filter(c =>
        c.suggestedSources.some(s =>
          s.type === "location" && s.id === input.locationId
        )
      );
    }

    if (input.npcId) {
      filtered = filtered.filter(c =>
        c.suggestedSources.some(s =>
          s.type === "npc" && s.id === input.npcId
        )
      );
    }

    // Sort by significance (critical first)
    const order = { critical: 0, major: 1, moderate: 2, minor: 3 };
    filtered.sort((a, b) => order[a.significance] - order[b.significance]);

    return {
      message: `${filtered.length} unrevealed clue(s) available`,
      clues: filtered.map(c => ({
        id: c.id,
        information: c.information,
        significance: c.significance,
        suggestedSources: c.suggestedSources.map(s => ({
          type: s.type,
          description: s.description,
        })),
        revealsLeadTo: c.revealsLeadTo,
      })),
      filters: {
        significance: input.significance,
        locationId: input.locationId,
        npcId: input.npcId,
      },
    };
  },
};

/**
 * reveal_clue tool
 */
export const revealClueTool: MCPToolEntry = {
  name: "reveal_clue",
  description: "Mark a portable clue as discovered.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      clueId: { type: "string", description: "Clue ID to reveal" },
      via: { type: "string", description: "How it was revealed (description)" },
    },
    required: ["sessionId", "clueId", "via"],
  },
  handler: async (args: unknown) => {
    const input = RevealClueInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const clues = getClues(session);
    const clue = clues.find(c => c.id === input.clueId);

    if (!clue) {
      throw new Error(`Clue not found: ${input.clueId}`);
    }

    if (clue.revealed) {
      return {
        message: "Clue was already revealed",
        clue: {
          id: clue.id,
          information: clue.information,
          revealedAt: clue.revealedAt ? formatGameTime(clue.revealedAt) : undefined,
          revealedVia: clue.revealedVia,
        },
        alreadyRevealed: true,
      };
    }

    // Mark as revealed
    clue.revealed = true;
    clue.revealedAt = { ...session.gameTime };
    clue.revealedVia = input.via;

    // Set any flags
    if (clue.setsFlags) {
      for (const flag of clue.setsFlags) {
        if (!session.flags.includes(flag)) {
          session.flags.push(flag);
        }
      }
    }

    saveClues(session, clues);
    await sessionManager.save(session);

    return {
      message: "Clue revealed!",
      clue: {
        id: clue.id,
        information: clue.information,
        significance: clue.significance,
        revealedAt: formatGameTime(session.gameTime),
        revealedVia: input.via,
      },
      flagsSet: clue.setsFlags || [],
      revealsLeadTo: clue.revealsLeadTo,
    };
  },
};

/**
 * suggest_clue_delivery tool
 */
export const suggestClueDeliveryTool: MCPToolEntry = {
  name: "suggest_clue_delivery",
  description: "Get suggestions for how to naturally deliver a clue in the current context.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      clueId: { type: "string", description: "Clue ID" },
      currentLocationId: { type: "string", description: "Current location" },
      presentNpcIds: { type: "array", items: { type: "string" }, description: "NPCs present" },
      currentActivity: { type: "string", description: "What's happening now" },
    },
    required: ["sessionId", "clueId"],
  },
  handler: async (args: unknown) => {
    const input = SuggestClueDeliveryInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const clues = getClues(session);
    const clue = clues.find(c => c.id === input.clueId);

    if (!clue) {
      throw new Error(`Clue not found: ${input.clueId}`);
    }

    const suggestions: Array<{
      method: string;
      description: string;
      matchesContext: boolean;
    }> = [];

    // Check each suggested source against current context
    for (const source of clue.suggestedSources) {
      let matchesContext = false;

      if (source.type === "location" && input.currentLocationId && source.id === input.currentLocationId) {
        matchesContext = true;
      }
      if (source.type === "npc" && input.presentNpcIds?.includes(source.id || "")) {
        matchesContext = true;
      }
      if (source.type === "observation") {
        matchesContext = true; // Can always observe
      }

      suggestions.push({
        method: source.type,
        description: source.description,
        matchesContext,
      });
    }

    // Add improvised suggestions based on activity
    if (input.currentActivity) {
      const activityLower = input.currentActivity.toLowerCase();

      if (activityLower.includes("search") || activityLower.includes("investigate")) {
        suggestions.push({
          method: "discovery",
          description: `During the search, they find evidence: "${clue.information}"`,
          matchesContext: true,
        });
      }

      if (activityLower.includes("conversation") || activityLower.includes("talk")) {
        suggestions.push({
          method: "dialogue",
          description: `The NPC mentions: "${clue.information}"`,
          matchesContext: true,
        });
      }
    }

    // Sort by context match
    suggestions.sort((a, b) => (b.matchesContext ? 1 : 0) - (a.matchesContext ? 1 : 0));

    return {
      clue: {
        id: clue.id,
        information: clue.information,
        significance: clue.significance,
      },
      suggestions,
      context: {
        currentLocationId: input.currentLocationId,
        presentNpcIds: input.presentNpcIds,
        currentActivity: input.currentActivity,
      },
      tip: "Choose a delivery method that feels natural to the current scene.",
    };
  },
};

/**
 * import_leads_as_clues tool
 */
export const importLeadsAsCluesTool: MCPToolEntry = {
  name: "import_leads_as_clues",
  description: "Convert situation leads into portable clues for flexible delivery.",
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string", description: "Session ID" },
      situationId: { type: "string", description: "Situation ID to import leads from" },
    },
    required: ["sessionId", "situationId"],
  },
  handler: async (args: unknown) => {
    const input = ImportLeadsInput.parse(args);

    const session = await sessionManager.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Get situation
    const situations = session.generation?.generatedContent?.situations as Array<{
      id: string;
      name: string;
      outgoingLeads: Array<{
        id: string;
        information: string;
        targetSituationId: string;
        discovery: {
          method: string;
          sourceId?: string;
          description: string;
        };
        prominence: string;
      }>;
    }> || [];

    const situation = situations.find(s => s.id === input.situationId);
    if (!situation) {
      throw new Error(`Situation not found: ${input.situationId}`);
    }

    if (!situation.outgoingLeads || situation.outgoingLeads.length === 0) {
      return {
        message: "Situation has no outgoing leads to import.",
        imported: 0,
      };
    }

    const clues = getClues(session);
    const imported: string[] = [];

    for (const lead of situation.outgoingLeads) {
      // Check if already imported
      if (clues.some(c => c.gmNotes?.includes(lead.id))) {
        continue;
      }

      // Map lead method to source type
      const sourceType = (lead.discovery.method === "npc" ? "npc" :
        lead.discovery.method === "location" ? "location" :
          lead.discovery.method === "document" ? "document" :
            lead.discovery.method === "item" ? "item" : "observation") as typeof SOURCE_TYPES[number];

      // Determine significance from prominence
      const significance = (lead.prominence === "obvious" ? "minor" :
        lead.prominence === "available" ? "moderate" :
          lead.prominence === "hidden" ? "major" : "critical") as typeof SIGNIFICANCE_LEVELS[number];

      const clue: PortableClue = {
        id: `clue:from-lead-${lead.id}-${Date.now()}`,
        information: lead.information,
        significance,
        suggestedSources: [{
          type: sourceType,
          id: lead.discovery.sourceId,
          description: lead.discovery.description,
        }],
        revealsLeadTo: lead.targetSituationId,
        revealed: false,
        gmNotes: `Imported from lead: ${lead.id}`,
      };

      clues.push(clue);
      imported.push(clue.id);
    }

    saveClues(session, clues);
    await sessionManager.save(session);

    return {
      message: `Imported ${imported.length} lead(s) as portable clues`,
      situation: {
        id: situation.id,
        name: situation.name,
      },
      imported: imported.length,
      clueIds: imported,
      tip: "These clues can now be delivered flexibly through any appropriate source.",
    };
  },
};

export const portableClueTools = [
  createPortableClueTool,
  getUnrevealedCluesTool,
  revealClueTool,
  suggestClueDeliveryTool,
  importLeadsAsCluesTool,
];
